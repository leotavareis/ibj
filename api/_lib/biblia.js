// Texto bíblico mostrado no app, um capítulo por vez, só para membros logados.
// Os arquivos saem de scripts/converter-biblia-usfm.js (biblia/<versao>/<LIVRO>.json).
// Versão atual: Biblica® Open Nova Bíblia Viva (CC BY-SA 4.0, veja biblia/onbv/LICENCA.md).
// Para trocar de versão (ex.: NVI, se a editora autorizar), gere a pasta nova e mude VERSAO.
const fs = require("fs");
const path = require("path");

const VERSAO = {
  id: "onbv",
  nome: "Biblica® Open Nova Bíblia Viva™",
  sigla: "ONBV",
  copyright: "Copyright © 2007, 2010 by Biblica, Inc. “Biblica” é uma marca registrada na Oficina de Patentes e Marcas dos Estados Unidos por Biblica, Inc. Usado com permissão.",
  licenca: "CC BY-SA 4.0",
  licencaUrl: "https://creativecommons.org/licenses/by-sa/4.0/deed.pt_BR",
  fonte: "O original está disponível de graça em www.biblica.com e open.bible.",
};
const PASTA = path.join(__dirname, "biblia", VERSAO.id);
// livro no plano de leitura (e em app/leitura/livros.json) -> código dos arquivos
const CODIGOS = {
  gn: "GEN", ex: "EXO", lv: "LEV", nm: "NUM", dt: "DEU", js: "JOS", jz: "JDG", rt: "RUT", "1sm": "1SA",
  "2sm": "2SA", "1rs": "1KI", "2rs": "2KI", "1cr": "1CH", "2cr": "2CH", ed: "EZR", ne: "NEH", et: "EST",
  job: "JOB", sl: "PSA", pv: "PRO", ec: "ECC", ct: "SNG", is: "ISA", jr: "JER", lm: "LAM", ez: "EZK",
  dn: "DAN", os: "HOS", jl: "JOL", am: "AMO", ob: "OBA", jn: "JON", mq: "MIC", na: "NAM", hc: "HAB",
  sf: "ZEP", ag: "HAG", zc: "ZEC", ml: "MAL", mt: "MAT", mc: "MRK", lc: "LUK", jo: "JHN", at: "ACT",
  rm: "ROM", "1co": "1CO", "2co": "2CO", gl: "GAL", ef: "EPH", fp: "PHP", cl: "COL", "1ts": "1TH",
  "2ts": "2TH", "1tm": "1TI", "2tm": "2TI", tt: "TIT", fm: "PHM", hb: "HEB", tg: "JAS", "1pe": "1PE",
  "2pe": "2PE", "1jo": "1JN", "2jo": "2JN", "3jo": "3JN", jd: "JUD", ap: "REV",
};
const livros = new Map(); // cache: código do livro -> conteúdo

function livro(codigo) {
  if (!/^[1-3A-Z][A-Z]{2}$/.test(codigo || "")) return null;
  if (!livros.has(codigo)) {
    const arq = path.join(PASTA, `${codigo}.json`);
    livros.set(codigo, fs.existsSync(arq) ? JSON.parse(fs.readFileSync(arq, "utf8")) : null);
  }
  return livros.get(codigo);
}

function capitulo(codigo, n) {
  const l = livro(codigo);
  const c = l && /^\d{1,3}$/.test(n || "") && l.capitulos[Number(n)];
  if (!c) return null;
  return { livro: codigo, capitulo: Number(n), html: c.html, notas: c.notas, versao: VERSAO };
}

// Texto puro de cada versículo do capítulo: { "1": { rotulo: "1", texto } }.
// Títulos e notas de rodapé ficam de fora.
const ENTIDADES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"' };
function versiculos(codigo, n) {
  const c = capitulo(codigo, n);
  if (!c) return null;
  const partes = c.html
    .replace(/<sup class="nota">.*?<\/sup>/g, "")
    .replace(/<h3>.*?<\/h3>|<p class="(?:d|sp|qa)">.*?<\/p>/g, "")
    .replace(/<\/p>/g, " ")
    .split(/<sup class="v" id="v(\d+)[a-z]?">([^<]*)<\/sup>/);
  const saida = {};
  for (let i = 1; i < partes.length; i += 3) {
    const texto = partes[i + 2].replace(/<[^>]+>/g, "").replace(/&(amp|lt|gt|quot);/g, (e) => ENTIDADES[e]).replace(/\s+/g, " ").trim();
    saida[partes[i]] = { rotulo: partes[i + 1], texto };
  }
  return saida;
}

module.exports = { VERSAO, CODIGOS, capitulo, versiculos };
