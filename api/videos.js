const crypto = require("crypto");
const { Readable, Transform } = require("stream");
const { get, put, del } = require("./_lib/blob");
const { lerCorpoJSON } = require("./_lib/auth");
const acesso = require("./_lib/acesso");
const auditoria = require("./_lib/auditoria");
const v = require("./_lib/videos");

// GET /api/videos            -> lista pública dos vídeos (stories)
// GET /api/videos?id=...     -> o vídeo em si (aceita Range, exigido pelo iPhone)
// PUT /api/videos?ext=mp4    -> envia o vídeo (corpo = o próprio arquivo) e registra (login)
// POST /api/videos {pathname, titulo} -> registra um vídeo que já está no disco (login)
// DELETE /api/videos {id}    -> exclui (login)

// O arquivo chega cru no corpo do pedido e vai direto para o disco, sem passar
// pela memória. Passou de 100 MB, o envio é cortado e nada fica gravado.
async function receberVideo(req, res, q) {
  const ext = new URL(req.url, "http://x").searchParams.get("ext");
  if (!["mp4", "mov", "webm"].includes(ext)) {
    res.status(400).json({ erro: "Formato de vídeo não aceito." });
    return;
  }
  const declarado = Number(req.headers["content-length"] || 0);
  if (declarado > v.TAMANHO_MAX) {
    res.status(413).json({ erro: "Vídeo grande demais (máximo 100 MB)." });
    return;
  }
  const pathname = `${v.PASTA}${crypto.randomUUID()}.${ext}`;
  let recebidos = 0;
  const limite = new Transform({
    transform(pedaco, _cod, pronto) {
      recebidos += pedaco.length;
      if (recebidos > v.TAMANHO_MAX) return pronto(new Error("grande demais"));
      pronto(null, pedaco);
    },
  });
  req.on("error", (erro) => limite.destroy(erro));
  try {
    await put(pathname, req.pipe(limite));
  } catch (erro) {
    res.status(recebidos > v.TAMANHO_MAX ? 413 : 400).json({ erro: "Não foi possível receber o vídeo." });
    return;
  }
  const video = recebidos ? await v.registrarVideo(pathname, "") : null;
  if (!video) {
    await del(pathname);
    res.status(400).json({ erro: "Vídeo inválido." });
    return;
  }
  await auditoria.registrar(req, q, "video.enviar", { alvo: { tipo: "vídeo", id: video.id }, detalhe: { tamanho: recebidos, formato: ext } });
  res.status(200).json({ ok: true, id: video.id });
}

module.exports = async (req, res) => {
  try {
    if (req.method === "GET") {
      const id = new URL(req.url, "http://x").searchParams.get("id");
      const lista = await v.lerVideos();
      if (!id) {
        res.setHeader("Cache-Control", "no-cache");
        res.status(200).json(lista.map((x) => ({
          id: x.id,
          titulo: x.titulo,
          url: `/api/videos?id=${encodeURIComponent(x.id)}`,
        })));
        return;
      }
      const video = lista.find((x) => x.id === id);
      const range = req.headers.range;
      const arq = video && (await get(video.arquivo, { access: "private", headers: range ? { range } : undefined }));
      if (!arq) {
        res.status(404).json({ erro: "Vídeo não encontrado." });
        return;
      }
      const h = arq.headers;
      res.setHeader("Content-Type", arq.blob.contentType);
      res.setHeader("Accept-Ranges", "bytes");
      res.setHeader("Cache-Control", "public, max-age=3600");
      if (h.get("content-length")) res.setHeader("Content-Length", h.get("content-length"));
      if (h.get("content-range")) {
        res.setHeader("Content-Range", h.get("content-range"));
        res.statusCode = 206;
      }
      Readable.fromWeb(arq.stream).pipe(res);
      return;
    }

    if (req.method === "PUT") {
      const q = await acesso.exigir(req, res, "site");
      if (!q) return;
      return receberVideo(req, res, q);
    }

    if (req.method === "POST" || req.method === "DELETE") {
      const q = await acesso.exigir(req, res, "site");
      if (!q) return;
      const corpo = await lerCorpoJSON(req);

      if (req.method === "DELETE") {
        const antes = (await v.lerVideos()).find((x) => x.id === corpo.id);
        if (!corpo.id || !(await v.removerVideos([corpo.id]))) {
          res.status(404).json({ erro: "Vídeo não encontrado." });
          return;
        }
        await auditoria.registrar(req, q, "video.excluir", { alvo: { tipo: "vídeo", id: corpo.id, nome: antes && antes.titulo }, antes });
        res.status(200).json({ ok: true });
        return;
      }

      const video = await v.registrarVideo(corpo.pathname, corpo.titulo);
      if (!video) {
        res.status(400).json({ erro: "Vídeo inválido." });
        return;
      }
      await auditoria.registrar(req, q, "video.registrar", { alvo: { tipo: "vídeo", id: video.id, nome: video.titulo }, depois: video });
      res.status(200).json({ ok: true, id: video.id });
      return;
    }

    res.setHeader("Allow", "GET, POST, PUT, DELETE");
    res.status(405).json({ erro: "Método não permitido." });
  } catch (erro) {
    console.error(erro);
    res.status(500).json({ erro: "Não foi possível acessar os vídeos." });
  }
};
