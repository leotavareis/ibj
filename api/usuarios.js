const auth = require("./_lib/auth");
const banco = require("./_lib/banco");
const acesso = require("./_lib/acesso");
const auditoria = require("./_lib/auditoria");
const membros = require("./_lib/membros");

// Cadastro de quem pode entrar na área restrita. Só administradores.
// GET    /api/usuarios                       -> { usuarios, senhaPadrao, dono, eu }
// POST   /api/usuarios {nome, email, papel}  -> cria, com a senha padrão
// PATCH  /api/usuarios {email, nome?, papel?, bloqueado?, redefinirSenha?}
// DELETE /api/usuarios {email}
// PUT    /api/usuarios {senhaPadrao}         -> define a senha padrão
//
// Papéis: "admin" (tudo, inclusive usuários), "editor" (agenda, galeria e
// relatórios) e "agenda" (só a agenda).
const PAPEIS = auth.PAPEIS;
const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// O que o painel pode ver de cada usuário (nunca a senha).
const publico = (u, noApp) => ({
  noApp: noApp ? { id: noApp.id, nome: noApp.nome, perfil: noApp.perfil || "participante" } : null,
  email: u.email,
  nome: u.nome,
  papel: u.papel,
  bloqueado: !!u.bloqueado,
  trocarSenha: !!u.trocarSenha,
  criadoEm: u.criadoEm || null,
  criadoPor: u.criadoPor || null,
  ultimoAcesso: u.ultimoAcesso || null,
});

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!["GET", "POST", "PATCH", "DELETE", "PUT"].includes(req.method)) {
    res.setHeader("Allow", "GET, POST, PATCH, DELETE, PUT");
    return res.status(405).json({ erro: "Método não permitido." });
  }
  const sessao = await acesso.exigir(req, res, "usuarios");
  if (!sessao) return;
  if (!banco.configurado()) {
    return res.status(503).json({ erro: "O banco de dados (Upstash Redis) ainda não foi configurado. Veja o ADMIN-SETUP.md." });
  }

  try {
    if (req.method === "GET") {
      const doApp = new Map((await membros.listar()).map((m) => [m.email, m]));
      const lista = (await auth.listarUsuarios()).map((u) => publico(u, doApp.get(u.email)));
      lista.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
      const dono = auth.contaDono();
      return res.status(200).json({
        usuarios: lista,
        senhaPadrao: await auth.lerSenhaPadrao(),
        painelAntigo: (await acesso.painelAntigoDesligado()) ? "desligado" : "ligado",
        dono: process.env.ADMIN_EMAIL ? { email: dono.email, nome: dono.nome } : null,
        eu: sessao.email,
      });
    }

    const corpo = await auth.lerCorpoJSON(req);

    if (req.method === "PUT" && (corpo.painelAntigo === "ligado" || corpo.painelAntigo === "desligado")) {
      await banco.redis("HSET", auth.CONFIG, "painelAntigo", corpo.painelAntigo);
      await auditoria.registrar(req, sessao, corpo.painelAntigo === "desligado" ? "painel.desligar" : "painel.religar", {
        detalhe: corpo.painelAntigo === "desligado" ? "desligou o painel antigo (ibjardins.com.br/admin)" : "religou o painel antigo",
      });
      return res.status(200).json({ ok: true, painelAntigo: corpo.painelAntigo });
    }

    if (req.method === "PUT") {
      const senha = typeof corpo.senhaPadrao === "string" ? corpo.senhaPadrao.trim() : "";
      if (senha.length < 8) return res.status(400).json({ erro: "A senha padrão precisa ter pelo menos 8 caracteres." });
      if (senha.length > 64) return res.status(400).json({ erro: "A senha padrão pode ter no máximo 64 caracteres." });
      await banco.redis("HSET", auth.CONFIG, "senhaPadrao", senha);
      await auditoria.registrar(req, sessao, "usuario.senha-padrao", { detalhe: "trocou a senha padrão do painel antigo" });
      return res.status(200).json({ ok: true });
    }

    const email = auth.normalizarEmail(corpo.email);
    if (!email) return res.status(400).json({ erro: "Informe o e-mail." });

    if (req.method === "POST") {
      const nome = typeof corpo.nome === "string" ? corpo.nome.trim().slice(0, 80) : "";
      if (!nome) return res.status(400).json({ erro: "Informe o nome." });
      if (!EMAIL_VALIDO.test(email) || email.length > 120) return res.status(400).json({ erro: "E-mail inválido." });
      if (auth.ehDono(email)) return res.status(409).json({ erro: "Este é o e-mail do administrador principal." });
      const senhaPadrao = await auth.lerSenhaPadrao();
      if (!senhaPadrao) return res.status(400).json({ erro: "Defina primeiro a senha padrão, logo acima." });

      const novo = {
        email,
        nome,
        papel: PAPEIS.includes(corpo.papel) ? corpo.papel : "editor",
        senha: auth.gerarHash(senhaPadrao),
        trocarSenha: true,
        bloqueado: false,
        versao: 0,
        criadoEm: Date.now(),
        criadoPor: sessao.email,
        ultimoAcesso: null,
      };
      // HSETNX: só grava se o e-mail ainda não existir
      const criado = await banco.redis("HSETNX", auth.USUARIOS, email, JSON.stringify(novo));
      if (!criado) return res.status(409).json({ erro: "Já existe um usuário com este e-mail." });
      await auditoria.registrar(req, sessao, "usuario.criar", { alvo: { tipo: "usuário do painel", id: email, nome }, depois: publico(novo) });
      return res.status(200).json({ ok: true, usuario: publico(novo) });
    }

    if (auth.ehDono(email)) {
      return res.status(400).json({ erro: "O administrador principal não pode ser alterado por aqui." });
    }
    const usuario = await auth.lerUsuario(email);
    if (!usuario) return res.status(404).json({ erro: "Usuário não encontrado. Atualize a página." });
    const ehVoce = email === sessao.email;

    if (req.method === "DELETE") {
      if (ehVoce) return res.status(400).json({ erro: "Você não pode excluir a própria conta." });
      await banco.redis("HDEL", auth.USUARIOS, email);
      await auditoria.registrar(req, sessao, "usuario.excluir", { alvo: { tipo: "usuário do painel", id: email, nome: usuario.nome }, antes: publico(usuario) });
      return res.status(200).json({ ok: true });
    }

    // PATCH
    const antes = publico(usuario);
    if (typeof corpo.nome === "string") {
      const nome = corpo.nome.trim().slice(0, 80);
      if (!nome) return res.status(400).json({ erro: "O nome não pode ficar vazio." });
      usuario.nome = nome;
    }
    if (corpo.papel !== undefined && corpo.papel !== usuario.papel) {
      if (ehVoce) return res.status(400).json({ erro: "Você não pode mudar o próprio perfil." });
      if (!PAPEIS.includes(corpo.papel)) return res.status(400).json({ erro: "Perfil inválido." });
      usuario.papel = corpo.papel;
    }
    if (typeof corpo.bloqueado === "boolean" && corpo.bloqueado !== !!usuario.bloqueado) {
      if (ehVoce) return res.status(400).json({ erro: "Você não pode bloquear a própria conta." });
      usuario.bloqueado = corpo.bloqueado;
      usuario.versao = (usuario.versao || 0) + 1; // derruba as sessões abertas
    }
    if (corpo.redefinirSenha === true) {
      if (ehVoce) return res.status(400).json({ erro: "Para trocar a sua senha, use \"Minha conta\"." });
      const senhaPadrao = await auth.lerSenhaPadrao();
      if (!senhaPadrao) return res.status(400).json({ erro: "Defina primeiro a senha padrão." });
      usuario.senha = auth.gerarHash(senhaPadrao);
      usuario.trocarSenha = true;
      usuario.versao = (usuario.versao || 0) + 1;
    }
    await auth.salvarUsuario(usuario);
    await auditoria.registrar(req, sessao, "usuario.editar", {
      alvo: { tipo: "usuário do painel", id: email, nome: usuario.nome },
      ...auditoria.diferenca(antes, publico(usuario)),
      detalhe: corpo.redefinirSenha === true ? "voltou a senha para a padrão" : null,
    });
    res.status(200).json({ ok: true, usuario: publico(usuario) });
  } catch (erro) {
    console.error(erro);
    res.status(500).json({ erro: "Não foi possível acessar os usuários." });
  }
};
