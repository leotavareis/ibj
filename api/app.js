// Rota única do app de membros (app.ibjardins.com.br). Uma função só, porque
// o plano gratuito da Vercel limitava o número de funções do projeto.
//
// Membro (cookie "ibj_app"):
//   GET  /api/app?acao=eu                       -> { membro, acesso: {perfil, nomePerfil, permissoes} }
//   POST /api/app {acao:"cadastro", nome, telefone, email, vinculo, nascimento?, endereco, senha, aceite}
//        endereco = {cep?, logradouro, numero, complemento?, bairro, cidade, uf}
//   POST /api/app {acao:"entrar", login, senha}  (login = e-mail ou telefone;
//        o ADMIN_EMAIL entra como Super admin)
//   POST /api/app {acao:"sair"}
//   POST /api/app {acao:"perfil", nome?, telefone?, email?, vinculo?, nascimento?, endereco?}
//   POST /api/app {acao:"senha", atual, nova}
//   POST /api/app {acao:"foto", imagem}           -> foto de perfil (JPEG quadrado em base64; imagem null remove)
//   GET  /api/app?acao=foto&id=...                -> a foto (a própria, ou de outros para quem gerencia cadastros)
//
// Gestão (permissões em _lib/acesso.js; vale a sessão do app ou do /admin antigo):
//   GET  /api/app?acao=membros                      (membros)
//   POST /api/app {acao:"membro-editar", id, ...dados} (membros)
//   POST /api/app {acao:"membro-senha", id}       -> gera senha temporária (membros)
//   POST /api/app {acao:"membro-bloquear", id, bloqueado} (membros)
//   POST /api/app {acao:"membro-excluir", id}     (membros)
//   POST /api/app {acao:"membro-perfil", id, perfil} (perfis)
//   GET  /api/app?acao=perfis                     -> perfis que eu posso atribuir (perfis)
//   GET  /api/app?acao=auditoria&de&ate&quem&tipo&pagina  (auditoria)
//   GET  /api/app?acao=auditoria-verificar        (auditoria)
//   GET  /api/app?acao=auditoria-exportar         -> arquivo .jsonl com tudo (auditoria)
const auth = require("./_lib/auth");
const banco = require("./_lib/banco");
const membros = require("./_lib/membros");
const acesso = require("./_lib/acesso");
const auditoria = require("./_lib/auditoria");
const campanha = require("./_lib/campanha");
const { lerJpeg } = require("./_lib/fotos");

const FOTO = "app:foto:"; // + id do membro -> JPEG em base64
const FOTO_MAX = 200 * 1024; // o app manda ~30 KB (400x400); folga para celulares que comprimem pior

const alvoMembro = (m) => ({ tipo: "membro", id: m.id, nome: m.nome });

function infoAcesso(m) {
  const perfil = acesso.perfilDe(m);
  return { perfil, nomePerfil: acesso.nomePerfil(perfil), permissoes: acesso.permissoes(perfil) };
}
const resposta = (m) => ({ membro: membros.publico(m), acesso: infoAcesso(m) });

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!banco.configurado() || !process.env.SESSION_SECRET) {
    return res.status(500).json({ erro: "O app ainda não está configurado no servidor." });
  }
  try {
    if (req.method === "GET") {
      const params = new URL(req.url, "http://x").searchParams;
      const acao = params.get("acao");
      if (acao === "eu") {
        const m = await membros.sessao(req);
        return res.status(200).json(m ? resposta(m) : { membro: null });
      }
      if (acao === "foto") {
        const id = String(params.get("id") || "");
        const eu = await membros.sessao(req);
        if (!eu) return res.status(401).json({ erro: "Entre para continuar." });
        if (id !== eu.id && !acesso.pode(acesso.perfilDe(eu), "membros")) return res.status(403).json({ erro: "Sem acesso." });
        const b64 = /^[\w-]{1,64}$/.test(id) ? await banco.redis("GET", FOTO + id) : null;
        if (!b64) return res.status(404).json({ erro: "Sem foto." });
        res.setHeader("Content-Type", "image/jpeg");
        res.setHeader("Cache-Control", "private, max-age=31536000, immutable"); // o endereço muda com ?v=
        return res.status(200).end(Buffer.from(b64, "base64"));
      }
      if (acao === "membros") {
        if (!(await acesso.exigir(req, res, "membros"))) return;
        // quem tinha acesso no painel antigo com o mesmo e-mail (para dar o mesmo perfil no app)
        const antigos = new Map((await auth.listarUsuarios()).filter((u) => !u.bloqueado).map((u) => [u.email, acesso.DO_PAPEL[u.papel]]));
        const lista = (await membros.listar())
          .map((m) => ({ ...membros.publico(m), painelAntigo: antigos.get(m.email) || null }))
          .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
        return res.status(200).json(lista);
      }
      if (acao === "perfis") {
        const q = await acesso.exigir(req, res, "perfis");
        if (!q) return;
        const todos = Object.entries(acesso.PERFIS).map(([id, nome]) => ({ id, nome, posso: acesso.administra(q.perfil, id) }));
        return res.status(200).json(todos);
      }
      if (acao === "auditoria") {
        if (!(await acesso.exigir(req, res, "auditoria"))) return;
        const data = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || "") ? v : null);
        return res.status(200).json(await auditoria.listar({
          de: data(params.get("de")),
          ate: data(params.get("ate")),
          quem: params.get("quem") || "",
          acao: params.get("tipo") || "",
          pagina: Math.max(1, Number(params.get("pagina")) || 1),
        }));
      }
      if (acao === "auditoria-exportar") {
        const q = await acesso.exigir(req, res, "auditoria");
        if (!q) return;
        await auditoria.registrar(req, q, "auditoria.exportar", { detalhe: "baixou a cópia completa da auditoria" });
        const linhas = await auditoria.exportar();
        res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
        res.setHeader("Content-Disposition", `attachment; filename="auditoria-ibj-${banco.diaLocal()}.jsonl"`);
        return res.status(200).end(linhas);
      }
      if (acao === "auditoria-verificar") {
        if (!(await acesso.exigir(req, res, "auditoria"))) return;
        return res.status(200).json(await auditoria.verificar());
      }
      return res.status(400).json({ erro: "Ação desconhecida." });
    }

    if (req.method !== "POST") {
      res.setHeader("Allow", "GET, POST");
      return res.status(405).json({ erro: "Método não permitido." });
    }
    const b = await auth.lerCorpoJSON(req);

    // ---------- membro ----------
    if (b.acao === "cadastro") {
      // no culto muita gente se cadastra pelo mesmo Wi-Fi: limite folgado
      if (!(await banco.dentroDoLimite(req, "app-cadastro", 60))) {
        return res.status(429).json({ erro: "Muitos cadastros deste local agora. Tente de novo em alguns minutos." });
      }
      if (membros.ehDono(b.email)) {
        return res.status(409).json({ erro: "Este e-mail já está cadastrado. Use \"Entrar\" ou fale com a secretaria." });
      }
      const { membro, erro, status } = await membros.criar(b);
      if (erro) return res.status(status || 400).json({ erro });
      res.setHeader("Set-Cookie", membros.cookieLogin(membro));
      return res.status(200).json(resposta(membro));
    }

    if (b.acao === "entrar") {
      if (!(await banco.dentroDoLimite(req, "app-login", 30))) {
        return res.status(429).json({ erro: "Muitas tentativas. Aguarde alguns minutos e tente de novo." });
      }
      // conta principal: senha nas variáveis do servidor
      if (membros.ehDono(b.login)) {
        const ok = !!process.env.ADMIN_PASSWORD && auth.compararSenha(String(b.senha || ""), process.env.ADMIN_PASSWORD);
        if (!ok) return res.status(401).json({ erro: "E-mail/telefone ou senha incorretos." });
        const dono = membros.contaDono();
        res.setHeader("Set-Cookie", membros.cookieLogin(dono));
        return res.status(200).json({ ...resposta(dono), trocarSenha: false });
      }
      const m = await membros.porLogin(b.login);
      const ok = m ? auth.verificarHash(String(b.senha || ""), m.senha) : auth.verificarFalso(String(b.senha || ""));
      if (!ok) return res.status(401).json({ erro: "E-mail/telefone ou senha incorretos." });
      if (m.bloqueado) return res.status(403).json({ erro: "Seu acesso está bloqueado. Fale com a secretaria da igreja." });
      m.ultimoAcesso = Date.now();
      await membros.salvar(m);
      res.setHeader("Set-Cookie", membros.cookieLogin(m));
      return res.status(200).json({ ...resposta(m), trocarSenha: !!m.trocarSenha });
    }

    if (b.acao === "sair") {
      res.setHeader("Set-Cookie", membros.cookieLogout());
      return res.status(200).json({ ok: true });
    }

    if (b.acao === "perfil" || b.acao === "senha" || b.acao === "foto") {
      const m = await membros.sessao(req);
      if (!m) return res.status(401).json({ erro: "Entre de novo para continuar." });
      if (m.dono) {
        return res.status(400).json({ erro: "A conta principal é configurada no servidor e não tem dados nem senha para mudar por aqui." });
      }
      if (b.acao === "foto") {
        if (b.imagem === null) {
          await banco.redis("DEL", FOTO + m.id);
          delete m.foto;
        } else {
          const jpeg = lerJpeg(b.imagem, FOTO_MAX);
          if (!jpeg) return res.status(400).json({ erro: "Não consegui usar essa imagem. Tente outra foto." });
          await banco.redis("SET", FOTO + m.id, jpeg.toString("base64"));
          m.foto = Date.now();
        }
        await membros.salvar(m);
        return res.status(200).json(resposta(m));
      }
      if (b.acao === "perfil") {
        const { erro, status } = await membros.atualizar(m, b);
        if (erro) return res.status(status || 400).json({ erro });
        return res.status(200).json(resposta(m));
      }
      if (!m.trocarSenha && !auth.verificarHash(String(b.atual || ""), m.senha)) {
        return res.status(400).json({ erro: "A senha atual não confere." });
      }
      const ps = membros.problemaNaSenha(b.nova);
      if (ps) return res.status(400).json({ erro: ps });
      m.senha = auth.gerarHash(b.nova);
      m.versao = (m.versao || 0) + 1; // derruba as outras sessões
      delete m.trocarSenha;
      await membros.salvar(m);
      res.setHeader("Set-Cookie", membros.cookieLogin(m));
      return res.status(200).json({ ok: true });
    }

    // ---------- gestão de cadastros ----------
    if (String(b.acao || "").startsWith("membro-")) {
      const q = await acesso.exigir(req, res, b.acao === "membro-perfil" ? "perfis" : "membros");
      if (!q) return;
      const m = await membros.ler(String(b.id || ""));
      if (!m) return res.status(404).json({ erro: "Cadastro não encontrado. Atualize a página." });
      const ehVoce = q.origem === "app" && q.id === m.id;
      const perfilAlvo = acesso.perfilDe(m);
      // a Diretoria não mexe em quem é Diretoria ou Super admin
      if (!ehVoce && !acesso.administra(q.perfil, perfilAlvo)) {
        return res.status(403).json({ erro: `Só o Super admin pode alterar o cadastro de quem é ${acesso.nomePerfil(perfilAlvo)}.` });
      }
      const antes = membros.publico(m);

      if (b.acao === "membro-perfil") {
        const novo = String(b.perfil || "");
        if (!acesso.PERFIS[novo]) return res.status(400).json({ erro: "Perfil inválido." });
        if (ehVoce) return res.status(400).json({ erro: "Você não pode mudar o próprio perfil." });
        if (!acesso.administra(q.perfil, novo)) {
          return res.status(403).json({ erro: `Só o Super admin pode dar o perfil ${acesso.nomePerfil(novo)}.` });
        }
        if (novo === perfilAlvo) return res.status(200).json(membros.publico(m));
        m.perfil = novo;
        m.versao = (m.versao || 0) + 1; // a pessoa entra de novo e já vê o acesso novo
        await membros.salvar(m);
        await auditoria.registrar(req, q, "membro.perfil", {
          alvo: alvoMembro(m), antes: { perfil: perfilAlvo }, depois: { perfil: novo },
        });
        return res.status(200).json(membros.publico(m));
      }
      if (b.acao === "membro-editar") {
        const { erro, status } = await membros.atualizar(m, b);
        if (erro) return res.status(status || 400).json({ erro });
        const depois = membros.publico(m);
        await auditoria.registrar(req, q, "membro.editar", { alvo: alvoMembro(m), ...auditoria.diferenca(antes, depois) });
        return res.status(200).json(depois);
      }
      if (b.acao === "membro-senha") {
        const senha = membros.senhaTemporaria();
        m.senha = auth.gerarHash(senha);
        m.versao = (m.versao || 0) + 1;
        m.trocarSenha = true;
        await membros.salvar(m);
        await auditoria.registrar(req, q, "membro.senha", { alvo: alvoMembro(m), detalhe: "gerou senha temporária" });
        return res.status(200).json({ senha });
      }
      if (b.acao === "membro-bloquear") {
        if (ehVoce) return res.status(400).json({ erro: "Você não pode bloquear a própria conta." });
        m.bloqueado = !!b.bloqueado;
        m.versao = (m.versao || 0) + 1;
        await membros.salvar(m);
        await auditoria.registrar(req, q, m.bloqueado ? "membro.bloquear" : "membro.desbloquear", { alvo: alvoMembro(m) });
        return res.status(200).json(membros.publico(m));
      }
      if (b.acao === "membro-excluir") {
        if (ehVoce) return res.status(400).json({ erro: "Você não pode excluir a própria conta." });
        await membros.excluir(m);
        await campanha.apagar(m.id); // leituras marcadas na campanha
        await banco.redis("DEL", FOTO + m.id);
        await auditoria.registrar(req, q, "membro.excluir", { alvo: alvoMembro(m), antes });
        return res.status(200).json({ ok: true });
      }
    }
    return res.status(400).json({ erro: "Ação desconhecida." });
  } catch (erro) {
    console.error(erro);
    return res.status(500).json({ erro: "Algo deu errado. Tente novamente." });
  }
};
