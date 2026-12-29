// Membros do app (app.ibjardins.com.br): cadastro, login e sessão.
// Separado da área restrita: outro cookie ("ibj_app") e outras chaves no Redis,
// então uma conta de membro nunca dá acesso ao painel.
//
// Redis:
//   app:membros     HASH  id -> JSON do membro (com hash da senha)
//   app:idx:email   HASH  e-mail -> id   (HSETNX garante e-mail único)
//   app:idx:tel     HASH  telefone -> id (só dígitos, com 55)
const crypto = require("crypto");
const banco = require("./banco");
const auth = require("./auth");

const MEMBROS = "app:membros";
const IDX_EMAIL = "app:idx:email";
const IDX_TEL = "app:idx:tel";
const COOKIE = "ibj_app";
const DURACAO_MS = 1000 * 60 * 60 * 24 * 90; // 90 dias: o celular fica conectado
const VINCULOS = { membro: "Membro", congregado: "Congregado", visitante: "Visitante" };

const texto = (v, max) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");
const emailValido = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 120;

// Telefone só com dígitos e o 55 do Brasil na frente. "" se não parecer telefone.
function normalizarTelefone(v) {
  let d = String(v || "").replace(/\D/g, "");
  if (d.length === 10 || d.length === 11) d = `55${d}`;
  return /^55\d{10,11}$/.test(d) ? d : "";
}
function telefoneBonito(d) {
  if (!d) return "";
  const n = d.slice(2);
  return n.length === 11 ? `(${n.slice(0, 2)}) ${n.slice(2, 7)}-${n.slice(7)}` : `(${n.slice(0, 2)}) ${n.slice(2, 6)}-${n.slice(6)}`;
}

function problemaNaSenha(senha) {
  if (typeof senha !== "string" || senha.length < 6) return "A senha precisa ter pelo menos 6 caracteres.";
  if (senha.length > 128) return "A senha pode ter no máximo 128 caracteres.";
  return null;
}

// Nascimento opcional (AAAA-MM-DD). Devolve "" se vazio, null se inválido.
function nascimentoValido(v) {
  if (v == null || v === "") return "";
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) return null;
  const ano = Number(v.slice(0, 4));
  const atual = new Date().getUTCFullYear();
  return ano >= atual - 110 && ano <= atual ? v : null;
}

// ---------- leitura/gravação ----------
async function ler(id) {
  const bruto = await banco.redis("HGET", MEMBROS, id);
  return bruto ? JSON.parse(bruto) : null;
}
const salvar = (m) => banco.redis("HSET", MEMBROS, m.id, JSON.stringify(m));
async function listar() {
  const plano = (await banco.redis("HGETALL", MEMBROS)) || [];
  const lista = [];
  for (let i = 1; i < plano.length; i += 2) lista.push(JSON.parse(plano[i]));
  return lista;
}
async function porLogin(login) {
  const l = String(login || "").trim().toLowerCase();
  const id = l.includes("@")
    ? await banco.redis("HGET", IDX_EMAIL, l)
    : normalizarTelefone(l) && (await banco.redis("HGET", IDX_TEL, normalizarTelefone(l)));
  return id ? ler(id) : null;
}

// O que pode sair para o navegador (nunca o hash da senha).
function publico(m) {
  return {
    id: m.id, nome: m.nome, email: m.email, telefone: telefoneBonito(m.telefone), vinculo: m.vinculo,
    nascimento: m.nascimento || "", endereco: m.endereco || null, criadoEm: m.criadoEm, ultimoAcesso: m.ultimoAcesso || null, bloqueado: !!m.bloqueado,
    perfil: m.perfil || "participante", dono: !!m.dono,
    foto: m.foto || 0, // 0 = sem foto; senão, quando foi trocada (para o navegador pegar a nova)
  };
}

// Endereço: { cep, logradouro, numero, complemento?, bairro, cidade, uf }.
// Devolve { endereco } (null = sem endereço) ou { erro }.
const UFS = new Set(["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"]);
function validarEndereco(e, obrigatorio) {
  const vazio = !e || typeof e !== "object" || !Object.values(e).some((v) => typeof v === "string" && v.trim());
  if (vazio) return obrigatorio ? { erro: "Informe seu endereço." } : { endereco: null };
  const cep = String(e.cep || "").replace(/\D/g, "");
  const end = {
    cep: cep ? `${cep.slice(0, 5)}-${cep.slice(5)}` : "",
    logradouro: texto(e.logradouro, 120),
    numero: texto(e.numero, 10),
    complemento: texto(e.complemento, 60),
    bairro: texto(e.bairro, 60),
    cidade: texto(e.cidade, 60),
    uf: texto(e.uf, 2).toUpperCase(),
  };
  if (cep && cep.length !== 8) return { erro: "CEP inválido: são 8 números." };
  if (end.logradouro.length < 3) return { erro: "Informe a rua (logradouro) do endereço." };
  if (!end.numero) return { erro: 'Informe o número da casa (ou "S/N").' };
  if (end.bairro.length < 2) return { erro: "Informe o bairro." };
  if (end.cidade.length < 2) return { erro: "Informe a cidade." };
  if (!UFS.has(end.uf)) return { erro: "Informe o estado (UF)." };
  return { endereco: end };
}

// Valida e normaliza os dados pessoais. Devolve { dados } ou { erro }.
function validarDados(b, parcial = false) {
  const dados = {};
  if (!parcial || b.nome !== undefined) {
    dados.nome = texto(b.nome, 80);
    if (dados.nome.length < 3 || !dados.nome.includes(" ")) return { erro: "Informe seu nome e sobrenome." };
  }
  if (!parcial || b.email !== undefined) {
    dados.email = auth.normalizarEmail(b.email);
    if (!emailValido(dados.email)) return { erro: "Informe um e-mail válido." };
  }
  if (!parcial || b.telefone !== undefined) {
    dados.telefone = normalizarTelefone(b.telefone);
    if (!dados.telefone) return { erro: "Informe o telefone com DDD." };
  }
  if (!parcial || b.vinculo !== undefined) {
    if (!VINCULOS[b.vinculo]) return { erro: "Diga se você é membro, congregado ou visitante." };
    dados.vinculo = b.vinculo;
  }
  if (b.nascimento !== undefined) {
    const n = nascimentoValido(b.nascimento);
    if (n === null) return { erro: "Data de nascimento inválida." };
    dados.nascimento = n;
  }
  // no cadastro o endereço é obrigatório; numa edição, só muda se vier
  if (!parcial || b.endereco !== undefined) {
    const r = validarEndereco(b.endereco, !parcial);
    if (r.erro) return { erro: r.erro };
    dados.endereco = r.endereco;
  }
  return { dados };
}

// Reserva e-mail e telefone para o id (atômico). Desfaz se algum já for de outra pessoa.
async function reservarIndices(id, email, telefone) {
  const reservados = [];
  for (const [idx, chave, rotulo] of [[IDX_EMAIL, email, "e-mail"], [IDX_TEL, telefone, "telefone"]]) {
    const ok = await banco.redis("HSETNX", idx, chave, id);
    if (!ok && (await banco.redis("HGET", idx, chave)) !== id) {
      for (const [i, c] of reservados) await banco.redis("HDEL", i, c);
      return `Este ${rotulo} já está cadastrado. Use "Entrar" ou fale com a secretaria.`;
    }
    if (ok) reservados.push([idx, chave]);
  }
  return null;
}

async function criar(b) {
  const { dados, erro } = validarDados(b);
  if (erro) return { erro };
  const ps = problemaNaSenha(b.senha);
  if (ps) return { erro: ps };
  if (b.aceite !== true) return { erro: "É preciso aceitar o uso dos seus dados para se cadastrar." };
  const id = crypto.randomUUID();
  const conflito = await reservarIndices(id, dados.email, dados.telefone);
  if (conflito) return { erro: conflito, status: 409 };
  const m = { id, ...dados, nascimento: dados.nascimento || "", senha: auth.gerarHash(b.senha), versao: 0, criadoEm: Date.now(), aceiteEm: Date.now() };
  await salvar(m);
  return { membro: m };
}

// Atualiza dados pessoais; troca os índices se e-mail/telefone mudarem.
async function atualizar(m, b) {
  const { dados, erro } = validarDados(b, true);
  if (erro) return { erro };
  const email = dados.email || m.email;
  const telefone = dados.telefone || m.telefone;
  if (email !== m.email || telefone !== m.telefone) {
    const conflito = await reservarIndices(m.id, email, telefone);
    if (conflito) return { erro: conflito, status: 409 };
    if (email !== m.email) await banco.redis("HDEL", IDX_EMAIL, m.email);
    if (telefone !== m.telefone) await banco.redis("HDEL", IDX_TEL, m.telefone);
  }
  Object.assign(m, dados);
  await salvar(m);
  return { membro: m };
}

async function excluir(m) {
  await banco.redis("HDEL", IDX_EMAIL, m.email);
  await banco.redis("HDEL", IDX_TEL, m.telefone);
  await banco.redis("HDEL", MEMBROS, m.id);
}

// ---------- conta principal ----------
// O e-mail ADMIN_EMAIL (com a senha ADMIN_PASSWORD) entra no app como
// Super admin sem precisar de cadastro. Não fica no banco, não pode ser
// bloqueado nem excluído: é quem garante que ninguém fica trancado do lado de fora.
const ehDono = (login) => !!process.env.ADMIN_EMAIL && auth.ehDono(login);
function contaDono() {
  return {
    id: "dono", dono: true, perfil: "superadmin",
    nome: process.env.ADMIN_NOME || "Administrador principal",
    email: auth.normalizarEmail(process.env.ADMIN_EMAIL), telefone: "", vinculo: "", versao: 0,
  };
}

// ---------- sessão do membro ----------
const assinar = (b64) => crypto.createHmac("sha256", `app:${process.env.SESSION_SECRET || ""}`).update(b64).digest("hex");

function criarToken(m) {
  const dados = { m: m.id, v: m.versao || 0, exp: Date.now() + DURACAO_MS };
  if (m.dono) dados.e = m.email; // se o ADMIN_EMAIL mudar, a sessão antiga cai
  const b64 = Buffer.from(JSON.stringify(dados)).toString("base64url");
  return `${b64}.${assinar(b64)}`;
}
const cookieLogin = (m) => `${COOKIE}=${criarToken(m)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${Math.floor(DURACAO_MS / 1000)}`;
const cookieLogout = () => `${COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`;

function lerCookie(req) {
  for (const parte of (req.headers.cookie || "").split(";")) {
    const i = parte.indexOf("=");
    if (i !== -1 && parte.slice(0, i).trim() === COOKIE) return decodeURIComponent(parte.slice(i + 1).trim());
  }
  return null;
}

// Membro logado, ou null.
async function sessao(req) {
  if (!process.env.SESSION_SECRET) return null;
  const token = lerCookie(req);
  if (!token) return null;
  const [b64, ass] = token.split(".");
  if (!b64 || !ass) return null;
  const esperada = assinar(b64);
  if (esperada.length !== ass.length || !crypto.timingSafeEqual(Buffer.from(esperada), Buffer.from(ass))) return null;
  let p;
  try { p = JSON.parse(Buffer.from(b64, "base64url").toString("utf8")); } catch { return null; }
  if (!p.m || !p.exp || Date.now() > p.exp) return null;
  if (p.m === "dono") return ehDono(p.e) ? contaDono() : null;
  const m = await ler(p.m);
  if (!m || m.bloqueado || (m.versao || 0) !== p.v) return null;
  return m;
}

// Senha temporária legível (sem 0/O, 1/l) para a secretaria passar ao membro.
function senhaTemporaria() {
  const letras = "abcdefghjkmnpqrstuvwxyz23456789";
  return Array.from(crypto.randomBytes(8), (b) => letras[b % letras.length]).join("");
}

module.exports = {
  VINCULOS, ehDono, contaDono, ler, salvar, listar, porLogin, publico, criar, atualizar, excluir,
  sessao, cookieLogin, cookieLogout, problemaNaSenha, senhaTemporaria, telefoneBonito,
};
