const { lerSessao } = require("./_lib/auth");
const acesso = require("./_lib/acesso");
const { configurado, redis, diaLocal, periodo, dentroDoLimite } = require("./_lib/banco");

const CHAVE = "ibj:acessos"; // hash: dia -> quantidade

// POST /api/acessos               -> conta um acesso (público)
// GET  /api/acessos?de=...&ate=... -> totais por dia (exige login)
module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ erro: "Método não permitido." });
  }
  if (req.method === "GET" && !(await acesso.exigir(req, res, "relatorios"))) return;
  if (!configurado()) {
    return res.status(503).json({ erro: "Banco de dados dos relatórios ainda não configurado (veja ADMIN-SETUP.md)." });
  }
  try {
    if (req.method === "POST") {
      // quem está logado na área restrita não entra na contagem
      const logado = await lerSessao(req).catch(() => null);
      if (!logado && (await dentroDoLimite(req, "acesso", 60))) {
        await redis("HINCRBY", CHAVE, diaLocal(), 1);
      }
      return res.status(200).json({ ok: true });
    }
    const { de, ate } = periodo(req);
    const plano = (await redis("HGETALL", CHAVE)) || [];
    const dias = [];
    for (let i = 0; i < plano.length; i += 2) {
      const data = plano[i];
      if ((de && data < de) || (ate && data > ate)) continue;
      dias.push({ data, total: Number(plano[i + 1]) });
    }
    dias.sort((a, b) => b.data.localeCompare(a.data));
    res.status(200).json({ total: dias.reduce((s, d) => s + d.total, 0), dias });
  } catch (erro) {
    console.error(erro);
    res.status(500).json({ erro: "Não foi possível acessar os acessos." });
  }
};
