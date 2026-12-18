const acesso = require("./_lib/acesso");

// Diz ao painel de gestão quem está logado (pelo app ou pelo /admin antigo),
// com o perfil e as permissões, sem expor nada sensível.
module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const q = await acesso.quem(req);
    const painelDesligado = await acesso.painelAntigoDesligado().catch(() => false);
    if (!q) return res.status(200).json({ autenticado: false, painelDesligado });
    res.status(200).json({
      autenticado: true,
      painelDesligado,
      usuario: {
        id: q.id, origem: q.origem, nome: q.nome, email: q.email, dono: q.dono, trocarSenha: q.trocarSenha,
        perfil: q.perfil, nomePerfil: q.dono ? "Super admin (conta principal)" : acesso.nomePerfil(q.perfil),
        permissoes: acesso.permissoes(q.perfil),
      },
    });
  } catch (erro) {
    console.error(erro);
    res.status(500).json({ erro: "Não foi possível verificar o login." });
  }
};
