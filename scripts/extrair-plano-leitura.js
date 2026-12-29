// Gera app/leitura/plano.json e livros.json a partir do PDF do plano de leitura:
//   pdftotext -enc UTF-8 Plano.pdf plano.txt && node scripts/extrair-plano-leitura.js plano.txt
// O plano vai para api/_lib/plano-leitura.json (o servidor calcula prazos e pontos com ele)
// e as introduções dos livros para app/leitura/livros.json (só o app usa).
// Lê o texto do PDF do plano (pdftotext -enc UTF-8) e gera plano.json e livros.json.
const fs = require("fs");
const path = require("path");
const [, , origem] = process.argv;
const RAIZ = path.resolve(__dirname, "..");
const txt = fs.readFileSync(origem, "utf8").replace(/\u2011/g, "-").replace(/\f/g, "\n"); // hífen não separável

// sigla do PDF -> [id, nome, capítulos, testamento, código USFM]
const LIVROS = [
  ["Gn", "gn", "Gênesis", 50, "AT", "GEN"], ["Êx", "ex", "Êxodo", 40, "AT", "EXO"], ["Lv", "lv", "Levítico", 27, "AT", "LEV"],
  ["Nm", "nm", "Números", 36, "AT", "NUM"], ["Dt", "dt", "Deuteronômio", 34, "AT", "DEU"], ["Js", "js", "Josué", 24, "AT", "JOS"],
  ["Jz", "jz", "Juízes", 21, "AT", "JDG"], ["Rt", "rt", "Rute", 4, "AT", "RUT"], ["1Sm", "1sm", "1 Samuel", 31, "AT", "1SA"],
  ["2Sm", "2sm", "2 Samuel", 24, "AT", "2SA"], ["1Rs", "1rs", "1 Reis", 22, "AT", "1KI"], ["2Rs", "2rs", "2 Reis", 25, "AT", "2KI"],
  ["1Cr", "1cr", "1 Crônicas", 29, "AT", "1CH"], ["2Cr", "2cr", "2 Crônicas", 36, "AT", "2CH"], ["Ed", "ed", "Esdras", 10, "AT", "EZR"],
  ["Ne", "ne", "Neemias", 13, "AT", "NEH"], ["Et", "et", "Ester", 10, "AT", "EST"], ["Jó", "job", "Jó", 42, "AT", "JOB"],
  ["Sl", "sl", "Salmos", 150, "AT", "PSA"], ["Pv", "pv", "Provérbios", 31, "AT", "PRO"], ["Ec", "ec", "Eclesiastes", 12, "AT", "ECC"],
  ["Ct", "ct", "Cânticos", 8, "AT", "SNG"], ["Is", "is", "Isaías", 66, "AT", "ISA"], ["Jr", "jr", "Jeremias", 52, "AT", "JER"],
  ["Lm", "lm", "Lamentações", 5, "AT", "LAM"], ["Ez", "ez", "Ezequiel", 48, "AT", "EZK"], ["Dn", "dn", "Daniel", 12, "AT", "DAN"],
  ["Os", "os", "Oseias", 14, "AT", "HOS"], ["Jl", "jl", "Joel", 3, "AT", "JOL"], ["Am", "am", "Amós", 9, "AT", "AMO"],
  ["Ob", "ob", "Obadias", 1, "AT", "OBA"], ["Jn", "jn", "Jonas", 4, "AT", "JON"], ["Mq", "mq", "Miqueias", 7, "AT", "MIC"],
  ["Na", "na", "Naum", 3, "AT", "NAM"], ["Hc", "hc", "Habacuque", 3, "AT", "HAB"], ["Sf", "sf", "Sofonias", 3, "AT", "ZEP"],
  ["Ag", "ag", "Ageu", 2, "AT", "HAG"], ["Zc", "zc", "Zacarias", 14, "AT", "ZEC"], ["Ml", "ml", "Malaquias", 4, "AT", "MAL"],
  ["Mt", "mt", "Mateus", 28, "NT", "MAT"], ["Mc", "mc", "Marcos", 16, "NT", "MRK"], ["Lc", "lc", "Lucas", 24, "NT", "LUK"],
  ["Jo", "jo", "João", 21, "NT", "JHN"], ["At", "at", "Atos", 28, "NT", "ACT"], ["Rm", "rm", "Romanos", 16, "NT", "ROM"],
  ["1Co", "1co", "1 Coríntios", 16, "NT", "1CO"], ["2Co", "2co", "2 Coríntios", 13, "NT", "2CO"], ["Gl", "gl", "Gálatas", 6, "NT", "GAL"],
  ["Ef", "ef", "Efésios", 6, "NT", "EPH"], ["Fp", "fp", "Filipenses", 4, "NT", "PHP"], ["Cl", "cl", "Colossenses", 4, "NT", "COL"],
  ["1Ts", "1ts", "1 Tessalonicenses", 5, "NT", "1TH"], ["2Ts", "2ts", "2 Tessalonicenses", 3, "NT", "2TH"], ["1Tm", "1tm", "1 Timóteo", 6, "NT", "1TI"],
  ["2Tm", "2tm", "2 Timóteo", 4, "NT", "2TI"], ["Tt", "tt", "Tito", 3, "NT", "TIT"], ["Fm", "fm", "Filemom", 1, "NT", "PHM"],
  ["Hb", "hb", "Hebreus", 13, "NT", "HEB"], ["Tg", "tg", "Tiago", 5, "NT", "JAS"], ["1Pe", "1pe", "1 Pedro", 5, "NT", "1PE"],
  ["2Pe", "2pe", "2 Pedro", 3, "NT", "2PE"], ["1Jo", "1jo", "1 João", 5, "NT", "1JN"], ["2Jo", "2jo", "2 João", 1, "NT", "2JN"],
  ["3Jo", "3jo", "3 João", 1, "NT", "3JN"], ["Jd", "jd", "Judas", 1, "NT", "JUD"], ["Ap", "ap", "Apocalipse", 22, "NT", "REV"],
];
const POR_SIGLA = Object.fromEntries(LIVROS.map((l) => [l[0], l]));
const POETICOS = new Set(["Jó", "Sl", "Pv", "Ec", "Ct"]);

// ---------- plano ----------
const tabela = txt.slice(txt.indexOf("Dia 1"), txt.indexOf("Introdução aos livros"));
const partes = tabela.split(/(?=^Dia [1-6]\b)/m);
const reAtomo = new RegExp(`(?<![\\wÀ-ú])(${LIVROS.map((l) => l[0]).sort((a, b) => b.length - a.length).join("|")})(?![\\wÀ-ú])(?:\\s+(\\d+)(?:–(\\d+))?)?(\\s*;)?`, "g");

const semanas = Array.from({ length: 52 }, () => Array(6).fill(null));
for (const parte of partes) {
  const dia = Number(/^Dia ([1-6])/.exec(parte)[1]);
  const corpo = parte.replace(/^Dia [1-6]/, "");
  const principais = [];
  const poeticos = [];
  let grupo = null;
  for (const m of corpo.matchAll(reAtomo)) {
    const [, sigla, de, ate, pv] = m;
    const l = POR_SIGLA[sigla];
    const caps = de ? { de: +de, ate: +(ate || de) } : { de: 1, ate: 1 };
    if (!de && l[3] !== 1) throw new Error(`sem capítulo: ${sigla} (dia ${dia})`);
    const atomo = { livro: l[1], ...caps };
    const poetico = POETICOS.has(sigla) && !grupo; // poético só quando não está no meio de um grupo com ";"
    if (poetico) { poeticos.push([atomo]); continue; }
    if (!grupo) { grupo = []; principais.push(grupo); }
    grupo.push(atomo);
    if (!pv) grupo = null;
  }
  if (principais.length !== 52 || poeticos.length !== 52) throw new Error(`dia ${dia}: ${principais.length} principais, ${poeticos.length} poéticos`);
  for (let s = 0; s < 52; s++) semanas[s][dia - 1] = [...principais[s], ...poeticos[s]];
}

// conferência: cada capítulo da Bíblia uma vez; Provérbios e Salmos 1–41 duas vezes
const conta = {};
for (const sem of semanas) for (const d of sem) for (const a of d) for (let c = a.de; c <= a.ate; c++) {
  const k = `${a.livro}.${c}`;
  conta[k] = (conta[k] || 0) + 1;
}
const problemas = [];
for (const l of LIVROS) for (let c = 1; c <= l[3]; c++) {
  const esperado = l[1] === "pv" || (l[1] === "sl" && c <= 41) ? 2 : 1;
  const k = `${l[1]}.${c}`;
  if ((conta[k] || 0) !== esperado) problemas.push(`${k}: ${conta[k] || 0} (esperado ${esperado})`);
  delete conta[k];
}
problemas.push(...Object.keys(conta).map((k) => `${k}: não existe`));
if (problemas.length) console.log("PROBLEMAS:", problemas.slice(0, 40).join(" | "), problemas.length);

// ---------- introduções ----------
const intro = txt.slice(txt.indexOf("Introdução aos livros"));
const blocos = intro.split(/\n(?=[1-3]?\s?[A-ZÀ-Ú][^\n()]{1,30} \((?:\d?[A-ZÀ-Ú][a-zà-ú]{0,2})\)\s*\n)/);
const livros = [];
for (const b of blocos) {
  const m = /^([^\n(]+?) \((\d?[A-ZÀ-Úa-zà-ú]{1,3})\)\s*\n/.exec(b);
  if (!m || !POR_SIGLA[m[2]]) continue;
  const l = POR_SIGLA[m[2]];
  const linhas = b.slice(m[0].length).split(/\n/).map((x) => x.trim()).filter(Boolean);
  const inicio = /sem\. (\d+), dia (\d+)/.exec(linhas.join(" "));
  const resto = linhas.filter((x) => !/^sem\. \d+, dia \d+$/.test(x));
  const subtitulo = resto.shift();
  const corpo = resto.join(" ").replace(/\s+/g, " ").trim();
  const autor = /Autor: (.*?)\s*Data:/.exec(corpo);
  const data = /Data: (.*?)\s*Palavra-chave:/.exec(corpo);
  const palavra = /Palavra-chave: (.*?)\s*Versículo-chave:/.exec(corpo);
  const versiculo = /Versículo-chave: (.*?\d)\.\s/.exec(corpo);
  const resumo = versiculo ? corpo.slice(corpo.indexOf(versiculo[0]) + versiculo[0].length).trim() : null;
  livros.push({
    id: l[1], sigla: l[0], nome: l[2], capitulos: l[3], testamento: l[4], usfm: l[5],
    subtitulo, autor: autor && autor[1].replace(/\.$/, ""), data: data && data[1].replace(/([^C])\.$/, "$1").replace(/– /g, "–"),
    palavraChave: palavra && palavra[1].replace(/\.$/, ""), versiculoChave: versiculo && versiculo[1],
    resumo, comeca: inicio ? { semana: +inicio[1], dia: +inicio[2] } : null,
  });
}
const faltam = LIVROS.filter((l) => !livros.find((x) => x.id === l[1])).map((l) => l[0]);
const incompletos = livros.filter((x) => !x.autor || !x.resumo || !x.versiculoChave || !x.comeca || !x.subtitulo).map((x) => x.sigla);
console.log("livros:", livros.length, "faltam:", faltam.join(",") || "—", "incompletos:", incompletos.join(",") || "—");

fs.writeFileSync(path.join(RAIZ, "api/_lib/plano-leitura.json"), JSON.stringify({ semanas }) + "\n");
fs.mkdirSync(path.join(RAIZ, "app/leitura"), { recursive: true });
// livros na ordem da Bíblia
const ordem = LIVROS.map((l) => l[1]);
livros.sort((a, b) => ordem.indexOf(a.id) - ordem.indexOf(b.id));
fs.writeFileSync(path.join(RAIZ, "app/leitura/livros.json"), JSON.stringify(livros, null, 1) + "\n");
console.log("ok: 52 semanas x 6 dias");
