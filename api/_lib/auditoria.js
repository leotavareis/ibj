// Auditoria: o registro de tudo que é alterado na gestão (agenda, fotos,
// vídeos, cadastros, perfis, senhas...). Só o Super admin consulta.
//
// Redis: "ibj:auditoria" é uma LISTA em que só se acrescenta no fim (RPUSH).
// Nenhuma rota edita ou apaga registros.
//
// Cada registro é encadeado ao anterior: leva o hash do anterior e o próprio
// hash, calculado sobre todo o conteúdo. Se alguém mudar ou apagar um registro
// direto no banco, verificar() aponta onde a corrente quebrou. A cópia diária
// fora da VM (etapa 5) protege contra quem refizer a corrente inteira.
const crypto = require("crypto");
const banco = require("./banco");

const LISTA = "ibj:auditoria";
const INICIO = "0".repeat(64);

// Campos que nunca entram na auditoria (senhas, imagens em base64...).
const OCULTOS = new Set(["senha", "senhaPadrao", "nova", "atual", "senhaAtual", "novaSenha"]);

// Cópia "limpa" de um valor: sem campos ocultos, textos longos cortados.
function limpar(valor, nivel = 0) {
  if (valor == null || nivel > 6) return valor ?? null;
  if (typeof valor === "string") return valor.length > 500 ? `${valor.slice(0, 500)}…` : valor;
  if (typeof valor !== "object") return valor;
  if (Array.isArray(valor)) return valor.slice(0, 50).map((v) => limpar(v, nivel + 1));
  const saida = {};
  for (const [k, v] of Object.entries(valor)) {
    if (OCULTOS.has(k)) continue;
    saida[k] = limpar(v, nivel + 1);
  }
  return saida;
}

// Só o que mudou entre dois objetos: { antes, depois }.
function diferenca(antes, depois) {
  const a = limpar(antes) || {};
  const d = limpar(depois) || {};
  const r = { antes: {}, depois: {} };
  for (const k of new Set([...Object.keys(a), ...Object.keys(d)])) {
    if (JSON.stringify(a[k]) === JSON.stringify(d[k])) continue;
    r.antes[k] = a[k] === undefined ? null : a[k];
    r.depois[k] = d[k] === undefined ? null : d[k];
  }
  return r;
}

const calcularHash = (reg) => {
  const { hash, ...resto } = reg;
  return crypto.createHash("sha256").update(JSON.stringify(resto)).digest("hex");
};

const ipDe = (req) => (req ? String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "").split(",")[0].trim() : "");

// O servidor é um processo só: esta fila garante que dois registros ao mesmo
// tempo não peguem o mesmo "anterior".
let fila = Promise.resolve();

// quem: { origem, id, email, nome, perfil } (de acesso.exigir)
// acao: texto curto, ex. "agenda.editar", "membro.perfil"
// alvo: { tipo, id, nome }   antes/depois: estados (já limpos aqui)   detalhe: extra
function registrar(req, quem, acao, { alvo = null, antes = null, depois = null, detalhe = null } = {}) {
  const base = {
    em: Date.now(),
    quem: quem ? { origem: quem.origem || "", id: quem.id || "", email: quem.email || "", nome: quem.nome || "", perfil: quem.perfil || "" } : null,
    acao,
    alvo: limpar(alvo),
    antes: limpar(antes),
    depois: limpar(depois),
    detalhe: limpar(detalhe),
    ip: ipDe(req),
  };
  const tarefa = fila.then(async () => {
    const ultimo = await banco.redis("LINDEX", LISTA, -1);
    const ant = ultimo ? JSON.parse(ultimo) : null;
    const reg = { seq: ant ? ant.seq + 1 : 1, ...base, anterior: ant ? ant.hash : INICIO };
    reg.hash = calcularHash(reg);
    await banco.redis("RPUSH", LISTA, JSON.stringify(reg));
    return reg;
  });
  // uma falha aqui não pode travar os próximos registros
  fila = tarefa.catch(() => {});
  return tarefa.catch((erro) => {
    console.error("Auditoria: não foi possível registrar", acao, erro);
    return null;
  });
}

async function todos() {
  return ((await banco.redis("LRANGE", LISTA, 0, -1)) || []).map((x) => JSON.parse(x));
}

// Confere a corrente inteira. { ok, total, quebras: [{ seq, motivo }] }
async function verificar() {
  const lista = await todos();
  const quebras = [];
  let anterior = INICIO;
  let seqEsperado = 1;
  for (const reg of lista) {
    if (reg.seq !== seqEsperado) quebras.push({ seq: reg.seq, motivo: `esperava o registro nº ${seqEsperado} (algum foi apagado)` });
    if (reg.anterior !== anterior) quebras.push({ seq: reg.seq, motivo: "não continua o registro anterior" });
    if (calcularHash(reg) !== reg.hash) quebras.push({ seq: reg.seq, motivo: "o conteúdo foi alterado" });
    anterior = reg.hash;
    seqEsperado = reg.seq + 1;
  }
  return { ok: quebras.length === 0, total: lista.length, quebras };
}

// Mais recentes primeiro. filtros: { de, ate (AAAA-MM-DD), quem (e-mail/nome), acao (prefixo) }
async function listar({ de, ate, quem, acao, pagina = 1, porPagina = 50 } = {}) {
  const min = de ? Date.parse(`${de}T00:00:00.000-03:00`) : -Infinity;
  const max = ate ? Date.parse(`${ate}T23:59:59.999-03:00`) : Infinity;
  const busca = String(quem || "").trim().toLowerCase();
  const filtrados = (await todos())
    .filter((r) => r.em >= min && r.em <= max)
    .filter((r) => !acao || r.acao.startsWith(acao))
    .filter((r) => !busca || `${r.quem?.email || ""} ${r.quem?.nome || ""}`.toLowerCase().includes(busca))
    .reverse();
  const inicio = (Math.max(1, pagina) - 1) * porPagina;
  return { total: filtrados.length, pagina, porPagina, registros: filtrados.slice(inicio, inicio + porPagina) };
}

// Tudo, um registro por linha (para a cópia diária e o "Baixar cópia").
async function exportar() {
  const brutos = (await banco.redis("LRANGE", LISTA, 0, -1)) || [];
  return brutos.length ? `${brutos.join("\n")}\n` : "";
}

// Grava a cópia do dia em <pasta>/auditoria-AAAA-MM-DD.jsonl, se ainda não existir.
async function copiaDiaria(pasta) {
  const fs = require("fs");
  const path = require("path");
  const arquivo = path.join(pasta, `auditoria-${banco.diaLocal()}.jsonl`);
  if (fs.existsSync(arquivo)) return null;
  fs.mkdirSync(pasta, { recursive: true });
  const conteudo = await exportar();
  fs.writeFileSync(`${arquivo}.tmp`, conteudo);
  fs.renameSync(`${arquivo}.tmp`, arquivo);
  return arquivo;
}

module.exports = { exportar, copiaDiaria, registrar, diferenca, limpar, verificar, listar, LISTA };
