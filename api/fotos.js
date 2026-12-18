const crypto = require("crypto");
const { Readable } = require("stream");
const { get } = require("./_lib/blob");
const { lerCorpoJSON } = require("./_lib/auth");
const acesso = require("./_lib/acesso");
const auditoria = require("./_lib/auditoria");
const { lerJpeg, lerEstado, urlPublica, adicionarFotos, removerFotos, destacar } = require("./_lib/fotos");
const { lerVideos, removerVideos } = require("./_lib/videos");

// A galeria "Momentos" mostra fotos e vídeos juntos, num carrossel só.
// GET /api/fotos            -> lista pública [{ id, tipo: "foto"|"video", url, destaque }]
// GET /api/fotos?id=...     -> a imagem em si (só se ainda estiver na lista)
// DELETE /api/fotos {ids}   -> exclui fotos e/ou vídeos (exige login)
// POST /api/fotos {id}      -> escolhe a foto ou o vídeo que abre no centro (exige login)
// POST /api/fotos {imagem}  -> adiciona uma foto, JPEG em base64 (exige login)

// A Vercel recusa pedidos acima de ~4,5 MB, e o base64 aumenta o arquivo em 1/3.
const TAMANHO_MAX_FOTO = 3 * 1024 * 1024;

// Mais recentes primeiro; as fotos iniciais do site (sem data) vão no fim, na ordem delas.
function montarGaleria(estado, videos) {
  const itens = [
    ...videos.map((x) => ({ id: x.id, tipo: "video", url: `/api/videos?id=${encodeURIComponent(x.id)}`, data: x.adicionadoEm })),
    ...estado.fotos.map((f) => ({ id: f.id, tipo: "foto", url: urlPublica(f), data: f.adicionadaEm })),
  ];
  const comData = itens.filter((x) => x.data).sort((a, b) => (a.data < b.data ? 1 : -1));
  const semData = itens.filter((x) => !x.data);
  return [...comData, ...semData].map(({ data, ...x }) => ({ ...x, destaque: x.id === estado.destaque }));
}

module.exports = async (req, res) => {
  try {
    if (req.method === "GET") {
      const id = new URL(req.url, "http://x").searchParams.get("id");
      const estado = await lerEstado();
      if (!id) {
        res.setHeader("Cache-Control", "no-cache");
        res.status(200).json(montarGaleria(estado, await lerVideos()));
        return;
      }
      const foto = estado.fotos.find((f) => f.id === id && f.arquivo);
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
      const q = await acesso.exigir(req, res, "site");
      if (!q) return;
      const corpo = await lerCorpoJSON(req);

      if (req.method === "DELETE") {
        const ids = (Array.isArray(corpo.ids) ? corpo.ids : [corpo.id]).filter((x) => typeof x === "string");
        if (!ids.length) {
          res.status(400).json({ erro: "Nada selecionado." });
          return;
        }
        // em sequência: cada uma grava a própria lista no Blob
        const fotos = await removerFotos(ids);
        const videos = await removerVideos(ids);
        if (!fotos && !videos) {
          res.status(404).json({ erro: "Itens não encontrados." });
          return;
        }
        await auditoria.registrar(req, q, "galeria.excluir", { detalhe: { ids, removidos: fotos + videos } });
        res.status(200).json({ ok: true, removidos: fotos + videos });
        return;
      }

      if (corpo.imagem !== undefined) {
        // o painel já manda a foto reduzida, sempre em JPEG
        const buffer = lerJpeg(corpo.imagem, TAMANHO_MAX_FOTO);
        if (!buffer) {
          res.status(400).json({ erro: "Foto inválida ou grande demais." });
          return;
        }
        const origemId = `painel-${crypto.randomUUID()}`;
        await adicionarFotos([{ origemId, buffer, contentType: "image/jpeg" }]);
        await auditoria.registrar(req, q, "galeria.adicionar", { detalhe: { origemId, tamanho: buffer.length } });
        res.status(200).json({ ok: true });
        return;
      }

      const { id } = corpo;
      const [estado, videos] = await Promise.all([lerEstado(), lerVideos()]);
      const existe = estado.fotos.some((f) => f.id === id) || videos.some((x) => x.id === id);
      if (!id || !existe) {
        res.status(404).json({ erro: "Item não encontrado." });
        return;
      }
      await destacar(id);
      await auditoria.registrar(req, q, "galeria.destaque", { antes: { destaque: estado.destaque }, depois: { destaque: id } });
      res.status(200).json({ ok: true });
      return;
    }

    res.setHeader("Allow", "GET, POST, DELETE");
    res.status(405).json({ erro: "Método não permitido." });
  } catch (erro) {
    console.error(erro);
    res.status(500).json({ erro: "Não foi possível acessar a galeria." });
  }
};
