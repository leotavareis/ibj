// Funções compartilhadas de autenticação da área restrita.
// Nunca expor estas funções como rota de API — este arquivo vive em api/_lib/
// (pasta com "_" na frente), que a Vercel não transforma em endpoint.
//
// Há dois tipos de conta:
// - o administrador principal: e-mail e senha nas variáveis ADMIN_EMAIL e
//   ADMIN_PASSWORD da Vercel. Sempre funciona, não pode ser bloqueado nem
//   excluído, e é quem garante que ninguém fica trancado do lado de fora;
// - os demais usuários, cadastrados pelo painel e guardados no Redis
//   (hash "ibj:usuarios", um campo por e-mail), com senha em scrypt.
//
// O cookie leva o e-mail e a "versão" da conta. Bloquear, redefinir a senha ou
// trocar a senha aumenta a versão, o que derruba na hora as sessões antigas.

const crypto = require("crypto");
const banco = require("./banco");

const COOKIE_NOME = "ibj_admin";
const SESSAO_DURACAO_MS = 1000 * 60 * 60 * 24 * 7; // 7 dias
const USUARIOS = "ibj:usuarios";
const CONFIG = "ibj:config";

const normalizarEmail = (email) => String(email || "").trim().toLowerCase();

function assinar(base64url) {
  return crypto
    .createHmac("sha256", process.env.SESSION_SECRET || "")
    .update(base64url)
    .digest("hex");
}

function criarTokenSessao(email, versao = 0) {
  const payload = JSON.stringify({ email: normalizarEmail(email), v: versao, exp: Date.now() + SESSAO_DURACAO_MS });
  const base64url = Buffer.from(payload).toString("base64url");
  return `${base64url}.${assinar(base64url)}`;
}

function lerCookie(req, nome) {
  const header = req.headers.cookie || "";
  for (const parte of header.split(";")) {
    const i = parte.indexOf("=");
    if (i === -1) continue;
    const chave = parte.slice(0, i).trim();
    if (chave === nome) return decodeURIComponent(parte.slice(i + 1).trim());
  }
  return null;
}

// Confere assinatura e validade do cookie. Não consulta o banco.
function lerToken(req) {
  if (!process.env.SESSION_SECRET) return null;
  const token = lerCookie(req, COOKIE_NOME);
  if (!token) return null;

  const [base64url, assinatura] = token.split(".");
  if (!base64url || !assinatura) return null;

  const esperada = assinar(base64url);
  if (esperada.length !== assinatura.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(esperada), Buffer.from(assinatura))) return null;

  let payload;
  try {
    payload = JSON.parse(Buffer.from(base64url, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (!payload.exp || Date.now() > payload.exp || !payload.email) return null;
  return payload;
}

const ehDono = (email) => !!process.env.ADMIN_EMAIL && normalizarEmail(email) === normalizarEmail(process.env.ADMIN_EMAIL);

function contaDono() {
  return {
    email: normalizarEmail(process.env.ADMIN_EMAIL),
    nome: process.env.ADMIN_NOME || "Administrador principal",
    papel: "admin",
    dono: true,
    trocarSenha: false,
  };
}

async function lerUsuario(email) {
  const bruto = await banco.redis("HGET", USUARIOS, normalizarEmail(email));
  return bruto ? JSON.parse(bruto) : null;
}

async function salvarUsuario(usuario) {
  await banco.redis("HSET", USUARIOS, usuario.email, JSON.stringify(usuario));
}

async function listarUsuarios() {
  const plano = (await banco.redis("HGETALL", USUARIOS)) || [];
  const lista = [];
  for (let i = 1; i < plano.length; i += 2) lista.push(JSON.parse(plano[i]));
  return lista;
}

async function lerSenhaPadrao() {
  return (await banco.redis("HGET", CONFIG, "senhaPadrao")) || "";
}

// Quem está logado, ou null. Pode lançar erro se o banco falhar.
async function lerSessao(req) {
  const payload = lerToken(req);
  if (!payload) return null;
  if (ehDono(payload.email)) return contaDono();
  if (!banco.configurado()) return null;

  const u = await lerUsuario(payload.email);
  if (!u || u.bloqueado || (u.versao || 0) !== payload.v) return null;
  return { email: u.email, nome: u.nome, papel: u.papel, dono: false, trocarSenha: !!u.trocarSenha };
}

// Perfis: "admin" (tudo), "editor" (agenda, galeria e relatórios) e
// "agenda" (só a agenda). Uma rota só aceita o perfil "agenda" se pedir.
const PAPEIS = ["admin", "editor", "agenda"];
const PAPEIS_PADRAO = ["admin", "editor"];

// Para as rotas protegidas. Devolve a sessão ou responde com o erro e devolve null.
// admin: só administradores. papeis: perfis aceitos (padrão: admin e editor).
// permitirTroca: aceita quem ainda precisa trocar a senha do primeiro acesso
// (só a própria rota de troca de senha usa isso).
async function exigirSessao(req, res, { admin = false, papeis = PAPEIS_PADRAO, permitirTroca = false } = {}) {
  let sessao;
  try {
    sessao = await lerSessao(req);
  } catch (erro) {
    console.error(erro);
    res.status(500).json({ erro: "Não foi possível verificar o login. Tente novamente." });
    return null;
  }
  if (!sessao) {
    res.status(401).json({ erro: "Não autenticado. Faça login na área restrita." });
    return null;
  }
  if (sessao.trocarSenha && !permitirTroca) {
    res.status(403).json({ erro: "Crie sua senha pessoal antes de continuar.", trocarSenha: true });
    return null;
  }
  if (admin && sessao.papel !== "admin") {
    res.status(403).json({ erro: "Somente administradores podem fazer isso." });
    return null;
  }
  if (!papeis.includes(sessao.papel)) {
    res.status(403).json({ erro: "Seu perfil não tem acesso a esta parte do painel." });
    return null;
  }
  return sessao;
}

// ---------- Senhas ----------
const SCRYPT = { N: 16384, r: 8, p: 1 };

function gerarHash(senha) {
  const sal = crypto.randomBytes(16);
  const hash = crypto.scryptSync(senha, sal, 64, SCRYPT);
  return `scrypt$${sal.toString("base64")}$${hash.toString("base64")}`;
}

function verificarHash(senha, guardado) {
  const [tipo, sal, hash] = String(guardado || "").split("$");
  if (tipo !== "scrypt" || !sal || !hash) return false;
  const esperado = Buffer.from(hash, "base64");
  const calculado = crypto.scryptSync(String(senha), Buffer.from(sal, "base64"), esperado.length, SCRYPT);
  return crypto.timingSafeEqual(esperado, calculado);
}

// Gasta o mesmo tempo de uma verificação real, para não revelar quais e-mails existem.
const HASH_FALSO = gerarHash(crypto.randomBytes(12).toString("hex"));
const verificarFalso = (senha) => verificarHash(senha, HASH_FALSO) && false;

function compararSenha(digitada, correta) {
  if (typeof digitada !== "string" || typeof correta !== "string") return false;
  const a = crypto.createHash("sha256").update(digitada).digest();
  const b = crypto.createHash("sha256").update(correta).digest();
  return crypto.timingSafeEqual(a, b);
}

// Regras para a senha pessoal. Devolve a mensagem de erro, ou null se estiver ok.
function problemaNaSenha(senha) {
  if (typeof senha !== "string" || senha.length < 8) return "A senha precisa ter pelo menos 8 caracteres.";
  if (senha.length > 128) return "A senha pode ter no máximo 128 caracteres.";
  if (!/[a-zA-Z]/.test(senha) || !/\d/.test(senha)) return "Use letras e números na senha.";
  return null;
}

// ---------- Cookies e corpo ----------
function cookieLogin(token) {
  return `${COOKIE_NOME}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${Math.floor(SESSAO_DURACAO_MS / 1000)}`;
}

function cookieLogout() {
  return `${COOKIE_NOME}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0`;
}

async function lerCorpoJSON(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") {
    try { return JSON.parse(req.body || "{}"); } catch { return {}; }
  }
  // fallback: junta os chunks manualmente (alguns runtimes não fazem parse automático)
  return new Promise((resolve) => {
    let dados = "";
    req.on("data", (c) => (dados += c));
    req.on("end", () => {
      try { resolve(JSON.parse(dados || "{}")); } catch { resolve({}); }
    });
    req.on("error", () => resolve({}));
  });
}

module.exports = {
  PAPEIS,
  USUARIOS,
  CONFIG,
  normalizarEmail,
  criarTokenSessao,
  lerSessao,
  exigirSessao,
  ehDono,
  contaDono,
  lerUsuario,
  salvarUsuario,
  listarUsuarios,
  lerSenhaPadrao,
  gerarHash,
  verificarHash,
  verificarFalso,
  compararSenha,
  problemaNaSenha,
  cookieLogin,
  cookieLogout,
  lerCorpoJSON,
};
