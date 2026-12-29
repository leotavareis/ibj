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

module.exports = { VERSAO, capitulo };
