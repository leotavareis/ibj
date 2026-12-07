// Vídeos da galeria (formato stories): lista num JSON privado do Vercel Blob,
// como as fotos. Os arquivos sobem direto do navegador para o Blob (upload de
// cliente), porque uma função da Vercel não recebe corpos acima de ~4,5 MB.
const crypto = require("crypto");
const { put, get, del, head } = require("@vercel/blob");

const LIMITE = 12;
const TAMANHO_MAX = 100 * 1024 * 1024; // 100 MB
const TIPOS = ["video/mp4", "video/quicktime", "video/webm"];
const LISTA_PATH = "ibj-videos.json";
const PASTA = "videos/";
// nome gerado no navegador: videos/<uuid>.<ext>
const CAMINHO_VALIDO = /^videos\/[0-9a-f-]{36}\.(mp4|mov|webm)$/;

async function lerVideos() {
  const r = await get(LISTA_PATH, { access: "private", useCache: false });
  return r ? JSON.parse(await new Response(r.stream).text()) : [];
}

async function salvarVideos(lista) {
  await put(LISTA_PATH, JSON.stringify(lista), {
    access: "private",
    contentType: "application/json",
    addRandomSuffix: false,
    allowOverwrite: true,
    cacheControlMaxAge: 60,
  });
}

// Registra um vídeo que já subiu para o Blob. Confere que o arquivo existe,
// está na pasta de vídeos e é de um tipo aceito.
async function registrarVideo(pathname, titulo) {
  if (typeof pathname !== "string" || !CAMINHO_VALIDO.test(pathname)) return null;
  const info = await head(pathname).catch(() => null);
  if (!info || !TIPOS.includes(info.contentType)) return null;
  const lista = await lerVideos();
  if (lista.some((v) => v.arquivo === pathname)) return null;
  const video = {
    id: crypto.randomUUID(),
    arquivo: pathname,
    titulo: String(titulo || "").trim().slice(0, 40),
    adicionadoEm: new Date().toISOString(),
  };
  const todas = [video, ...lista];
  await salvarVideos(todas.slice(0, LIMITE));
  const sobras = todas.slice(LIMITE).map((v) => v.arquivo);
  if (sobras.length) await del(sobras);
  return video;
}

async function removerVideo(id) {
  const lista = await lerVideos();
  const video = lista.find((v) => v.id === id);
  if (!video) return false;
  await salvarVideos(lista.filter((v) => v.id !== id));
  await del(video.arquivo);
  return true;
}

module.exports = { LIMITE, TAMANHO_MAX, TIPOS, PASTA, CAMINHO_VALIDO, lerVideos, registrarVideo, removerVideo };
