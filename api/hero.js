const crypto = require("crypto");
const { Readable } = require("stream");
const { put, get, del } = require("./_lib/blob");
const { lerCorpoJSON } = require("./_lib/auth");
const acesso = require("./_lib/acesso");
const auditoria = require("./_lib/auditoria");
const { lerJpeg } = require("./_lib/fotos");

// Hero (abertura do site): a imagem principal, atrás da logo, e os slides que vêm
// depois. Os dados ficam num JSON privado no Vercel Blob e as imagens em
// hero/<uuid>.jpg.
//
// GET    /api/hero              -> {principal, slides}; principal null = a foto original do site
// GET    /api/hero?arquivo=uuid -> a imagem (só se estiver em algum slide)
// POST   /api/hero {imagem, imagemCelular?, titulo?, texto?, botao?, link?} -> cria
// PUT    /api/hero {id, ...}    -> edita só o que vier; removerCelular: true tira a do celular
// PUT    /api/hero {id, mover: -1 | 1} -> muda a ordem
// DELETE /api/hero {id}
// PUT    /api/hero {principal: true, imagem?, imagemCelular?, removerCelular?} -> troca a principal
// DELETE /api/hero {principal: true} -> volta à foto original do site
const LISTA = "ibj-hero.json";
const LIMITE = 6;
// As duas imagens juntas, em base64, precisam caber nos ~4,5 MB que a Vercel aceita.
const TAMANHO_MAX = 1.5 * 1024 * 1024;

// Erros de leitura sobem de propósito: tratar falha como vazio faria a
// próxima gravação apagar tudo.
async function ler() {
  const r = await get(LISTA, { access: "private", useCache: false });
  return r ? JSON.parse(await new Response(r.stream).text()) : { principal: null, slides: [] };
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

const caminho = (arquivo) => `hero/${arquivo}.jpg`;
const url = (arquivo) => (arquivo ? `/api/hero?arquivo=${arquivo}` : null);
const publico = ({ imagem, imagemCelular, ...resto }) => ({ ...resto, imagem: url(imagem), imagemCelular: url(imagemCelular) });

async function guardarImagem(buffer) {
  const arquivo = crypto.randomUUID();
  await put(caminho(arquivo), buffer, { access: "private", contentType: "image/jpeg", addRandomSuffix: false });
  return arquivo;
}

// Aceita #seção, /página e endereços http(s). Qualquer outra coisa (javascript: etc.) é recusada.
function linkValido(link) {
  if (/^#[\w-]+$/.test(link) || /^\/(?![/\\])/.test(link)) return true;
  try {
    return /^https?:\/\//i.test(link) && !!new URL(link).hostname;
  } catch {
    return false;
  }
}

// Textos finais do slide, já validados. Lança { erro } se algo estiver errado.
function textos(corpo, atual = {}) {
  const pegar = (campo, max) =>
    String(corpo[campo] !== undefined && corpo[campo] !== null ? corpo[campo] : atual[campo] || "").trim().slice(0, max);
  const t = { titulo: pegar("titulo", 60), texto: pegar("texto", 140), botao: pegar("botao", 24), link: pegar("link", 500) };
  if (t.botao && !t.link) throw { erro: "Escolha para onde o botão leva." };
  if (t.link && !t.botao) throw { erro: "Escreva o texto do botão." };
  if (t.link && !linkValido(t.link)) throw { erro: "Link inválido. Use um endereço que comece com https://" };
  return t;
}

// undefined = não veio imagem; caso contrário, o JPEG conferido.
function imagemDoCorpo(valor, nome) {
  if (valor === undefined || valor === null) return undefined;
  const buffer = lerJpeg(valor, TAMANHO_MAX);
  if (!buffer) throw { erro: `A imagem para ${nome} é inválida ou grande demais.` };
  return buffer;
}

// Troca só as imagens que vieram no corpo. Devolve o item novo e os arquivos que saíram.
async function trocarImagens(atual, corpo) {
  const computador = imagemDoCorpo(corpo.imagem, "computador");
  const celular = imagemDoCorpo(corpo.imagemCelular, "celular");
  if (!computador && !atual.imagem) throw { erro: "Escolha a imagem para computador." };
  const novo = { ...atual };
  const sairam = [];
  if (computador) {
    sairam.push(atual.imagem);
    novo.imagem = await guardarImagem(computador);
  }
  if (celular || corpo.removerCelular === true) {
    sairam.push(atual.imagemCelular);
    novo.imagemCelular = celular ? await guardarImagem(celular) : null;
  }
  return { novo, sairam };
}

module.exports = async (req, res) => {
  try {
    if (req.method === "GET") {
      const arquivo = new URL(req.url, "http://x").searchParams.get("arquivo");
      const { principal, slides } = await ler();
      if (!arquivo) {
        res.setHeader("Cache-Control", "no-cache");
        return res.status(200).json({ principal: principal && publico(principal), slides: slides.map(publico) });
      }
      const existe = [principal, ...slides].some((s) => s && (s.imagem === arquivo || s.imagemCelular === arquivo));
      const imagem = existe && (await get(caminho(arquivo), { access: "private" }));
      if (!imagem) return res.status(404).json({ erro: "Imagem não encontrada." });
      res.setHeader("Content-Type", "image/jpeg");
      // trocar a imagem gera outro endereço, então pode ficar guardada no aparelho
      res.setHeader("Cache-Control", "public, max-age=604800, immutable");
      Readable.fromWeb(imagem.stream).pipe(res);
      return;
    }

    if (!["POST", "PUT", "DELETE"].includes(req.method)) {
      res.setHeader("Allow", "GET, POST, PUT, DELETE");
      return res.status(405).json({ erro: "Método não permitido." });
    }
    const q = await acesso.exigir(req, res, "site");
    if (!q) return;
    const corpo = await lerCorpoJSON(req);
    const dados = await ler();
    const estadoAntes = JSON.parse(JSON.stringify(dados));
    const lista = dados.slides;

    if (req.method === "POST") {
      if (lista.length >= LIMITE) return res.status(400).json({ erro: `Cabem no máximo ${LIMITE} imagens. Exclua uma antes.` });
      const { novo } = await trocarImagens({ id: crypto.randomUUID(), ...textos(corpo), imagem: null, imagemCelular: null }, corpo);
      lista.push(novo);
      await salvar(dados);
      await auditoria.registrar(req, q, "hero.criar", { alvo: { tipo: "slide", id: novo.id, nome: novo.titulo }, depois: novo });
      return res.status(200).json(publico(novo));
    }

    const ehPrincipal = corpo.principal === true;
    const i = ehPrincipal ? -1 : lista.findIndex((s) => s.id === corpo.id);
    if (!ehPrincipal && i === -1) return res.status(404).json({ erro: "Imagem não encontrada. Atualize a página." });
    const slide = lista[i];
    const apagar = [];

    if (ehPrincipal) {
      const atual = dados.principal || { imagem: null, imagemCelular: null };
      if (req.method === "DELETE") {
        dados.principal = null;
        apagar.push(atual.imagem, atual.imagemCelular);
      } else {
        const { novo, sairam } = await trocarImagens(atual, corpo);
        dados.principal = novo;
        apagar.push(...sairam);
      }
    } else if (req.method === "DELETE") {
      lista.splice(i, 1);
      apagar.push(slide.imagem, slide.imagemCelular);
    } else if (corpo.mover === -1 || corpo.mover === 1) {
      const j = i + corpo.mover;
      if (j >= 0 && j < lista.length) [lista[i], lista[j]] = [lista[j], lista[i]];
    } else {
      const { novo, sairam } = await trocarImagens({ ...slide, ...textos(corpo, slide) }, corpo);
      lista[i] = novo;
      apagar.push(...sairam);
    }

    await salvar(dados);
    {
      const acao = ehPrincipal
        ? req.method === "DELETE" ? "hero.principal-original" : "hero.principal"
        : req.method === "DELETE" ? "hero.excluir" : corpo.mover ? "hero.mover" : "hero.editar";
      const alvo = ehPrincipal ? { tipo: "imagem principal" } : { tipo: "slide", id: slide.id, nome: slide.titulo };
      const antesItem = ehPrincipal ? estadoAntes.principal : slide && estadoAntes.slides.find((s) => s.id === slide.id);
      const depoisItem = ehPrincipal ? dados.principal : lista.find((s) => s.id === corpo.id) || null;
      await auditoria.registrar(req, q, acao, corpo.mover ? { alvo, detalhe: { mover: corpo.mover } } : { alvo, ...auditoria.diferenca(antesItem, depoisItem) });
    }
    const caminhos = apagar.filter(Boolean).map(caminho);
    // a lista já foi salva: se a limpeza falhar, só sobra um arquivo sem uso
    if (caminhos.length) await del(caminhos).catch((erro) => console.error(erro));
    res.status(200).json({ ok: true });
  } catch (falha) {
    if (falha && falha.erro) return res.status(400).json({ erro: falha.erro });
    console.error(falha);
    res.status(500).json({ erro: "Não foi possível acessar as imagens da hero." });
  }
};
