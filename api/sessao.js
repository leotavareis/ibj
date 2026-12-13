const { lerSessao } = require("./_lib/auth");

// Diz à página /admin quem está logado (nome, perfil e se precisa trocar a
// senha), sem expor nada sensível.
module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const usuario = await lerSessao(req);
    res.status(200).json({ autenticado: !!usuario, usuario });
  } catch (erro) {
    console.error(erro);
    res.status(500).json({ erro: "Não foi possível verificar o login." });
  }
};
