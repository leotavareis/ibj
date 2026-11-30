const { Readable } = require("stream");
const { get } = require("@vercel/blob");
const { sessaoValida, lerCorpoJSON } = require("./_lib/auth");
const { lerEstado, urlPublica, removerFoto, destacarFoto } = require("./_lib/fotos");

// GET /api/fotos          -> lista pública das fotos da galeria
// GET /api/fotos?id=...   -> a imagem em si (só se ainda estiver na lista)
// DELETE /api/fotos {id}  -> exclui uma foto (exige login)
// POST /api/fotos {id}    -> escolhe a foto que abre no centro (exige login)
module.exports = async (req, res) => {
  try {
    if (req.method === "GET") {
      const id = new URL(req.url, "http://x").searchParams.get("id");
      const { fotos, destaque } = await lerEstado();
      if (!id) {
        res.setHeader("Cache-Control", "no-cache");
        res.status(200).json(fotos.map((f) => ({ id: f.id, url: urlPublica(f), destaque: f.id === destaque })));
        return;
      }
      const foto = fotos.find((f) => f.id === id && f.arquivo);
      const arquivo = foto && (await get(foto.arquivo, { access: "private" }));
      if (!arquivo) {
        res.status(404).json({ erro: "Foto não encontrada." });
        return;
      }
      res.setHeader("Content-Type", arquivo.blob.contentType);
      res.setHeader("Cache-Control", "public, max-age=3600");
      Readable.fromWeb(arquivo.stream).pipe(res);
      return;
    }

    if (req.method === "DELETE" || req.method === "POST") {
      if (!sessaoValida(req)) {
        res.status(401).json({ erro: "Não autenticado. Faça login na área restrita." });
        return;
      }
      const { id } = await lerCorpoJSON(req);
      const acao = req.method === "DELETE" ? removerFoto : destacarFoto;
      if (!id || !(await acao(id))) {
        res.status(404).json({ erro: "Foto não encontrada." });
        return;
      }
      res.status(200).json({ ok: true });
      return;
    }

    res.setHeader("Allow", "GET, POST, DELETE");
    res.status(405).json({ erro: "Método não permitido." });
  } catch (erro) {
    console.error(erro);
    res.status(500).json({ erro: "Não foi possível acessar as fotos." });
  }
};
