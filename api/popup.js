const crypto = require("crypto");
const { Readable } = require("stream");
const { put, get, del } = require("./_lib/blob");
const { lerCorpoJSON } = require("./_lib/auth");
const acesso = require("./_lib/acesso");
const auditoria = require("./_lib/auditoria");
const { lerJpeg } = require("./_lib/fotos");

// Pop-up do site: um aviso que abre sobre a página, com um X para fechar.
// Só existe um por vez. Os dados ficam num JSON privado e a imagem (opcional)
// em popup/<uuid>.jpg.
//
// GET    /api/popup                -> o pop-up ativo, ou {popup: null}
// GET    /api/popup?gestao=1       -> o pop-up salvo (ativo ou não), só para quem gerencia o site
// GET    /api/popup?arquivo=uuid   -> a imagem (só a do pop-up atual)
// POST   /api/popup {imagem?, titulo?, texto?, botao?, link?, ativo?}
//                                  -> cria ou edita (só muda o que vier); removerImagem: true tira a imagem
// DELETE /api/popup                -> exclui
const LISTA = "ibj-popup.json";
// A Vercel aceitava ~4,5 MB por pedido; a imagem em base64 precisa caber nisso.
const TAMANHO_MAX = 1.5 * 1024 * 1024;

// Erros de leitura sobem de propósito: tratar falha como vazio faria a
// próxima gravação apagar o que já estava salvo.
async function ler() {
  const r = await get(LISTA, { access: "private", useCache: false });
  return r ? JSON.parse(await new Response(r.stream).text()) : null;
}

async function salvar(dados) {
  await put(LISTA, JSON.stringify(dados), {
    access: "private",
    contentType: "application/json",
    addRandomSuffix: false,
    allowOverwrite: true,
    cacheControlMaxAge: 60,
  });
}

const caminho = (arquivo) => `popup/${arquivo}.jpg`;
const publico = ({ imagem, ...resto }) => ({ ...resto, imagem: imagem ? `/api/popup?arquivo=${imagem}` : null });

// Aceita #seção, /página e endereços http(s). Qualquer outra coisa (javascript: etc.) é recusada.
function linkValido(link) {
  if (/^#[\w-]+$/.test(link) || /^\/(?![/\\])/.test(link)) return true;
  try {
    return /^https?:\/\//i.test(link) && !!new URL(link).hostname;
  } catch {
    return false;
  }
}

function textos(corpo, atual = {}) {
  const pegar = (campo, max) =>
    String(corpo[campo] !== undefined && corpo[campo] !== null ? corpo[campo] : atual[campo] || "").trim().slice(0, max);
  const t = { titulo: pegar("titulo", 80), texto: pegar("texto", 400), botao: pegar("botao", 24), link: pegar("link", 500) };
  if (t.botao && !t.link) throw { erro: "Escolha para onde o botão leva." };
  if (t.link && !t.botao) throw { erro: "Escreva o texto do botão." };
  if (t.link && !linkValido(t.link)) throw { erro: "Link inválido. Use um endereço que comece com https://" };
  return t;
}

module.exports = async (req, res) => {
  try {
    const params = new URL(req.url, "http://x").searchParams;

    if (req.method === "GET") {
      const arquivo = params.get("arquivo");
      const atual = await ler();
      if (arquivo) {
        const imagem = atual && atual.imagem === arquivo && (await get(caminho(arquivo), { access: "private" }));
        if (!imagem) return res.status(404).json({ erro: "Imagem não encontrada." });
        res.setHeader("Content-Type", "image/jpeg");
        // trocar a imagem gera outro endereço, então pode ficar guardada no aparelho
        res.setHeader("Cache-Control", "public, max-age=604800, immutable");
        Readable.fromWeb(imagem.stream).pipe(res);
        return;
      }
      res.setHeader("Cache-Control", "no-cache");
      if (params.get("gestao") === "1") {
        if (!(await acesso.exigir(req, res, "site"))) return;
        return res.status(200).json({ popup: atual && publico(atual) });
      }
      return res.status(200).json({ popup: atual && atual.ativo ? publico(atual) : null });
    }

    if (!["POST", "DELETE"].includes(req.method)) {
      res.setHeader("Allow", "GET, POST, DELETE");
      return res.status(405).json({ erro: "Método não permitido." });
    }
    const q = await acesso.exigir(req, res, "site");
    if (!q) return;
    const atual = await ler();

    if (req.method === "DELETE") {
      if (!atual) return res.status(404).json({ erro: "Não há pop-up para excluir." });
      await put(LISTA, "null", { access: "private", contentType: "application/json", addRandomSuffix: false, allowOverwrite: true, cacheControlMaxAge: 60 });
      await auditoria.registrar(req, q, "popup.excluir", { alvo: { tipo: "pop-up", nome: atual.titulo }, antes: atual });
      // a lista já foi salva: se a limpeza falhar, só sobra um arquivo sem uso
      if (atual.imagem) await del([caminho(atual.imagem)]).catch((erro) => console.error(erro));
      return res.status(200).json({ ok: true });
    }

    const corpo = await lerCorpoJSON(req);
    const base = atual || { id: crypto.randomUUID(), imagem: null, titulo: "", texto: "", botao: "", link: "", ativo: true };
    const novo = { ...base, ...textos(corpo, base) };
    if (typeof corpo.ativo === "boolean") novo.ativo = corpo.ativo;

    let saiu = null;
    if (corpo.imagem !== undefined && corpo.imagem !== null) {
      const buffer = lerJpeg(corpo.imagem, TAMANHO_MAX);
      if (!buffer) throw { erro: "A imagem é inválida ou grande demais." };
      const arquivo = crypto.randomUUID();
      await put(caminho(arquivo), buffer, { access: "private", contentType: "image/jpeg", addRandomSuffix: false });
      saiu = base.imagem;
      novo.imagem = arquivo;
    } else if (corpo.removerImagem === true && base.imagem) {
      saiu = base.imagem;
      novo.imagem = null;
    }
    if (!novo.imagem && !novo.titulo && !novo.texto) throw { erro: "Coloque uma imagem ou um texto no pop-up." };

    // quem já fechou o pop-up volta a vê-lo quando ele é alterado
    novo.atualizadoEm = Date.now();
    await salvar(novo);
    await auditoria.registrar(req, q, atual ? "popup.editar" : "popup.criar", { alvo: { tipo: "pop-up", nome: novo.titulo }, ...auditoria.diferenca(atual, novo) });
    if (saiu) await del([caminho(saiu)]).catch((erro) => console.error(erro));
    res.status(200).json(publico(novo));
  } catch (falha) {
    if (falha && falha.erro) return res.status(400).json({ erro: falha.erro });
    console.error(falha);
    res.status(500).json({ erro: "Não foi possível acessar o pop-up." });
  }
};
