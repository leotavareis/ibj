// Converte uma Bíblia em USFM (um arquivo .usfm por livro) para os arquivos que o
// servidor entrega ao app: api/_lib/biblia/<versao>/<LIVRO>.json, com o HTML de cada capítulo.
//
//   node scripts/converter-biblia-usfm.js <pasta-com-os-usfm> onbv
//
// Fonte usada: Biblica® Open Nova Bíblia Viva (ebible.org/details.php?id=poronbv),
// licença CC BY-SA 4.0. O texto não é alterado: só a marcação USFM vira HTML.
// O HTML é montado aqui (tudo escapado), então o app pode exibir sem filtrar.
const fs = require("fs");
const path = require("path");

const [, , pasta, versao] = process.argv;
if (!pasta || !versao) {
  console.error("uso: node scripts/converter-biblia-usfm.js <pasta-usfm> <versao>");
  process.exit(1);
}
const destino = path.resolve(__dirname, "..", "api/_lib/biblia", versao);
fs.mkdirSync(destino, { recursive: true });

const esc = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// marcadores de parágrafo -> classe do <p>
const PARAGRAFO = { p: "", m: "m", pi: "m", q: "q1", q1: "q1", q2: "q2", q3: "q2", li: "li1", li1: "li1", li2: "li2", lh: "", lf: "", d: "d", sp: "sp", qa: "qa", s: "s", s1: "s", s2: "s", ms: "s", nb: "m" };
const IGNORAR_LINHA = new Set(["id", "h", "toc1", "toc2", "toc3", "mt", "mt1", "mt2", "ide", "rem", "usfm", "cl"]);
const LETRAS = "abcdefghijklmnopqrstuvwxyz";
const letra = (n) => (n < 26 ? LETRAS[n] : LETRAS[Math.floor(n / 26) - 1] + LETRAS[n % 26]);

function converterLivro(texto) {
  const caps = {};
  let cap = null; // { partes: [], notas: [], aberto: false }
  let livroNome = null;
  let sigla = null;

  // tokens: marcadores (\abc, \abc*) e texto entre eles
  const tokens = texto.replace(/\r/g, "").split(/(\\[a-z]+\d*\*?)/);
  let i = 0;
  let pilhaInline = []; // "nd" | "it" | ...
  let emNota = null; // { texto: "" }
  let emNotaParte = null; // "fr" | "ft" | ...
  let ignorarAteLinha = false;

  const fecharParagrafo = () => {
    if (!cap || !cap.aberto) return;
    while (pilhaInline.length) { cap.partes.push(pilhaInline.pop() === "nd" ? "</span>" : "</em>"); }
    cap.partes.push(cap.tag === "h3" ? "</h3>" : "</p>");
    cap.aberto = false;
  };
  const abrirParagrafo = (classe) => {
    fecharParagrafo();
    cap.tag = classe === "s" ? "h3" : "p";
    cap.partes.push(classe === "s" ? "<h3>" : classe ? `<p class="${classe}">` : "<p>");
    cap.aberto = true;
  };
  const escrever = (t) => {
    if (emNota) {
      if (emNotaParte !== "fr") emNota.texto += t;
      return;
    }
    if (!cap) return;
    if (!t.trim() && !cap.aberto) return;
    if (!cap.aberto) abrirParagrafo("");
    cap.partes.push(esc(t.replace(/\s+/g, " ")));
  };

  while (i < tokens.length) {
    const tok = tokens[i++];
    const m = /^\\([a-z]+\d*)(\*?)$/.exec(tok);
    if (!m) {
      if (ignorarAteLinha) {
        const nl = tok.indexOf("\n");
        const valor = (nl < 0 ? tok : tok.slice(0, nl)).trim();
        if (ignorarAteLinha === "h") livroNome = valor;
        if (ignorarAteLinha === "toc3") sigla = valor;
        if (nl < 0) continue;
        ignorarAteLinha = false;
        escrever(tok.slice(nl + 1));
        continue;
      }
      escrever(tok);
      continue;
    }
    const [, nome, fecha] = m;
    if (IGNORAR_LINHA.has(nome)) { ignorarAteLinha = nome; continue; }
    if (nome === "c") {
      fecharParagrafo();
      const r = /^\s*(\d+)/.exec(tokens[i]);
      tokens[i] = tokens[i].replace(/^\s*\d+\s*/, "");
      cap = { n: Number(r[1]), partes: [], notas: [], aberto: false };
      caps[cap.n] = cap;
      continue;
    }
    if (nome === "v") {
      const r = /^\s*(\d+[a-z]?(?:-\d+)?)\s?/.exec(tokens[i]);
      tokens[i] = tokens[i].slice(r[0].length);
      if (!cap.aberto) abrirParagrafo("");
      cap.partes.push(`<sup class="v" id="v${r[1].split("-")[0]}">${esc(r[1])}</sup>`);
      continue;
    }
    if (nome in PARAGRAFO) { abrirParagrafo(PARAGRAFO[nome]); continue; }
    if (nome === "b") { fecharParagrafo(); cap && cap.partes.push(`<div class="b"></div>`); continue; }
    // notas de rodapé
    if (nome === "f" || nome === "x") {
      if (fecha) {
        const k = cap.notas.length;
        cap.notas.push(esc(emNota.texto.replace(/\s+/g, " ").trim()));
        if (!cap.aberto) abrirParagrafo("");
        cap.partes.push(`<sup class="nota"><a href="#nota-${k + 1}" id="ref-${k + 1}">${letra(k)}</a></sup>`);
        emNota = null;
        emNotaParte = null;
      } else {
        emNota = { texto: "" };
        tokens[i] = tokens[i].replace(/^\s*[+\-?]\s*/, ""); // "chamador" da nota
      }
      continue;
    }
    if (emNota) { if (!fecha) emNotaParte = nome; continue; } // \fr \ft \fq \xt ... dentro da nota
    // marcações dentro do texto
    if (nome === "nd" || nome === "it" || nome === "em" || nome === "bd" || nome === "sc") {
      if (!cap) continue;
      const tipo = nome === "nd" || nome === "sc" ? "nd" : "it";
      if (fecha) {
        if (pilhaInline.length) cap.partes.push(pilhaInline.pop() === "nd" ? "</span>" : "</em>");
      } else {
        if (!cap.aberto) abrirParagrafo("");
        pilhaInline.push(tipo);
        cap.partes.push(tipo === "nd" ? `<span class="nd">` : "<em>");
        tokens[i] = tokens[i].replace(/^ /, ""); // o espaço depois do marcador só separa
      }
      continue;
    }
    if (nome === "xt") continue; // referência cruzada no texto: fica só o texto
    throw new Error(`marcador não tratado: \\${nome}${fecha}`);
  }
  fecharParagrafo();

  const saida = {};
  for (const [n, c] of Object.entries(caps)) {
    saida[n] = {
      html: c.partes.join("").replace(/\s+<\/p>/g, "</p>").replace(/<p( class="[^"]*")?>\s+/g, "<p$1>").replace(/ {2,}/g, " "),
      notas: c.notas,
    };
  }
  return { nome: livroNome, sigla, capitulos: saida };
}

let livros = 0;
let capitulos = 0;
let versiculos = 0;
for (const arq of fs.readdirSync(pasta).filter((a) => a.endsWith(".usfm")).sort()) {
  const texto = fs.readFileSync(path.join(pasta, arq), "utf8");
  const id = /^\\id\s+([A-Z0-9]{3})/m.exec(texto)[1];
  const livro = converterLivro(texto);
  fs.writeFileSync(path.join(destino, `${id}.json`), JSON.stringify(livro) + "\n");
  livros++;
  capitulos += Object.keys(livro.capitulos).length;
  versiculos += (texto.match(/\\v /g) || []).length;
}
console.log(`${versao}: ${livros} livros, ${capitulos} capítulos, ${versiculos} versículos -> ${destino}`);
