const crypto = require("crypto");
const { put, get } = require("@vercel/blob");
const { exigirSessao, lerCorpoJSON } = require("./_lib/auth");

// Agenda da igreja, em dois arquivos JSON no Vercel Blob:
// - eventos especiais (uma data só);
// - cultos semanais (repetem toda semana num dia fixo).
// Qualquer visitante pode LER (GET); só quem está logado pode escrever.
//
// GET    /api/eventos              -> eventos especiais (lista, formato antigo)
// GET    /api/eventos?semanais=1   -> cultos semanais
// POST   /api/eventos {...}        -> cria (com "dia" = culto semanal; com "data" = especial)
// PUT    /api/eventos {id, ...}    -> edita
// PUT    /api/eventos {id, excecao: {data, cancelado | hora, titulo, local}}
//                                  -> muda um culto semanal só naquela data
// PUT    /api/eventos {id, removerExcecao: data} -> desfaz essa mudança
// DELETE /api/eventos {id}         -> exclui
// GET    /api/eventos?categorias=1 -> categorias (nome e cor no calendário)
// PUT    /api/eventos {categorias: [{id?, nome, cor}]} -> substitui a lista
//
// O store foi criado como "private" (padrão atual da Vercel), então toda
// leitura/escrita usa access:"private".
const ARQ_ESPECIAIS = "ibj-eventos-especiais.json";
const ARQ_SEMANAIS = "ibj-cultos-semanais.json";

// Enquanto ninguém editar os cultos semanais pelo painel, valem estes
// (os mesmos que ficavam fixos no código do site).
const SEMANAIS_PADRAO = [
  { id: "padrao-ebd", dia: 0, tipo: "manha", hora: "9h", titulo: "EBD - Escola Bíblica Dominical", local: "" },
  { id: "padrao-louvor", dia: 0, tipo: "noite", hora: "18h", titulo: "Culto de Louvor e Adoração", local: "" },
  { id: "padrao-oracao", dia: 3, tipo: "estudo", hora: "19h30", titulo: "Culto de Oração", local: "" },
];
const ARQ_CATEGORIAS = "ibj-categorias-agenda.json";

// Categorias de fábrica. "especial" é a usada por padrão nos eventos especiais.
const CATEGORIAS_PADRAO = [
  { id: "manha", nome: "EBD", cor: "#f5a623" },
  { id: "noite", nome: "Louvor e Adoração", cor: "#4b4ba8" },
  { id: "estudo", nome: "Oração", cor: "#38a73a" },
  { id: "especial", nome: "Evento especial", cor: "#d6336c" },
];

// useCache:false lê direto do armazenamento. Erros de leitura sobem de
// propósito: tratar falha como "lista vazia" faria a próxima gravação apagar tudo.
async function lerArquivo(caminho, padrao) {
  const resultado = await get(caminho, { access: "private", useCache: false });
  if (!resultado) return padrao;
  const lista = JSON.parse(await new Response(resultado.stream).text());
  if (!Array.isArray(lista)) throw new Error("Arquivo da agenda inválido.");
  return lista;
}

async function salvarArquivo(caminho, lista) {
  await put(caminho, JSON.stringify(lista, null, 2), {
    access: "private",
    contentType: "application/json",
    addRandomSuffix: false,
    allowOverwrite: true,
    cacheControlMaxAge: 0,
  });
}

const lerEspeciais = () => lerArquivo(ARQ_ESPECIAIS, []);
const lerSemanais = () => lerArquivo(ARQ_SEMANAIS, SEMANAIS_PADRAO.map((e) => ({ ...e })));
const lerCategorias = () => lerArquivo(ARQ_CATEGORIAS, CATEGORIAS_PADRAO.map((c) => ({ ...c })));

const texto = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");

// Monta o evento a partir do corpo do pedido. Devolve { evento } ou { erro }.
// Categoria pedida, se existir; senão a padrão de cada lista.
function categoriaValida(tipo, categorias, semanal) {
  const ids = categorias.map((c) => c.id);
  if (typeof tipo === "string" && ids.includes(tipo)) return tipo;
  const padrao = semanal ? "noite" : "especial";
  return ids.includes(padrao) ? padrao : ids[0] || padrao;
}

function montar(body, semanal, categorias) {
  const hora = texto(body.hora, 20);
  const titulo = texto(body.titulo, 120);
  const local = texto(body.local, 120);
  if (!hora) return { erro: "Informe o horário." };
  if (!titulo) return { erro: "Informe o título do evento." };
  if (semanal) {
    const dia = Number(body.dia);
    if (!Number.isInteger(dia) || dia < 0 || dia > 6) return { erro: "Escolha o dia da semana." };
    return { evento: { dia, tipo: categoriaValida(body.tipo, categorias, true), hora, titulo, local } };
  }
  const data = body.data;
  if (typeof data !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(data) || Number.isNaN(Date.parse(data))) {
    return { erro: "Informe uma data válida." };
  }
  return { evento: { data, tipo: categoriaValida(body.tipo, categorias, false), hora, titulo, local } };
}

const ordenarEspeciais = (l) => l.sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora));
const minutos = (hora) => {
  const m = /(\d+)h(\d+)?/.exec(hora || "");
  return m ? Number(m[1]) * 60 + Number(m[2] || 0) : 0;
};
const ordenarSemanais = (l) => l.sort((a, b) => a.dia - b.dia || minutos(a.hora) - minutos(b.hora));

// Substitui a lista de categorias. Não deixa apagar uma que ainda está em uso.
async function salvarCategorias(pedido, res) {
  if (!pedido.length) return res.status(400).json({ erro: "Deixe pelo menos uma categoria." });
  if (pedido.length > 30) return res.status(400).json({ erro: "Máximo de 30 categorias." });
  const nova = [];
  for (const c of pedido) {
    const nome = texto(c && c.nome, 40);
    const cor = typeof (c && c.cor) === "string" ? c.cor.trim().toLowerCase() : "";
    if (!nome) return res.status(400).json({ erro: "Toda categoria precisa de um nome." });
    if (!/^#[0-9a-f]{6}$/.test(cor)) return res.status(400).json({ erro: `Cor inválida em "${nome}".` });
    if (nova.some((x) => x.nome.toLowerCase() === nome.toLowerCase())) {
      return res.status(400).json({ erro: `A categoria "${nome}" aparece duas vezes.` });
    }
    const id = typeof c.id === "string" && /^[\w-]{1,40}$/.test(c.id) ? c.id : crypto.randomUUID();
    nova.push({ id, nome, cor });
  }
  const [atuais, semanais, especiais] = await Promise.all([lerCategorias(), lerSemanais(), lerEspeciais()]);
  const ids = new Set(nova.map((c) => c.id));
  for (const antiga of atuais) {
    if (ids.has(antiga.id)) continue;
    const usos = semanais.filter((e) => e.tipo === antiga.id).length + especiais.filter((e) => (e.tipo || "especial") === antiga.id).length;
    if (usos) {
      return res.status(409).json({
        erro: `"${antiga.nome}" está em ${usos} evento(s). Mude a categoria deles antes de apagar.`,
      });
    }
  }
  await salvarArquivo(ARQ_CATEGORIAS, nova);
  return res.status(200).json(nova);
}

module.exports = async (req, res) => {
  try {
    if (req.method === "GET") {
      const params = new URL(req.url, "http://x").searchParams;
      res.setHeader("Cache-Control", "no-store");
      if (params.has("categorias")) return res.status(200).json(await lerCategorias());
      res.status(200).json(params.has("semanais") ? await lerSemanais() : await lerEspeciais());
      return;
    }

    if (!["POST", "PUT", "DELETE"].includes(req.method)) {
      res.setHeader("Allow", "GET, POST, PUT, DELETE");
      res.status(405).json({ erro: "Método não permitido." });
      return;
    }

    if (!(await exigirSessao(req, res, { papeis: ["admin", "editor", "agenda"] }))) return;
    const body = await lerCorpoJSON(req);

    if (req.method === "PUT" && Array.isArray(body.categorias)) return salvarCategorias(body.categorias, res);

    const categorias = await lerCategorias();
    if (req.method === "POST") {
      const semanal = body.dia !== undefined && body.dia !== null && body.dia !== "";
      const { evento, erro } = montar(body, semanal, categorias);
      if (erro) return res.status(400).json({ erro });
      const novo = { id: crypto.randomUUID(), ...evento };
      if (semanal) {
        const lista = await lerSemanais();
        lista.push(novo);
        await salvarArquivo(ARQ_SEMANAIS, ordenarSemanais(lista));
      } else {
        const lista = await lerEspeciais();
        lista.push(novo);
        await salvarArquivo(ARQ_ESPECIAIS, ordenarEspeciais(lista));
      }
      return res.status(200).json(novo);
    }

    const id = typeof body.id === "string" ? body.id : "";
    if (!id) return res.status(400).json({ erro: "Informe qual evento." });

    // descobre em qual das duas listas o evento está
    const especiais = await lerEspeciais();
    const semanal = !especiais.some((e) => e.id === id);
    const lista = semanal ? await lerSemanais() : especiais;
    const i = lista.findIndex((e) => e.id === id);
    if (i === -1) return res.status(404).json({ erro: "Evento não encontrado. Atualize a página." });

    if (req.method === "DELETE") {
      lista.splice(i, 1);
    } else if (semanal && (body.excecao || body.removerExcecao)) {
      // Mudança num dia só: { excecao: { data, cancelado } } ou { excecao: { data, hora, titulo, local } }
      const culto = lista[i];
      const excecoes = { ...(culto.excecoes || {}) };
      if (body.removerExcecao) {
        delete excecoes[body.removerExcecao];
      } else {
        const exc = body.excecao;
        const data = exc && exc.data;
        if (typeof data !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(data) || Number.isNaN(Date.parse(data))) {
          return res.status(400).json({ erro: "Informe uma data válida." });
        }
        if (new Date(`${data}T12:00:00Z`).getUTCDay() !== culto.dia) {
          return res.status(400).json({ erro: "Essa data não cai no dia da semana deste culto." });
        }
        if (exc.cancelado) {
          excecoes[data] = { cancelado: true };
        } else {
          const hora = texto(exc.hora, 20) || culto.hora;
          const titulo = texto(exc.titulo, 120) || culto.titulo;
          excecoes[data] = { hora, titulo, local: texto(exc.local, 120) };
        }
      }
      // exceções de datas que já passaram há mais de 60 dias são descartadas
      const limite = new Date(Date.now() - 60 * 86400e3).toISOString().slice(0, 10);
      for (const d of Object.keys(excecoes)) if (d < limite) delete excecoes[d];
      culto.excecoes = excecoes;
    } else {
      const { evento, erro } = montar({ ...lista[i], ...body }, semanal, categorias);
      if (erro) return res.status(400).json({ erro });
      const antes = lista[i];
      lista[i] = { id, ...evento };
      // as mudanças de um dia só continuam valendo se o dia da semana não mudou
      if (semanal && antes.excecoes && antes.dia === evento.dia) lista[i].excecoes = antes.excecoes;
    }
    if (semanal) await salvarArquivo(ARQ_SEMANAIS, ordenarSemanais(lista));
    else await salvarArquivo(ARQ_ESPECIAIS, ordenarEspeciais(lista));
    res.status(200).json({ ok: true });
  } catch (erro) {
    console.error(erro);
    res.status(500).json({ erro: "Não foi possível acessar a agenda." });
  }
};
