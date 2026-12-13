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
const TIPOS_SEMANAIS = ["manha", "noite", "estudo"];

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

const texto = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");

// Monta o evento a partir do corpo do pedido. Devolve { evento } ou { erro }.
function montar(body, semanal) {
  const hora = texto(body.hora, 20);
  const titulo = texto(body.titulo, 120);
  const local = texto(body.local, 120);
  if (!hora) return { erro: "Informe o horário." };
  if (!titulo) return { erro: "Informe o título do evento." };
  if (semanal) {
    const dia = Number(body.dia);
    if (!Number.isInteger(dia) || dia < 0 || dia > 6) return { erro: "Escolha o dia da semana." };
    const tipo = TIPOS_SEMANAIS.includes(body.tipo) ? body.tipo : "noite";
    return { evento: { dia, tipo, hora, titulo, local } };
  }
  const data = body.data;
  if (typeof data !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(data) || Number.isNaN(Date.parse(data))) {
    return { erro: "Informe uma data válida." };
  }
  return { evento: { data, hora, titulo, local } };
}

const ordenarEspeciais = (l) => l.sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora));
const minutos = (hora) => {
  const m = /(\d+)h(\d+)?/.exec(hora || "");
  return m ? Number(m[1]) * 60 + Number(m[2] || 0) : 0;
};
const ordenarSemanais = (l) => l.sort((a, b) => a.dia - b.dia || minutos(a.hora) - minutos(b.hora));

module.exports = async (req, res) => {
  try {
    if (req.method === "GET") {
      const semanais = new URL(req.url, "http://x").searchParams.has("semanais");
      res.setHeader("Cache-Control", "no-store");
      res.status(200).json(semanais ? await lerSemanais() : await lerEspeciais());
      return;
    }

    if (!["POST", "PUT", "DELETE"].includes(req.method)) {
      res.setHeader("Allow", "GET, POST, PUT, DELETE");
      res.status(405).json({ erro: "Método não permitido." });
      return;
    }

    if (!(await exigirSessao(req, res, { papeis: ["admin", "editor", "agenda"] }))) return;
    const body = await lerCorpoJSON(req);

    if (req.method === "POST") {
      const semanal = body.dia !== undefined && body.dia !== null && body.dia !== "";
      const { evento, erro } = montar(body, semanal);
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
      const { evento, erro } = montar({ ...lista[i], ...body }, semanal);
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
