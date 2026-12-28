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

async function enviarFoto(arquivo) {
  const { base64: imagem } = await IBJ.reduzirImagem(arquivo, LADO_MAX);
  await IBJ.api("/api/fotos", { metodo: "POST", corpo: { imagem } });
}

// O arquivo vai inteiro no corpo do pedido; o servidor grava e já registra.
// XMLHttpRequest (e não fetch) porque é o que informa o progresso do envio.
function enviarVideo(arquivo) {
  let ext = (arquivo.name.split(".").pop() || "mp4").toLowerCase();
  if (!["mp4", "mov", "webm"].includes(ext)) ext = "mp4";
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", `/api/videos?ext=${ext}`);
    xhr.setRequestHeader("Content-Type", arquivo.type || (ext === "mov" ? "video/quicktime" : "video/mp4"));
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) progresso.value = Math.round((e.loaded / e.total) * 100);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve();
      let erro = "Não foi possível enviar o vídeo.";
      try { erro = JSON.parse(xhr.responseText).erro || erro; } catch {}
      reject(new Error(erro));
    };
    xhr.onerror = () => reject(new Error("Falha de conexão ao enviar o vídeo."));
    xhr.send(arquivo);
  });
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
