// Campanha de Leitura Bíblica 2027: calendário, leituras marcadas e pontos.
//
// Calendário (horário de Natal/RN):
// - Semana 1: dia 1 na sexta 1/jan, dia 2 no sábado 2 e dias 3 a 6 de segunda 4 a
//   quinta 7; prazo no domingo 10/jan.
// - Da semana 2 em diante: segunda é o dia 1 e sábado o dia 6; cada dia abre na
//   sua data e o prazo da semana é o domingo (o 7º dia, livre para pôr em dia).
// - Ninguém lê nem marca um dia que ainda não abriu.
//
// Guardamos só QUANDO cada capítulo foi marcado ("app:leitura:<id>": chave ->
// "AAAA-MM-DD|ms", sempre pela hora do servidor). Os pontos são calculados a
// partir disso, então os valores podem mudar sem perder nada.
const banco = require("./banco");
const { semanas: PLANO } = require("./plano-leitura.json");

const INICIO = "2027-01-01";
const SEGUNDA_SEMANA_2 = "2027-01-11";
const ABRE_SEMANA_1 = [INICIO, "2027-01-02", "2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07"];
const PONTOS = { emDia: 10, atrasado: 5, semanaCompleta: 30 };
const CHAVE = (id) => `app:leitura:${id}`;
// O que foi desmarcado, com a marcação original: quem desmarca sem querer e marca
// de novo não perde a data (nem os pontos de leitura em dia).
const DESMARCADOS = (id) => `app:leitura:${id}:desmarcados`;

const somarDias = (data, n) => new Date(Date.parse(`${data}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
// No teste local, CAMPANHA_HOJE (AAAA-MM-DD) faz de conta que hoje é outro dia.
const hoje = () => (/^\d{4}-\d{2}-\d{2}$/.test(process.env.CAMPANHA_HOJE || "") ? process.env.CAMPANHA_HOJE : banco.diaLocal());

// Datas da semana s (1 a 52): quando cada dia abre e o prazo.
function datas(s) {
  if (s === 1) return { abre: ABRE_SEMANA_1, prazo: "2027-01-10" };
  const segunda = somarDias(SEGUNDA_SEMANA_2, 7 * (s - 2));
  return { abre: [0, 1, 2, 3, 4, 5].map((i) => somarDias(segunda, i)), prazo: somarDias(segunda, 6) };
}

// Cada capítulo de cada dia vira um item com chave própria ("12.3.ex.7"):
// Provérbios e Salmos 1–41 aparecem duas vezes no ano, cada vez com a sua chave.
const ITENS = [];
const POR_CHAVE = new Map();
const SEMANAS = PLANO.map((dias, i) => {
  const s = i + 1;
  const { abre, prazo } = datas(s);
  return {
    semana: s, prazo,
    dias: dias.map((leituras, j) => {
      const d = j + 1;
      const itens = [];
      for (const l of leituras) for (let c = l.de; c <= l.ate; c++) {
        const item = { chave: `${s}.${d}.${l.livro}.${c}`, semana: s, dia: d, livro: l.livro, capitulo: c, abre: abre[j], prazo };
        itens.push(item);
        ITENS.push(item);
        POR_CHAVE.set(item.chave, item);
      }
      return { dia: d, abre: abre[j], leituras, itens: itens.map((x) => x.chave) };
    }),
  };
});

// O plano para o app (público: é o mesmo do PDF).
const plano = () => ({ inicio: INICIO, fim: SEMANAS[51].prazo, pontos: PONTOS, semanas: SEMANAS });

async function marcados(id) {
  const r = await banco.redis("HGETALL", CHAVE(id));
  const lista = Array.isArray(r) ? r : [];
  const m = {};
  for (let i = 0; i < lista.length; i += 2) {
    const [dia, ms] = String(lista[i + 1]).split("|");
    m[lista[i]] = { dia, ms: Number(ms) };
  }
  return m;
}

// Situação e pontos de um participante, com o extrato (o que deu ponto e por quê).
function calcular(m, dataHoje = hoje()) {
  const extrato = [];
  let pontos = 0;
  let lidos = 0;
  let liberados = 0;
  let atrasados = 0; // capítulos com prazo vencido e ainda não lidos
  for (const it of ITENS) {
    if (it.abre <= dataHoje) liberados++;
    const x = m[it.chave];
    if (!x) {
      if (it.prazo < dataHoje) atrasados++;
      continue;
    }
    lidos++;
    const emDia = x.dia <= it.prazo;
    const p = emDia ? PONTOS.emDia : PONTOS.atrasado;
    pontos += p;
    extrato.push({ tipo: emDia ? "em-dia" : "atrasado", chave: it.chave, livro: it.livro, capitulo: it.capitulo, semana: it.semana, dia: x.dia, ms: x.ms, pontos: p });
  }
  let semanasCompletas = 0;
  let sequencia = 0; // semanas seguidas em dia, contando da última que já venceu (ou da atual, se já completa)
  let quebrou = false;
  for (let i = SEMANAS.length - 1; i >= 0; i--) {
    const s = SEMANAS[i];
    const chaves = s.dias.flatMap((d) => d.itens);
    const completa = chaves.every((k) => m[k] && m[k].dia <= s.prazo);
    if (completa) {
      semanasCompletas++;
      pontos += PONTOS.semanaCompleta;
      const ultimo = Math.max(...chaves.map((k) => m[k].ms));
      extrato.push({ tipo: "semana", semana: s.semana, dia: chaves.map((k) => m[k].dia).sort().pop(), ms: ultimo, pontos: PONTOS.semanaCompleta });
    }
    if (s.prazo >= dataHoje && !completa) continue; // semana em andamento ainda não conta
    if (s.dias[0].abre > dataHoje) continue;
    if (!quebrou && completa) sequencia++;
    else quebrou = true;
  }
  extrato.sort((a, b) => b.ms - a.ms);
  return {
    hoje: dataHoje, pontos, lidos, total: ITENS.length, liberados, atrasados, semanasCompletas, sequencia,
    emDia: atrasados === 0, extrato,
  };
}

async function situacao(id) {
  const m = await marcados(id);
  const lidos = Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v.dia]));
  return { ...calcular(m), marcados: lidos };
}

// O capítulo de uma chave, se o dia dele já abriu. Senão devolve { erro, status }.
function leituraAberta(chave) {
  const it = POR_CHAVE.get(chave);
  if (!it) return { erro: "Leitura não encontrada.", status: 404 };
  if (it.abre > hoje()) return { erro: "Esta leitura ainda não abriu.", status: 403 };
  return { livro: it.livro, capitulo: it.capitulo };
}

// Marca ou desmarca um capítulo. Devolve { erro } se não puder.
async function marcar(id, chave, lido) {
  const { erro } = leituraAberta(chave);
  if (erro) return { erro };
  const dataHoje = hoje();
  if (lido) {
    // HSETNX: marcar o que já está marcado (outro aparelho, toque repetido) não muda a data
    const original = await banco.redis("HGET", DESMARCADOS(id), chave);
    await banco.redis("HSETNX", CHAVE(id), chave, original || `${dataHoje}|${Date.now()}`);
  } else {
    const original = await banco.redis("HGET", CHAVE(id), chave);
    if (original) await banco.redis("HSET", DESMARCADOS(id), chave, original);
    await banco.redis("HDEL", CHAVE(id), chave);
  }
  return { ok: true };
}

// ao excluir a conta: leituras e versículos favoritos
const apagar = (id) => banco.redis("DEL", CHAVE(id), DESMARCADOS(id), `app:favoritos:${id}`);

module.exports = { INICIO, PONTOS, hoje, plano, situacao, leituraAberta, marcar, apagar, calcular, ITENS };
