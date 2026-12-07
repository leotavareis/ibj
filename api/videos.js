const { Readable } = require("stream");
const { get, issueSignedToken } = require("@vercel/blob");
const { handleUploadPresigned } = require("@vercel/blob/client");
const { sessaoValida, lerCorpoJSON } = require("./_lib/auth");
const v = require("./_lib/videos");

// GET /api/videos            -> lista pública dos vídeos (stories)
// GET /api/videos?id=...     -> o vídeo em si (aceita Range, exigido pelo iPhone)
// POST /api/videos {type: "blob.generate-presigned-url", ...} -> autoriza o upload (login)
// POST /api/videos {pathname, titulo} -> registra o vídeo enviado (login)
// DELETE /api/videos {id}    -> exclui (login)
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

    if (req.method === "POST" || req.method === "DELETE") {
      if (!sessaoValida(req)) {
        res.status(401).json({ erro: "Não autenticado. Faça login na área restrita." });
        return;
      }
      const corpo = await lerCorpoJSON(req);

      if (req.method === "DELETE") {
        if (!corpo.id || !(await v.removerVideos([corpo.id]))) {
          res.status(404).json({ erro: "Vídeo não encontrado." });
          return;
        }
        res.status(200).json({ ok: true });
        return;
      }

      // O projeto usa a credencial OIDC da Vercel (sem BLOB_READ_WRITE_TOKEN),
      // por isso o envio é autorizado com URL pré-assinada, não com handleUpload.
      if (corpo.type === "blob.generate-presigned-url") {
        const resposta = await handleUploadPresigned({
          request: req,
          body: corpo,
          getSignedToken: async (pathname) => {
            if (!v.CAMINHO_VALIDO.test(pathname)) throw new Error("Caminho inválido");
            const limites = { allowedContentTypes: v.TIPOS, maximumSizeInBytes: v.TAMANHO_MAX };
            const token = await issueSignedToken({ pathname, operations: ["put"], ...limites });
            return { token, urlOptions: limites };
          },
        });
        res.status(200).json(resposta);
        return;
      }

      const video = await v.registrarVideo(corpo.pathname, corpo.titulo);
      if (!video) {
        res.status(400).json({ erro: "Vídeo inválido." });
        return;
      }
      res.status(200).json({ ok: true, id: video.id });
      return;
    }

    res.setHeader("Allow", "GET, POST, DELETE");
    res.status(405).json({ erro: "Método não permitido." });
  } catch (erro) {
    console.error(erro);
    res.status(500).json({ erro: "Não foi possível acessar os vídeos." });
  }
};
