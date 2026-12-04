// Acesso ao Redis (Upstash, via painel da Vercel) pela API REST. Usado para o
// contador de acessos e os pedidos de oração: cada gravação é atômica, então
// duas visitas ao mesmo tempo não se atropelam.
const crypto = require("crypto");

const url = () => process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const token = () => process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

const configurado = () => !!(url() && token());

async function redis(...comando) {
  const r = await fetch(url(), {
    method: "POST",
    headers: { Authorization: `Bearer ${token()}`, "Content-Type": "application/json" },
    body: JSON.stringify(comando),
  });
  const j = await r.json();
  if (!r.ok || j.error) throw new Error(j.error || `Redis ${r.status}`);
  return j.result;
}

// Datas sempre no horário de Natal/RN (UTC-3, sem horário de verão).
const diaLocal = (ms = Date.now()) => new Date(ms - 3 * 3600e3).toISOString().slice(0, 10);

// Lê ?de=AAAA-MM-DD&ate=AAAA-MM-DD; valor ausente ou inválido = sem limite.
function periodo(req) {
  const params = new URL(req.url, "http://x").searchParams;
  const data = (nome) => {
    const v = params.get(nome) || "";
    return /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : null;
  };
  return { de: data("de"), ate: data("ate") };
}

// Limite por IP (guardado só como hash, por 1 hora) para as rotas públicas.
async function dentroDoLimite(req, rota, maximo) {
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  const hash = crypto.createHash("sha256").update(ip + (process.env.SESSION_SECRET || "")).digest("hex");
  const chave = `ibj:limite:${rota}:${hash.slice(0, 24)}`;
  const n = await redis("INCR", chave);
  if (n === 1) await redis("EXPIRE", chave, 3600);
  return n <= maximo;
}

module.exports = { configurado, redis, diaLocal, periodo, dentroDoLimite };
