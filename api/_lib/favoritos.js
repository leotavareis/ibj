// Versículos favoritos de cada participante. Só a própria pessoa lê os seus.
// Redis "app:favoritos:<id>": "GEN.1.3" (livro.capítulo.versículo) -> quando (ms).
// O texto não é copiado para o banco: sai sempre do arquivo da versão em uso.
const banco = require("./banco");
const biblia = require("./biblia");
const campanha = require("./campanha");

const CHAVE = (id) => `app:favoritos:${id}`;
const MAXIMO = 2000;
const ORDEM = Object.values(biblia.CODIGOS); // ordem dos livros na Bíblia

async function listar(id) {
  const r = await banco.redis("HGETALL", CHAVE(id));
  const lista = Array.isArray(r) ? r : [];
  const favoritos = [];
  for (let i = 0; i < lista.length; i += 2) {
    const [codigo, capitulo, verso] = String(lista[i]).split(".");
    const v = biblia.versiculos(codigo, capitulo)?.[verso];
    if (!v) continue;
    favoritos.push({ ref: lista[i], codigo, capitulo: Number(capitulo), verso: Number(verso), rotulo: v.rotulo, texto: v.texto, ms: Number(lista[i + 1]) });
  }
  favoritos.sort((a, b) => ORDEM.indexOf(a.codigo) - ORDEM.indexOf(b.codigo) || a.capitulo - b.capitulo || a.verso - b.verso);
  return { versao: biblia.VERSAO.nome, favoritos };
}

// Favorita versículos de um capítulo já aberto no plano (chave da leitura, ex.: "1.1.gn.1").
async function favoritar(id, chave, versos) {
  const l = campanha.leituraAberta(chave);
  if (l.erro) return { erro: l.erro };
  const codigo = biblia.CODIGOS[l.livro];
  const existentes = biblia.versiculos(codigo, String(l.capitulo)) || {};
  if (!Array.isArray(versos) || !versos.length || versos.length > 200 || !versos.every((v) => Object.hasOwn(existentes, v))) {
    return { erro: "Versículo inválido." };
  }
  const atuais = (await banco.redis("HGETALL", CHAVE(id))) || [];
  if (atuais.length / 2 + versos.length > MAXIMO) return { erro: `Você chegou ao limite de ${MAXIMO} favoritos.` };
  const agora = Date.now();
  // HSETNX: favoritar de novo não muda a data
  for (const v of versos) await banco.redis("HSETNX", CHAVE(id), `${codigo}.${l.capitulo}.${v}`, agora);
  return { ok: true };
}

async function remover(id, refs) {
  if (!Array.isArray(refs) || !refs.length || refs.length > 200 || !refs.every((r) => typeof r === "string" && /^[1-3A-Z]{3}\.\d{1,3}\.\d{1,3}$/.test(r))) {
    return { erro: "Versículo inválido." };
  }
  for (const r of refs) await banco.redis("HDEL", CHAVE(id), r);
  return { ok: true };
}

module.exports = { listar, favoritar, remover };
