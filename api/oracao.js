const crypto = require("crypto");
const { lerCorpoJSON } = require("./_lib/auth");
const acesso = require("./_lib/acesso");
const auditoria = require("./_lib/auditoria");
const { configurado, redis, periodo, dentroDoLimite } = require("./_lib/banco");

const CHAVE = "ibj:pedidos"; // conjunto ordenado pela data de envio

// POST   /api/oracao                -> registra um pedido (público)
// GET    /api/oracao?de=...&ate=... -> relatório (exige login)
// DELETE /api/oracao {id}           -> exclui um pedido (exige login)
module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!["GET", "POST", "DELETE"].includes(req.method)) {
    res.setHeader("Allow", "GET, POST, DELETE");
    return res.status(405).json({ erro: "Método não permitido." });
  }
  const q = req.method === "POST" ? null : await acesso.exigir(req, res, "relatorios");
  if (req.method !== "POST" && !q) return;
  if (!configurado()) {
    return res.status(503).json({ erro: "Banco de dados dos relatórios ainda não configurado (veja ADMIN-SETUP.md)." });
  }
  try {
    if (req.method === "POST") {
      const corpo = await lerCorpoJSON(req);
      const nome = String(corpo.nome || "").trim().slice(0, 120);
      const pedido = String(corpo.pedido || "").trim().slice(0, 2000);
      if (!nome || !pedido) return res.status(400).json({ erro: "Informe o nome e o pedido." });
      if (!(await dentroDoLimite(req, "oracao", 5))) {
        return res.status(429).json({ erro: "Muitos envios. Tente mais tarde." });
      }
      const em = Date.now();
      await redis("ZADD", CHAVE, em, JSON.stringify({ id: crypto.randomUUID(), em, nome, pedido }));
      return res.status(200).json({ ok: true });
    }

    if (req.method === "DELETE") {
      const { id } = await lerCorpoJSON(req);
      const todos = await redis("ZRANGE", CHAVE, 0, -1);
      const alvo = id && todos.find((item) => JSON.parse(item).id === id);
      if (!alvo) return res.status(404).json({ erro: "Pedido não encontrado." });
      await redis("ZREM", CHAVE, alvo);
      // o texto do pedido não vai para a auditoria: excluir tem que apagar de verdade
      const p = JSON.parse(alvo);
      await auditoria.registrar(req, q, "oracao.excluir", { alvo: { tipo: "pedido", id: p.id, nome: p.nome }, detalhe: { enviadoEm: p.em } });
      return res.status(200).json({ ok: true });
    }

    const { de, ate } = periodo(req);
    const min = de ? Date.parse(`${de}T00:00:00.000-03:00`) : "-inf";
    const max = ate ? Date.parse(`${ate}T23:59:59.999-03:00`) : "+inf";
    const itens = await redis("ZRANGEBYSCORE", CHAVE, min, max);
    res.status(200).json(itens.map((item) => JSON.parse(item)).reverse());
  } catch (erro) {
    console.error(erro);
    res.status(500).json({ erro: "Não foi possível acessar os pedidos." });
  }
};
