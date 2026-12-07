// Aba Fotos > Vídeos (stories). O arquivo sobe direto do navegador para o
// Vercel Blob; depois o vídeo é registrado na lista do site.
import { uploadPresigned } from "https://esm.sh/@vercel/blob@2.9.0/client";

const form = document.getElementById("form-video");
const campoArquivo = document.getElementById("video-arquivo");
const botao = document.getElementById("video-botao");
const progresso = document.getElementById("video-progresso");
const aviso = document.getElementById("videos-aviso");
const TAMANHO_MAX = 100 * 1024 * 1024;

function avisar(texto, ok) {
  aviso.textContent = texto;
  aviso.className = "small mb-0 " + (ok ? "text-success" : "text-danger");
  aviso.hidden = !texto;
}

async function enviarUm(arquivo, titulo, aoProgredir) {
  let ext = (arquivo.name.split(".").pop() || "mp4").toLowerCase();
  if (!["mp4", "mov", "webm"].includes(ext)) ext = "mp4";
  const blob = await uploadPresigned(`videos/${crypto.randomUUID()}.${ext}`, arquivo, {
    access: "private",
    handleUploadUrl: "/api/videos",
    contentType: arquivo.type || (ext === "mov" ? "video/quicktime" : "video/mp4"),
    multipart: arquivo.size > 20 * 1024 * 1024,
    onUploadProgress: ({ percentage }) => aoProgredir(percentage),
  });
  const r = await fetch("/api/videos", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pathname: blob.pathname, titulo }),
  });
  if (r.status === 401) { location.reload(); throw new Error("sessão"); }
  if (!r.ok) throw new Error();
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const arquivos = Array.from(campoArquivo.files);
  if (!arquivos.length) return;
  const grandes = arquivos.filter((a) => a.size > TAMANHO_MAX).map((a) => a.name);
  if (grandes.length) {
    avisar(`Passa de 100 MB: ${grandes.join(", ")}. Tire esse(s) da seleção ou compacte antes de enviar.`);
    return;
  }
  avisar("");
  botao.disabled = true;
  campoArquivo.disabled = true;
  progresso.hidden = false;
  const falhas = [];
  // um por vez: cada registro grava a lista; dois juntos poderiam se sobrescrever
  for (const [n, arquivo] of arquivos.entries()) {
    botao.textContent = `Enviando ${n + 1} de ${arquivos.length}…`;
    progresso.value = 0;
    try {
      await enviarUm(arquivo, "", (p) => (progresso.value = p));
    } catch (erro) {
      if (erro.message === "sessão") return;
      falhas.push(arquivo.name);
    }
  }
  const enviados = arquivos.length - falhas.length;
  if (falhas.length) {
    avisar(`${enviados} de ${arquivos.length} enviado(s). Não foi possível enviar: ${falhas.join(", ")}. Tente esses de novo.`);
  } else {
    form.reset();
    avisar(enviados > 1 ? `${enviados} vídeos publicados no site.` : "Vídeo publicado no site.", true);
  }
  botao.innerHTML = '<i class="fa-solid fa-upload me-2"></i>Enviar vídeos';
  botao.disabled = false;
  campoArquivo.disabled = false;
  progresso.hidden = true;
  window.carregarFotos();
});
