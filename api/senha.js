const auth = require("./_lib/auth");

// POST /api/senha {senhaAtual, novaSenha}
// O próprio usuário troca a senha. No primeiro acesso (senha padrão) a senha
// atual não é pedida de novo: a pessoa acabou de digitá-la no login.
// Trocar a senha derruba as sessões abertas em outros aparelhos.
module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ erro: "Método não permitido." });
  }
  const sessao = await auth.exigirSessao(req, res, { permitirTroca: true, papeis: auth.PAPEIS });
  if (!sessao) return;
  if (sessao.dono) {
    return res.status(400).json({ erro: "A senha do administrador principal é definida nas variáveis da Vercel (ADMIN_PASSWORD)." });
  }

  const { senhaAtual, novaSenha } = await auth.lerCorpoJSON(req);
  const problema = auth.problemaNaSenha(novaSenha);
  if (problema) return res.status(400).json({ erro: problema });

  try {
    const usuario = await auth.lerUsuario(sessao.email);
    if (!usuario) return res.status(401).json({ erro: "Não autenticado. Faça login na área restrita." });
    if (!usuario.trocarSenha && !auth.verificarHash(String(senhaAtual || ""), usuario.senha)) {
      return res.status(400).json({ erro: "A senha atual está incorreta." });
    }
    if (auth.verificarHash(novaSenha, usuario.senha)) {
      return res.status(400).json({ erro: "A nova senha precisa ser diferente da atual." });
    }
    if (novaSenha === (await auth.lerSenhaPadrao())) {
      return res.status(400).json({ erro: "Não use a senha padrão. Crie uma senha só sua." });
    }

    usuario.senha = auth.gerarHash(novaSenha);
    usuario.trocarSenha = false;
    usuario.versao = (usuario.versao || 0) + 1;
    usuario.senhaAlteradaEm = Date.now();
    await auth.salvarUsuario(usuario);
    res.setHeader("Set-Cookie", auth.cookieLogin(auth.criarTokenSessao(usuario.email, usuario.versao)));
    res.status(200).json({ ok: true });
  } catch (erro) {
    console.error(erro);
    res.status(500).json({ erro: "Não foi possível trocar a senha. Tente novamente." });
  }
};
