// Galeria: envio de fotos e vídeos, juntos na mesma seleção.
// - Fotos: reduzidas aqui no navegador e enviadas para /api/fotos.
// - Vídeos: sobem direto para o Vercel Blob e depois são registrados em /api/videos.
const form = document.getElementById("form-video");
const campoArquivo = document.getElementById("video-arquivo");
const botao = document.getElementById("video-botao");
const progresso = document.getElementById("video-progresso");
const aviso = document.getElementById("videos-aviso");
const VIDEO_MAX = 100 * 1024 * 1024;
const LIMITES = { fotos: 20, videos: 12 }; // iguais aos do servidor (api/_lib)
const LADO_MAX = 1600; // px

const ehVideo = (a) => a.type.startsWith("video/") || /\.(mp4|mov|webm)$/i.test(a.name);
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

function avisar(texto, ok) {
  aviso.textContent = texto;
  aviso.className = "small mb-0 " + (ok ? "text-success" : "text-danger");
  aviso.hidden = !texto;
}

// Reduz a foto e devolve o JPEG em base64. O navegador já aplica a rotação da câmera.
async function reduzirFoto(arquivo) {
  const url = URL.createObjectURL(arquivo);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const escala = Math.min(1, LADO_MAX / Math.max(img.naturalWidth, img.naturalHeight));
    const tela = document.createElement("canvas");
    tela.width = Math.max(1, Math.round(img.naturalWidth * escala));
    tela.height = Math.max(1, Math.round(img.naturalHeight * escala));
    const ctx = tela.getContext("2d");
    ctx.fillStyle = "#fff"; // fundo branco para PNG transparente
    ctx.fillRect(0, 0, tela.width, tela.height);
    ctx.drawImage(img, 0, 0, tela.width, tela.height);
    return tela.toDataURL("image/jpeg", 0.85).split(",")[1];
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function enviarFoto(arquivo) {
  const imagem = await reduzirFoto(arquivo);
  await IBJ.api("/api/fotos", { metodo: "POST", corpo: { imagem } });
}

async function enviarVideo(arquivo) {
  // carregado só quando precisa: uma falha aqui não impede o envio de fotos
  const { uploadPresigned } = await import("https://esm.sh/@vercel/blob@2.9.0/client");
  let ext = (arquivo.name.split(".").pop() || "mp4").toLowerCase();
  if (!["mp4", "mov", "webm"].includes(ext)) ext = "mp4";
  const blob = await uploadPresigned(`videos/${crypto.randomUUID()}.${ext}`, arquivo, {
    access: "private",
    handleUploadUrl: "/api/videos",
    contentType: arquivo.type || (ext === "mov" ? "video/quicktime" : "video/mp4"),
    multipart: arquivo.size > 20 * 1024 * 1024,
    onUploadProgress: ({ percentage }) => (progresso.value = percentage),
  });
  await IBJ.api("/api/videos", { metodo: "POST", corpo: { pathname: blob.pathname, titulo: "" } });
}

// Avisa antes quando os envios vão tirar itens antigos do site.
async function confirmarLimite(nFotos, nVideos) {
  const lista = await IBJ.api("/api/fotos"); // contagem atual, direto do servidor
  const atual = { videos: lista.filter((x) => x.tipo === "video").length };
  atual.fotos = lista.length - atual.videos;
  const saem = [];
  const fotos = nFotos ? Math.max(0, atual.fotos + nFotos - LIMITES.fotos) : 0;
  const videos = nVideos ? Math.max(0, atual.videos + nVideos - LIMITES.videos) : 0;
  if (fotos) saem.push(plural(fotos, "foto antiga", "fotos antigas"));
  if (videos) saem.push(plural(videos, "vídeo antigo", "vídeos antigos"));
  if (!saem.length) return true;
  return IBJ.confirmar({
    titulo: "A galeria vai passar do limite",
    texto: `Cabem ${LIMITES.fotos} fotos e ${LIMITES.videos} vídeos. Para abrir espaço, vai sair do site: ${saem.join(" e ")}. Não dá para desfazer.`,
    botao: "Enviar assim mesmo",
  });
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const arquivos = Array.from(campoArquivo.files);
  if (!arquivos.length) return avisar("Escolha as fotos e os vídeos primeiro.");
  const videos = arquivos.filter(ehVideo);
  const nFotos = arquivos.length - videos.length;
  const grandes = videos.filter((a) => a.size > VIDEO_MAX).map((a) => a.name);
  if (grandes.length) {
    return avisar(`Passa de 100 MB: ${grandes.join(", ")}. Tire da seleção ou compacte antes de enviar.`);
  }
  if (nFotos > LIMITES.fotos || videos.length > LIMITES.videos) {
    return avisar(`Escolha no máximo ${LIMITES.fotos} fotos e ${LIMITES.videos} vídeos por vez.`);
  }
  avisar("");
  try {
    if (!(await confirmarLimite(nFotos, videos.length))) return;
  } catch (erro) {
    return avisar(erro.message);
  }

  const rotulo = botao.innerHTML;
  botao.disabled = true;
  campoArquivo.disabled = true;
  progresso.hidden = false;
  const falhas = [];
  // um por vez: cada envio grava a lista; dois juntos poderiam se sobrescrever
  for (const [n, arquivo] of arquivos.entries()) {
    botao.textContent = `Enviando ${n + 1} de ${arquivos.length}…`;
    progresso.value = 0;
    try {
      await (ehVideo(arquivo) ? enviarVideo(arquivo) : enviarFoto(arquivo));
      progresso.value = 100;
    } catch (erro) {
      console.error(erro);
      falhas.push(arquivo.name);
      if (document.getElementById("tela-painel").hidden) break; // a sessão terminou
    }
  }
  if (falhas.length) {
    avisar(`Não foi possível enviar: ${falhas.join(", ")}. Confira se são fotos JPG, PNG ou WebP, ou vídeos MP4 ou MOV, e tente de novo.`);
  } else {
    avisar(arquivos.length > 1 ? `${arquivos.length} itens publicados no site.` : "Publicado no site.", true);
  }
  form.reset();
  botao.innerHTML = rotulo;
  botao.disabled = false;
  campoArquivo.disabled = false;
  progresso.hidden = true;
  window.carregarFotos();
});
