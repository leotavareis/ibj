// Acesso ao Redis (contêiner "redis" da VM, ao lado do site). Usado para os
// usuários, membros, contador de acessos e pedidos de oração: cada gravação é
// atômica, então duas visitas ao mesmo tempo não se atropelam.
//
// Antes era o Upstash, pela API REST. O cliente abaixo devolve as respostas no
// mesmo formato (inteiros como número, o resto como texto), então nada mais mudou.
const crypto = require("crypto");
const { createClient } = require("redis");

const configurado = () => !!process.env.REDIS_URL;

let conexao = null;
function cliente() {
  if (!conexao) {
    const c = createClient({ url: process.env.REDIS_URL });
    c.on("error", (erro) => console.error("Redis:", erro.message));
    conexao = c.connect().then(() => c).catch((erro) => {
      conexao = null; // tenta de novo no próximo pedido
      throw erro;
    });
  }
  return conexao;
}

async function redis(...comando) {
  const c = await cliente();
  return c.sendCommand(comando.map(String));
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
