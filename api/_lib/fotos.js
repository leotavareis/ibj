// Galeria "Momentos da Igreja": guarda a lista das fotos exibidas no site.
// A lista fica num JSON no Vercel Blob (privado, como o dos eventos). As fotos
// novas também vão para o Blob; as iniciais são arquivos do próprio site.
const crypto = require("crypto");
const { put, get, del } = require("@vercel/blob");

const LIMITE = 20;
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
  if (!resultado) return listaInicial();
  return JSON.parse(await new Response(resultado.stream).text());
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
  estado.fotos = todas.slice(0, LIMITE);
  await salvarEstado(estado);
  await apagarArquivos(todas.slice(LIMITE));
  return aceitas.length;
}

async function removerFoto(id) {
  const estado = await lerEstado();
  const foto = estado.fotos.find((f) => f.id === id);
  if (!foto) return false;
  estado.fotos = estado.fotos.filter((f) => f.id !== id);
  // lembra a origem para a rotina semanal não trazer a mesma foto de volta
  if (foto.origemId) estado.removidas = [...estado.removidas, foto.origemId].slice(-500);
  await salvarEstado(estado);
  await apagarArquivos([foto]);
  return true;
}

module.exports = { LIMITE, lerEstado, urlPublica, adicionarFotos, removerFoto };
