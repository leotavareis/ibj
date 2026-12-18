// Copia os dados da Vercel (Blob + Upstash Redis) para uma pasta local, no
// formato que importar.js entende. Roda no computador, não na VM:
//
//   cd servidor/migracao && npm install && node exportar.js ../../.env.local saida
//
// .env.local vem de "vercel env pull" (KV_REST_API_URL/TOKEN e a credencial do
// Blob). Nada é apagado na Vercel: dá para rodar de novo no dia da troca do DNS.
const fs = require("fs");
const path = require("path");

const [arqEnv, saida = "saida"] = process.argv.slice(2);
if (!arqEnv) throw new Error("Uso: node exportar.js <arquivo .env> [pasta de saída]");
for (const linha of fs.readFileSync(arqEnv, "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(linha);
  if (m) process.env[m[1]] = m[2].replace(/^"(.*)"$/, "$1");
}
// O OIDC do "vercel env pull" só vale no ambiente de desenvolvimento, que não
// está ligado ao Blob. Com o token de leitura/escrita do store, usa ele.
if (process.env.BLOB_READ_WRITE_TOKEN) delete process.env.VERCEL_OIDC_TOKEN;

async function exportarRedis() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!/^https:\/\//.test(url || "") || !token || token === "[SENSITIVE]") {
    console.warn("Redis: KV_REST_API_URL/KV_REST_API_TOKEN ausentes no .env, pulando.");
    return;
  }
  const redis = async (...cmd) => {
    const r = await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(cmd) });
    const j = await r.json();
    if (!r.ok || j.error) throw new Error(j.error || `Redis ${r.status}`);
    return j.result;
  };
  const chaves = [];
  let cursor = "0";
  do {
    const [prox, lote] = await redis("SCAN", cursor, "COUNT", "500");
    chaves.push(...lote);
    cursor = String(prox);
  } while (cursor !== "0");

  const itens = [];
  for (const chave of chaves) {
    const tipo = await redis("TYPE", chave);
    const pttl = Number(await redis("PTTL", chave));
    let valor;
    if (tipo === "string") valor = await redis("GET", chave);
    else if (tipo === "hash") valor = await redis("HGETALL", chave);
    else if (tipo === "zset") valor = await redis("ZRANGE", chave, "0", "-1", "WITHSCORES");
    else if (tipo === "set") valor = await redis("SMEMBERS", chave);
    else if (tipo === "list") valor = await redis("LRANGE", chave, "0", "-1");
    else { console.warn(`  ignorada (${tipo}): ${chave}`); continue; }
    itens.push({ chave, tipo, pttl, valor });
  }
  fs.writeFileSync(path.join(saida, "redis.json"), JSON.stringify(itens));
  const porTipo = {};
  for (const i of itens) porTipo[i.tipo] = (porTipo[i.tipo] || 0) + 1;
  console.log(`Redis: ${itens.length} chaves`, porTipo);
}

async function exportarBlob() {
  const { list, get } = require("@vercel/blob");
  let cursor;
  let total = 0;
  let bytes = 0;
  do {
    const r = await list({ cursor, limit: 1000, token: process.env.BLOB_READ_WRITE_TOKEN });
    for (const b of r.blobs) {
      const pasta = path.resolve(saida, "blob");
      const alvo = path.resolve(pasta, b.pathname);
      if (!alvo.startsWith(pasta + path.sep)) {
        console.warn(`  ignorado (caminho estranho): ${b.pathname}`);
        continue;
      }
      fs.mkdirSync(path.dirname(alvo), { recursive: true });
      const arq = await get(b.pathname, { access: "private", useCache: false, token: process.env.BLOB_READ_WRITE_TOKEN });
      fs.writeFileSync(alvo, Buffer.from(await new Response(arq.stream).arrayBuffer()));
      total++;
      bytes += b.size;
      console.log(`  ${b.pathname} (${Math.round(b.size / 1024)} KB)`);
    }
    cursor = r.hasMore ? r.cursor : undefined;
  } while (cursor);
  console.log(`Blob: ${total} arquivos, ${(bytes / 1048576).toFixed(1)} MB`);
}

(async () => {
  fs.rmSync(saida, { recursive: true, force: true });
  fs.mkdirSync(saida, { recursive: true });
  await exportarRedis();
  await exportarBlob();
})().catch((erro) => {
  console.error("Falhou:", erro.message);
  process.exit(1);
});
