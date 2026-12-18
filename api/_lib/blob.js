// Armazenamento de arquivos em disco, no lugar do Vercel Blob. Mantém as mesmas
// funções (put, get, del, head) e o mesmo formato de resposta que o resto da API
// já usava, então só o "require" mudou nos outros arquivos.
//
// Os arquivos ficam em $DATA_DIR/blob/<caminho>, por exemplo
// /dados/blob/fotos/<uuid>.jpg. O tipo do arquivo sai da extensão.
const fs = require("fs");
const fsp = require("fs/promises");
const path = require("path");
const crypto = require("crypto");
const { Readable } = require("stream");

const RAIZ = path.resolve(process.env.DATA_DIR || path.join(__dirname, "..", "..", "dados"), "blob");

const TIPOS = {
  ".json": "application/json",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
};
const tipoDe = (caminho) => TIPOS[path.extname(caminho).toLowerCase()] || "application/octet-stream";

// Recusa qualquer caminho que tente sair da pasta de dados (../, absoluto etc.).
function local(caminho) {
  if (typeof caminho !== "string" || !caminho || caminho.includes("\0")) throw new Error("Caminho inválido");
  const alvo = path.resolve(RAIZ, caminho);
  if (!alvo.startsWith(RAIZ + path.sep)) throw new Error("Caminho inválido");
  return alvo;
}

// Grava num arquivo temporário e renomeia: quem lê nunca vê um arquivo pela metade.
async function put(caminho, conteudo) {
  const alvo = local(caminho);
  await fsp.mkdir(path.dirname(alvo), { recursive: true });
  const tmp = `${alvo}.${crypto.randomUUID()}.tmp`;
  try {
    if (conteudo && typeof conteudo.pipe === "function") {
      await new Promise((ok, falha) => {
        const saida = fs.createWriteStream(tmp);
        conteudo.on("error", falha);
        saida.on("error", falha);
        saida.on("finish", ok);
        conteudo.pipe(saida);
      });
    } else {
      await fsp.writeFile(tmp, conteudo);
    }
    await fsp.rename(tmp, alvo);
  } catch (erro) {
    await fsp.rm(tmp, { force: true });
    throw erro;
  }
  return { pathname: caminho, contentType: tipoDe(caminho) };
}

async function head(caminho) {
  const info = await fsp.stat(local(caminho)).catch(() => null);
  if (!info || !info.isFile()) return null;
  return { pathname: caminho, size: info.size, contentType: tipoDe(caminho), uploadedAt: info.mtime };
}

// Devolve null se o arquivo não existe. Aceita { headers: { range } } para vídeos.
async function get(caminho, opcoes = {}) {
  const alvo = local(caminho);
  const info = await head(caminho);
  if (!info) return null;
  const headers = new Headers();
  let inicio = 0;
  let fim = info.size - 1;
  const range = opcoes.headers && opcoes.headers.range;
  const m = typeof range === "string" && /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  if (m && (m[1] || m[2]) && info.size > 0) {
    if (m[1]) {
      inicio = Number(m[1]);
      if (m[2]) fim = Math.min(Number(m[2]), info.size - 1);
    } else {
      inicio = Math.max(0, info.size - Number(m[2])); // bytes=-N: os últimos N
    }
    if (inicio <= fim) headers.set("content-range", `bytes ${inicio}-${fim}/${info.size}`);
    else { inicio = 0; fim = info.size - 1; }
  }
  headers.set("content-length", String(Math.max(0, fim - inicio + 1)));
  const fluxo = info.size ? fs.createReadStream(alvo, { start: inicio, end: fim }) : Readable.from([]);
  return { stream: Readable.toWeb(fluxo), headers, blob: info };
}

async function del(caminhos) {
  for (const c of [].concat(caminhos)) await fsp.rm(local(c), { force: true });
}

module.exports = { put, get, head, del, RAIZ };
