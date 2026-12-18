// Perfis de acesso e o que cada um pode fazer. As regras ficam todas aqui:
// as rotas só perguntam "esta pessoa tem a permissão X?".
//
// Quem chega pode vir de dois lugares:
// - do app (cookie "ibj_app"): um cadastro de membro com o campo "perfil",
//   ou a conta principal (ADMIN_EMAIL), que no app vira o Super admin;
// - do /admin antigo (cookie "ibj_admin"), enquanto ele existir. Os papéis
//   antigos viram perfis: admin -> Super admin, agenda -> Editor de agenda,
//   editor -> "editor" (perfil de transição, com o mesmo acesso de antes).
const auth = require("./auth");
const banco = require("./banco");
const membros = require("./membros");

const PERFIS = {
  superadmin: "Super admin",
  diretoria: "Diretoria",
  midia: "Mídia",
  agenda: "Editor de agenda",
  participante: "Participante",
};
const PADRAO = "participante";

// permissão -> perfis que a têm
const PERMISSOES = {
  agenda: ["superadmin", "diretoria", "midia", "agenda", "editor"],
  site: ["superadmin", "diretoria", "midia", "editor"], // hero, galeria, vídeos
  relatorios: ["superadmin", "diretoria", "midia", "editor"], // acessos e pedidos de oração
  membros: ["superadmin", "diretoria", "editor"], // cadastros (dados pessoais)
  perfis: ["superadmin", "diretoria"], // atribuir perfis
  auditoria: ["superadmin"],
  usuarios: ["superadmin"], // contas do /admin antigo
};

// Perfis que cada um pode dar ou tirar, e cujos cadastros pode administrar
// (corrigir, gerar senha, bloquear, excluir). Assim a Diretoria não consegue,
// por exemplo, gerar uma senha nova para a conta de um Super admin.
const ADMINISTRA = {
  superadmin: Object.keys(PERFIS),
  diretoria: ["participante", "agenda", "midia"],
  editor: ["participante", "agenda", "midia"],
};

const DO_PAPEL = { admin: "superadmin", editor: "editor", agenda: "agenda" };

const perfilDe = (m) => (m && PERFIS[m.perfil] ? m.perfil : PADRAO);
const nomePerfil = (p) => PERFIS[p] || (p === "editor" ? "Editor (painel antigo)" : p);
const permissoes = (perfil) => Object.keys(PERMISSOES).filter((k) => PERMISSOES[k].includes(perfil));
const pode = (perfil, permissao) => !!PERMISSOES[permissao] && PERMISSOES[permissao].includes(perfil);
const administra = (perfil, alvo) => (ADMINISTRA[perfil] || []).includes(alvo);

// Quando o Super admin desliga o painel antigo, o login dele para de valer.
const painelAntigoDesligado = async () => (await banco.redis("HGET", auth.CONFIG, "painelAntigo")) === "desligado";

// Quem está logado, ou null. Pode lançar erro se o banco falhar.
// O login do app vale primeiro; o do /admin antigo só se não houver o do app.
async function quem(req) {
  const m = await membros.sessao(req);
  if (m) return { origem: "app", id: m.id, email: m.email, nome: m.nome, perfil: perfilDe(m), dono: !!m.dono, trocarSenha: false };
  const adm = await auth.lerSessao(req);
  if (adm && !(await painelAntigoDesligado())) {
    return {
      origem: "admin", id: adm.email, email: adm.email, nome: adm.nome,
      perfil: DO_PAPEL[adm.papel] || PADRAO, dono: !!adm.dono, trocarSenha: !!adm.trocarSenha,
    };
  }
  return null;
}

// Para as rotas protegidas: devolve quem está logado ou responde com o erro e devolve null.
async function exigir(req, res, permissao, { permitirTroca = false } = {}) {
  let q;
  try {
    q = await quem(req);
  } catch (erro) {
    console.error(erro);
    res.status(500).json({ erro: "Não foi possível verificar o login. Tente novamente." });
    return null;
  }
  if (!q) {
    res.status(401).json({ erro: "Não autenticado. Entre de novo para continuar." });
    return null;
  }
  if (q.trocarSenha && !permitirTroca) {
    res.status(403).json({ erro: "Crie sua senha pessoal antes de continuar.", trocarSenha: true });
    return null;
  }
  if (!pode(q.perfil, permissao)) {
    res.status(403).json({ erro: "Seu perfil não tem acesso a esta parte." });
    return null;
  }
  return q;
}

module.exports = { PERFIS, PADRAO, PERMISSOES, DO_PAPEL, perfilDe, nomePerfil, permissoes, pode, administra, quem, exigir, painelAntigoDesligado };
