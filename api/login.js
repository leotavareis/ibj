const auth = require("./_lib/auth");
const banco = require("./_lib/banco");
const acesso = require("./_lib/acesso");

// POST /api/login {email, senha}
// Aceita o administrador principal (variáveis da Vercel) e os usuários
// cadastrados no painel. Responde { ok, trocarSenha }.
module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ erro: "Método não permitido." });
  }
  if (!process.env.SESSION_SECRET) {
    return res.status(500).json({ erro: "Área restrita ainda não configurada no servidor (variáveis de ambiente ausentes)." });
  }

  const corpo = await auth.lerCorpoJSON(req);
  const email = auth.normalizarEmail(corpo.email);
  const senha = typeof corpo.senha === "string" ? corpo.senha : "";
  if (!email || !senha) return res.status(400).json({ erro: "Informe o e-mail e a senha." });

  try {
    if (banco.configurado() && (await acesso.painelAntigoDesligado())) {
      return res.status(410).json({ erro: "O painel agora fica no App IBJ: app.ibjardins.com.br/gestao", painelNovo: "https://app.ibjardins.com.br/gestao/" });
    }
    // até 20 tentativas por hora por endereço de internet
    if (banco.configurado() && !(await banco.dentroDoLimite(req, "login", 20))) {
      return res.status(429).json({ erro: "Muitas tentativas. Aguarde alguns minutos e tente de novo." });
    }

    if (auth.ehDono(email)) {
      if (!process.env.ADMIN_PASSWORD || !auth.compararSenha(senha, process.env.ADMIN_PASSWORD)) {
        return res.status(401).json({ erro: "E-mail ou senha incorretos." });
      }
      res.setHeader("Set-Cookie", auth.cookieLogin(auth.criarTokenSessao(email, 0)));
      return res.status(200).json({ ok: true, trocarSenha: false });
    }

    const usuario = banco.configurado() ? await auth.lerUsuario(email) : null;
    const senhaOk = usuario ? auth.verificarHash(senha, usuario.senha) : auth.verificarFalso(senha);
    if (!senhaOk) return res.status(401).json({ erro: "E-mail ou senha incorretos." });
    // só conta que está bloqueado para quem acertou a senha
    if (usuario.bloqueado) {
      return res.status(403).json({ erro: "Seu acesso está bloqueado. Fale com o administrador do site." });
    }

    usuario.ultimoAcesso = Date.now();
    await auth.salvarUsuario(usuario);
    res.setHeader("Set-Cookie", auth.cookieLogin(auth.criarTokenSessao(email, usuario.versao || 0)));
    res.status(200).json({ ok: true, trocarSenha: !!usuario.trocarSenha });
  } catch (erro) {
    console.error(erro);
    res.status(500).json({ erro: "Não foi possível entrar agora. Tente novamente." });
  }
};
