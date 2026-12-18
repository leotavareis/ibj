// Grava no Redis da VM o redis.json gerado por exportar.js. Substitui as
// chaves que já existirem (a Vercel é a fonte da verdade até a troca do DNS).
// Roda dentro do contêiner da API, que já tem o pacote "redis":
//
//   docker cp redis.json ibj-api:/tmp/redis.json
//   docker exec ibj-api node servidor/migracao/importar.js /tmp/redis.json
//
// Os arquivos do Blob não passam por aqui: vão direto para /opt/ibj/dados/blob.
const fs = require("fs");
const { createClient } = require("redis");

(async () => {
  const itens = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
  const c = createClient({ url: process.env.REDIS_URL });
  await c.connect();
  let n = 0;
  for (const { chave, tipo, pttl, valor } of itens) {
    const multi = c.multi().del(chave);
    if (tipo === "string") multi.set(chave, valor);
    else if (tipo === "hash" && valor.length) multi.sendCommand(["HSET", chave, ...valor]);
    else if (tipo === "zset" && valor.length) {
      const pares = [];
      for (let i = 0; i < valor.length; i += 2) pares.push(String(valor[i + 1]), valor[i]);
      multi.sendCommand(["ZADD", chave, ...pares]);
    } else if (tipo === "set" && valor.length) multi.sendCommand(["SADD", chave, ...valor]);
    else if (tipo === "list" && valor.length) multi.sendCommand(["RPUSH", chave, ...valor]);
    if (pttl > 0) multi.pExpire(chave, pttl);
    await multi.exec();
    n++;
  }
  console.log(`Importadas ${n} chaves. Total no Redis agora: ${await c.dbSize()}`);
  await c.quit();
})().catch((erro) => {
  console.error("Falhou:", erro.message);
  process.exit(1);
});
