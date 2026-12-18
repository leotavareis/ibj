// Rota única do app de membros (app.ibjardins.com.br). Uma função só, porque
// o plano gratuito da Vercel limita o número de funções do projeto.
//
// Membro (cookie "ibj_app"):
//   GET  /api/app?acao=eu                       -> quem está logado (ou {membro:null})
//   POST /api/app {acao:"cadastro", nome, telefone, email, vinculo, nascimento?, endereco, senha, aceite}
//        endereco = {cep?, logradouro, numero, complemento?, bairro, cidade, uf}
//   POST /api/app {acao:"entrar", login, senha}  (login = e-mail ou telefone)
//   POST /api/app {acao:"sair"}
//   POST /api/app {acao:"perfil", nome?, telefone?, email?, vinculo?, nascimento?, endereco?}
//   POST /api/app {acao:"senha", atual, nova}
//
// Painel (sessão da área restrita, perfis admin e editor):
//   GET  /api/app?acao=membros
//   POST /api/app {acao:"membro-editar", id, ...dados}
//   POST /api/app {acao:"membro-senha", id}       -> gera senha temporária
//   POST /api/app {acao:"membro-bloquear", id, bloqueado}
//   POST /api/app {acao:"membro-excluir", id}
const auth = require("./_lib/auth");
const banco = require("./_lib/banco");
const membros = require("./_lib/membros");

const PAINEL = ["admin", "editor"];

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!banco.configurado() || !process.env.SESSION_SECRET) {
    return res.status(500).json({ erro: "O app ainda não está configurado no servidor." });
  }
  try {
    if (req.method === "GET") {
      const acao = new URL(req.url, "http://x").searchParams.get("acao");
      if (acao === "eu") {
        const m = await membros.sessao(req);
        return res.status(200).json({ membro: m ? membros.publico(m) : null });
      }
      if (acao === "membros") {
        if (!(await auth.exigirSessao(req, res, { papeis: PAINEL }))) return;
        const lista = (await membros.listar()).map(membros.publico).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
        return res.status(200).json(lista);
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
      const { membro, erro, status } = await membros.criar(b);
      if (erro) return res.status(status || 400).json({ erro });
      res.setHeader("Set-Cookie", membros.cookieLogin(membro));
      return res.status(200).json({ membro: membros.publico(membro) });
    }

    if (b.acao === "entrar") {
      if (!(await banco.dentroDoLimite(req, "app-login", 30))) {
        return res.status(429).json({ erro: "Muitas tentativas. Aguarde alguns minutos e tente de novo." });
      }
      const m = await membros.porLogin(b.login);
      const ok = m ? auth.verificarHash(String(b.senha || ""), m.senha) : auth.verificarFalso(String(b.senha || ""));
      if (!ok) return res.status(401).json({ erro: "E-mail/telefone ou senha incorretos." });
      if (m.bloqueado) return res.status(403).json({ erro: "Seu acesso está bloqueado. Fale com a secretaria da igreja." });
      m.ultimoAcesso = Date.now();
      await membros.salvar(m);
      res.setHeader("Set-Cookie", membros.cookieLogin(m));
      return res.status(200).json({ membro: membros.publico(m), trocarSenha: !!m.trocarSenha });
    }

    if (b.acao === "sair") {
      res.setHeader("Set-Cookie", membros.cookieLogout());
      return res.status(200).json({ ok: true });
    }

    if (b.acao === "perfil" || b.acao === "senha") {
      const m = await membros.sessao(req);
      if (!m) return res.status(401).json({ erro: "Entre de novo para continuar." });
      if (b.acao === "perfil") {
        const { erro, status } = await membros.atualizar(m, b);
        if (erro) return res.status(status || 400).json({ erro });
        return res.status(200).json({ membro: membros.publico(m) });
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

    // ---------- painel ----------
    if (String(b.acao || "").startsWith("membro-")) {
      if (!(await auth.exigirSessao(req, res, { papeis: PAINEL }))) return;
      const m = await membros.ler(String(b.id || ""));
      if (!m) return res.status(404).json({ erro: "Cadastro não encontrado. Atualize a página." });

      if (b.acao === "membro-editar") {
        const { erro, status } = await membros.atualizar(m, b);
        if (erro) return res.status(status || 400).json({ erro });
        return res.status(200).json(membros.publico(m));
      }
      if (b.acao === "membro-senha") {
        const senha = membros.senhaTemporaria();
        m.senha = auth.gerarHash(senha);
        m.versao = (m.versao || 0) + 1;
        m.trocarSenha = true;
        await membros.salvar(m);
        return res.status(200).json({ senha });
      }
      if (b.acao === "membro-bloquear") {
        m.bloqueado = !!b.bloqueado;
        m.versao = (m.versao || 0) + 1;
        await membros.salvar(m);
        return res.status(200).json(membros.publico(m));
      }
      if (b.acao === "membro-excluir") {
        await membros.excluir(m);
        return res.status(200).json({ ok: true });
      }
    }
    return res.status(400).json({ erro: "Ação desconhecida." });
  } catch (erro) {
    console.error(erro);
    return res.status(500).json({ erro: "Algo deu errado. Tente novamente." });
  }
};
