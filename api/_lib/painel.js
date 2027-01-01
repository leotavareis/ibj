// Painel da campanha de leitura, só para quem tem a permissão "campanha"
// (Diretoria e Super admin). Devolve apenas nome e números: nada de contato.
const membros = require("./membros");
const campanha = require("./campanha");

const ultimoDia = (extrato) => extrato.reduce((maior, x) => (x.dia > maior ? x.dia : maior), "");

function linha(m, s) {
  return {
    id: m.id, nome: m.nome, pontos: s.pontos, lidos: s.lidos, atrasados: s.atrasados,
    semanasCompletas: s.semanasCompletas, sequencia: s.sequencia, ultimaLeitura: ultimoDia(s.extrato),
  };
}

// Todos os cadastrados (e a conta principal, se tiver lido), por pontos.
async function resumo() {
  const pessoas = [];
  for (const m of [...(await membros.listar()), membros.contaDono()]) {
    const s = await campanha.situacao(m.id);
    if (m.dono && !s.lidos) continue;
    pessoas.push(linha(m, s));
  }
  pessoas.sort((a, b) => b.pontos - a.pontos || b.lidos - a.lidos || a.nome.localeCompare(b.nome, "pt-BR"));
  return { hoje: campanha.hoje(), total: campanha.ITENS.length, pessoas };
}

// O extrato de uma pessoa, ou null se não existir.
async function participante(id) {
  const m = id === "dono" ? membros.contaDono() : await membros.ler(id);
  if (!m) return null;
  const s = await campanha.situacao(m.id);
  return { ...linha(m, s), extrato: s.extrato };
}

module.exports = { resumo, participante };
