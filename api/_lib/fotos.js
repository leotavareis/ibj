// Galeria "Momentos da Igreja": guarda a lista das fotos exibidas no site.
// A lista fica num JSON no Vercel Blob (privado, como o dos eventos). As fotos
// novas também vão para o Blob; as iniciais são arquivos do próprio site.
const crypto = require("crypto");
const { put, get, del } = require("@vercel/blob");

const LIMITE = 20;
// Foto do pastor: abre no centro da galeria. Pode ser trocada no /admin.
const DESTAQUE_PADRAO = "momento-013";
const LISTA_PATH = "ibj-fotos.json";
const TIPOS = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

// Ponto de partida, usado enquanto nada foi salvo no Blob.
function listaInicial() {
  const fotos = Array.from({ length: LIMITE }, (_, i) => {
    const n = String(i + 1).padStart(3, "0");
    return { id: `momento-${n}`, estatica: `/img/momentos/momento-${n}.jpg` };
  });
  return { fotos, removidas: [] };
}

// Erros de leitura NÃO são engolidos: devolver a lista inicial numa falha
// momentânea faria a próxima gravação apagar a galeria verdadeira.
async function lerEstado() {
  const resultado = await get(LISTA_PATH, { access: "private", useCache: false });
  const estado = resultado
    ? JSON.parse(await new Response(resultado.stream).text())
    : listaInicial();
  if (estado.destaque === undefined) estado.destaque = DESTAQUE_PADRAO;
  return estado;
}

async function salvarEstado(estado) {
  await put(LISTA_PATH, JSON.stringify(estado), {
    access: "private",
    contentType: "application/json",
    addRandomSuffix: false,
    allowOverwrite: true,
    cacheControlMaxAge: 60,
  });
}

function urlPublica(foto) {
  return foto.estatica || `/api/fotos?id=${encodeURIComponent(foto.id)}`;
}

async function apagarArquivos(fotos) {
  const caminhos = fotos.map((f) => f.arquivo).filter(Boolean);
  if (caminhos.length) await del(caminhos);
}

// Para a rotina semanal: recebe [{ origemId, buffer, contentType }] na ordem de
// exibição, ignora repetidas e já excluídas, e mantém só as 20 mais recentes.
async function adicionarFotos(novas) {
  const estado = await lerEstado();
  const conhecidas = new Set([...estado.removidas, ...estado.fotos.map((f) => f.origemId)]);
  const aceitas = [];
  for (const nova of novas) {
    if (aceitas.length >= LIMITE) break;
    const ext = TIPOS[nova.contentType];
    if (!ext || !nova.origemId || conhecidas.has(nova.origemId)) continue;
    conhecidas.add(nova.origemId);
    const id = crypto.randomUUID();
    const arquivo = `fotos/${id}.${ext}`;
    await put(arquivo, nova.buffer, { access: "private", contentType: nova.contentType, addRandomSuffix: false });
    aceitas.push({ id, arquivo, origemId: nova.origemId, adicionadaEm: new Date().toISOString() });
  }
  if (!aceitas.length) return 0;
  const todas = [...aceitas, ...estado.fotos];
  const mantidas = todas.slice(0, LIMITE);
  const sobras = todas.slice(LIMITE);
  // a foto em destaque nunca sai por idade: toma o lugar da última da lista
  const i = sobras.findIndex((f) => f.id === estado.destaque);
  if (i !== -1) sobras.splice(i, 1, ...mantidas.splice(-1, 1, sobras[i]));
  estado.fotos = mantidas;
  await salvarEstado(estado);
  await apagarArquivos(sobras);
  return aceitas.length;
}

// Exclui várias fotos numa gravação só. Devolve quantas saíram.
async function removerFotos(ids) {
  const alvo = new Set(ids);
  const estado = await lerEstado();
  const saem = estado.fotos.filter((f) => alvo.has(f.id));
  if (!saem.length) return 0;
  estado.fotos = estado.fotos.filter((f) => !alvo.has(f.id));
  // lembra a origem para a rotina semanal não trazer a mesma foto de volta
  const origens = saem.map((f) => f.origemId).filter(Boolean);
  estado.removidas = [...estado.removidas, ...origens].slice(-500);
  await salvarEstado(estado);
  await apagarArquivos(saem);
  return saem.length;
}

// O destaque pode ser uma foto ou um vídeo: quem chama confere se o id existe.
async function destacar(id) {
  const estado = await lerEstado();
  estado.destaque = id;
  await salvarEstado(estado);
}

// Base64 -> Buffer, só se for mesmo um JPEG e couber no tamanho. Senão, null.
function lerJpeg(base64, tamanhoMax) {
  if (typeof base64 !== "string") return null;
  const b = Buffer.from(base64, "base64");
  const ehJpeg = b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  return ehJpeg && b.length <= tamanhoMax ? b : null;
}

module.exports = { LIMITE, lerJpeg, lerEstado, urlPublica, adicionarFotos, removerFotos, destacar };
