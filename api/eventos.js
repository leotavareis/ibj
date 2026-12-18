const crypto = require("crypto");
const { put, get } = require("./_lib/blob");
const { lerCorpoJSON } = require("./_lib/auth");
const acesso = require("./_lib/acesso");
const auditoria = require("./_lib/auditoria");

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
//
// Culto semanal (série que se repete), como no Google Agenda:
// PUT    /api/eventos {id, escopo, data, ...campos}
//          escopo "este"      -> muda só a ocorrência de "data" (novaData move para outro dia)
//          escopo "seguintes" -> a série acaba antes de "data" e uma nova começa nela
//          escopo "todos"     -> muda a série inteira
// DELETE /api/eventos {id, escopo, data} -> mesmos escopos para excluir
// Cada série pode ter "inicio" e "fim" (AAAA-MM-DD); sem eles vale sempre.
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

const dataValida = (d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));
const diaDaSemana = (d) => new Date(`${d}T12:00:00Z`).getUTCDay();
const diaAnterior = (d) => new Date(Date.parse(`${d}T12:00:00Z`) - 86400e3).toISOString().slice(0, 10);

function montar(body, semanal, categorias) {
  const hora = texto(body.hora, 20);
  const titulo = texto(body.titulo, 120);
  const local = texto(body.local, 120);
  if (!hora) return { erro: "Informe o horário." };
  if (!titulo) return { erro: "Informe o título do evento." };
  if (semanal) {
    const dia = Number(body.dia);
    if (!Number.isInteger(dia) || dia < 0 || dia > 6) return { erro: "Escolha o dia da semana." };
    const evento = { dia, tipo: categoriaValida(body.tipo, categorias, true), hora, titulo, local };
    for (const campo of ["inicio", "fim"]) {
      if (body[campo] == null || body[campo] === "") continue;
      if (!dataValida(body[campo])) return { erro: "Data de início ou fim inválida." };
      evento[campo] = body[campo];
    }
    if (evento.inicio && evento.fim && evento.fim < evento.inicio) return { erro: "A repetição termina antes de começar." };
    return { evento };
  }
  const data = body.data;
  if (!dataValida(data)) return { erro: "Informe uma data válida." };
  return { evento: { data, tipo: categoriaValida(body.tipo, categorias, false), hora, titulo, local } };
}

const alvoEvento = (e) => ({ tipo: e.dia !== undefined ? "culto semanal" : "evento", id: e.id, nome: `${e.titulo}${e.data ? ` (${e.data})` : ""}` });

const ordenarEspeciais = (l) => l.sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora));
const minutos = (hora) => {
  const m = /(\d+)h(\d+)?/.exec(hora || "");
  return m ? Number(m[1]) * 60 + Number(m[2] || 0) : 0;
};
const ordenarSemanais = (l) => l.sort((a, b) => a.dia - b.dia || minutos(a.hora) - minutos(b.hora));

// Substitui a lista de categorias. Não deixa apagar uma que ainda está em uso.
async function salvarCategorias(pedido, req, res, q) {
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
  await auditoria.registrar(req, q, "agenda.categorias", { antes: atuais, depois: nova });
  return res.status(200).json(nova);
}

// Mudança de um dia só numa série (null desfaz). Limpa as que ficaram muito no passado.
function definirExcecao(culto, data, valor) {
  const excecoes = { ...(culto.excecoes || {}) };
  if (valor) excecoes[data] = valor;
  else delete excecoes[data];
  const limite = new Date(Date.now() - 60 * 86400e3).toISOString().slice(0, 10);
  for (const d of Object.keys(excecoes)) if (d < limite) delete excecoes[d];
  if (Object.keys(excecoes).length) culto.excecoes = excecoes;
  else delete culto.excecoes;
}

// A série para de acontecer a partir de "data".
function encerrar(culto, data) {
  culto.fim = diaAnterior(data);
  if (culto.excecoes) {
    for (const d of Object.keys(culto.excecoes)) if (d >= data) delete culto.excecoes[d];
    if (!Object.keys(culto.excecoes).length) delete culto.excecoes;
  }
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

    const q = await acesso.exigir(req, res, "agenda");
    if (!q) return;
    const body = await lerCorpoJSON(req);

    if (req.method === "PUT" && Array.isArray(body.categorias)) return salvarCategorias(body.categorias, req, res, q);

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
      await auditoria.registrar(req, q, "agenda.criar", { alvo: alvoEvento(novo), depois: novo });
      return res.status(200).json(novo);
    }

    const id = typeof body.id === "string" ? body.id : "";
    if (!id) return res.status(400).json({ erro: "Informe qual evento." });

    // descobre em qual das duas listas o evento está
    const especiais = await lerEspeciais();
    const semanal = !especiais.some((e) => e.id === id);
    const semanais = semanal ? await lerSemanais() : null;
    const lista = semanal ? semanais : especiais;
    const i = lista.findIndex((e) => e.id === id);
    if (i === -1) return res.status(404).json({ erro: "Evento não encontrado. Atualize a página." });

    const antes = JSON.parse(JSON.stringify(lista[i]));
    const qtdAntes = semanal ? semanais.length : 0;
    const especiaisAntes = especiais.length;
    let mudouEspeciais = !semanal;
    const escopo = semanal ? body.escopo : null;
    const data = body.data;
    if (escopo && escopo !== "todos" && !dataValida(data)) return res.status(400).json({ erro: "Informe a data do evento." });

    if (req.method === "DELETE") {
      if (escopo === "este") {
        definirExcecao(lista[i], data, { cancelado: true });
      } else if (escopo === "seguintes" && !(lista[i].inicio && data <= lista[i].inicio)) {
        encerrar(lista[i], data);
      } else {
        lista.splice(i, 1);
      }
    } else if (semanal && (body.excecao || body.removerExcecao)) {
      // formato antigo: { excecao: { data, cancelado | hora, titulo, local } } ou { removerExcecao: data }
      const culto = lista[i];
      if (body.removerExcecao) {
        definirExcecao(culto, body.removerExcecao, null);
      } else {
        const exc = body.excecao;
        if (!dataValida(exc && exc.data)) return res.status(400).json({ erro: "Informe uma data válida." });
        if (diaDaSemana(exc.data) !== culto.dia) return res.status(400).json({ erro: "Essa data não cai no dia da semana deste culto." });
        definirExcecao(culto, exc.data, exc.cancelado ? { cancelado: true } : {
          hora: texto(exc.hora, 20) || culto.hora,
          titulo: texto(exc.titulo, 120) || culto.titulo,
          local: texto(exc.local, 120),
        });
      }
    } else if (escopo === "este") {
      // só esta ocorrência
      const culto = lista[i];
      const { evento, erro } = montar({ ...culto, ...body, dia: culto.dia, fim: culto.fim }, true, categorias);
      if (erro) return res.status(400).json({ erro });
      const novaData = dataValida(body.novaData) ? body.novaData : data;
      if (novaData !== data) {
        // mudou de dia: some daqui e vira um evento de uma data só
        definirExcecao(culto, data, { cancelado: true });
        especiais.push({ id: crypto.randomUUID(), data: novaData, tipo: evento.tipo, hora: evento.hora, titulo: evento.titulo, local: evento.local });
        mudouEspeciais = true;
      } else {
        definirExcecao(culto, data, { hora: evento.hora, titulo: evento.titulo, local: evento.local, tipo: evento.tipo });
      }
    } else if (escopo === "seguintes" && !(lista[i].inicio && data <= lista[i].inicio)) {
      // a série antiga termina na véspera; uma nova começa nesta data
      const antigo = lista[i];
      const inicio = dataValida(body.novaData) && body.novaData < data ? body.novaData : data;
      const fim = "fim" in body ? body.fim : antigo.fim; // "Repete até" pode mudar junto
      const { evento, erro } = montar({ ...antigo, ...body, inicio, fim }, true, categorias);
      if (erro) return res.status(400).json({ erro });
      const nova = { id: crypto.randomUUID(), ...evento };
      // mudanças de um dia só que já existiam dali em diante passam para a nova série
      if (antigo.excecoes && antigo.dia === evento.dia) {
        const passam = Object.entries(antigo.excecoes).filter(([d]) => d >= data);
        if (passam.length) nova.excecoes = Object.fromEntries(passam);
      }
      encerrar(antigo, data);
      lista.push(nova);
    } else {
      // a série inteira (ou um evento de data única)
      const antes = lista[i];
      const { evento, erro } = montar({ ...antes, ...body }, semanal, categorias);
      if (erro) return res.status(400).json({ erro });
      lista[i] = { id, ...evento };
      // as mudanças de um dia só continuam valendo se o dia da semana não mudou
      if (semanal && antes.excecoes && antes.dia === evento.dia) lista[i].excecoes = antes.excecoes;
    }
    // o que ficou depois, e os eventos que nasceram da mudança (nova série, dia movido)
    const depois = lista.find((e) => e.id === id) || null;
    const novos = [
      ...(semanal ? lista.slice(qtdAntes) : []),
      ...(mudouEspeciais && semanal ? especiais.slice(especiaisAntes) : []),
    ];
    if (semanal) await salvarArquivo(ARQ_SEMANAIS, ordenarSemanais(lista));
    if (mudouEspeciais) await salvarArquivo(ARQ_ESPECIAIS, ordenarEspeciais(especiais));
    const tipoAcao = req.method === "DELETE" ? (depois ? "agenda.cancelar" : "agenda.excluir") : "agenda.editar";
    await auditoria.registrar(req, q, tipoAcao, {
      alvo: alvoEvento(antes), antes, depois,
      detalhe: { escopo: escopo || null, data: data || null, novos: novos.length ? novos : undefined },
    });
    res.status(200).json({ ok: true });
  } catch (erro) {
    console.error(erro);
    res.status(500).json({ erro: "Não foi possível acessar a agenda." });
  }
};
