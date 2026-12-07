// Aba Fotos > Vídeos (stories). O arquivo sobe direto do navegador para o
// Vercel Blob; depois o vídeo é registrado na lista do site.
import { upload } from "https://esm.sh/@vercel/blob@2.9.0/client";

const form = document.getElementById("form-video");
const campoArquivo = document.getElementById("video-arquivo");
const campoTitulo = document.getElementById("video-titulo");
const botao = document.getElementById("video-botao");
const progresso = document.getElementById("video-progresso");
const aviso = document.getElementById("videos-aviso");
const lista = document.getElementById("lista-videos");
const total = document.getElementById("videos-total");

const TAMANHO_MAX = 100 * 1024 * 1024;

function avisar(texto, ok) {
  aviso.textContent = texto;
  aviso.className = "small mb-3 " + (ok ? "text-success" : "text-danger");
  aviso.hidden = !texto;
}

async function carregar() {
  try {
    const r = await fetch("/api/videos", { credentials: "include" });
    if (!r.ok) throw new Error();
    render(await r.json());
  } catch {
    avisar("Não foi possível carregar os vídeos.");
  }
}

function render(videos) {
  total.textContent = `(${videos.length})`;
  lista.replaceChildren(...videos.map((video, i) => {
    const item = document.createElement("figure");
    const el = document.createElement("video");
    el.src = video.url + "#t=0.5";
    el.preload = "metadata";
    el.muted = true;
    el.playsInline = true;
    el.controls = true;
    const legenda = document.createElement("figcaption");
    legenda.textContent = video.titulo || `Vídeo ${i + 1}`;
    const excluir = document.createElement("button");
    excluir.type = "button";
    excluir.innerHTML = '<i class="fa-solid fa-trash me-2"></i>Excluir';
    excluir.setAttribute("aria-label", `Excluir vídeo ${i + 1}`);
    excluir.addEventListener("click", () => remover(video.id));
    item.append(el, legenda, excluir);
    return item;
  }));
}

async function remover(id) {
  if (!confirm("Excluir este vídeo do site?")) return;
  avisar("");
  lista.querySelectorAll("button").forEach((b) => (b.disabled = true));
  try {
    const r = await fetch("/api/videos", {
      method: "DELETE",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    if (r.status === 401) return location.reload();
    if (!r.ok) throw new Error();
  } catch {
    avisar("Não foi possível excluir. Tente novamente.");
  }
  carregar();
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const arquivo = campoArquivo.files[0];
  if (!arquivo) return;
  if (arquivo.size > TAMANHO_MAX) {
    avisar("O vídeo passa de 100 MB. Grave um trecho menor ou compacte antes de enviar.");
    return;
  }
  avisar("");
  botao.disabled = true;
  progresso.hidden = false;
  progresso.value = 0;
  try {
    const ext = (arquivo.name.split(".").pop() || "mp4").toLowerCase();
    const blob = await upload(`videos/video.${ext}`, arquivo, {
      access: "private",
      handleUploadUrl: "/api/videos",
      contentType: arquivo.type || (ext === "mov" ? "video/quicktime" : "video/mp4"),
      multipart: arquivo.size > 20 * 1024 * 1024,
      onUploadProgress: ({ percentage }) => (progresso.value = percentage),
    });
    const r = await fetch("/api/videos", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pathname: blob.pathname, titulo: campoTitulo.value }),
    });
    if (r.status === 401) return location.reload();
    if (!r.ok) throw new Error();
    form.reset();
    avisar("Vídeo publicado no site.", true);
    carregar();
  } catch {
    avisar("Não foi possível enviar o vídeo. Confira a conexão e tente novamente.");
  } finally {
    botao.disabled = false;
    progresso.hidden = true;
  }
});

carregar();
