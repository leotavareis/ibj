// Servidor do site na VM (substitui as funções da Vercel).
//
// /api/<nome>  -> roda api/<nome>.js, o mesmo arquivo que rodava na Vercel.
// O resto      -> arquivos do site. Em produção o nginx entrega esses arquivos
//                 sozinho e só repassa /api para cá; servir aqui também serve
//                 para testar no computador sem nginx.
//
// Variáveis: PORT (padrão 3000), DATA_DIR, REDIS_URL, SESSION_SECRET, ADMIN_*.
const http = require("http");
const fs = require("fs");
const path = require("path");

const RAIZ = path.resolve(__dirname, "..");
const PORTA = Number(process.env.PORT || 3000);
const HOST_APP = process.env.HOST_APP || "app.ibjardins.com.br";

// Só os arquivos de api/ (sem os de _lib) viram rotas, como na Vercel.
const ROTAS = {};
for (const arq of fs.readdirSync(path.join(RAIZ, "api"))) {
  if (arq.endsWith(".js") && !arq.startsWith("_")) ROTAS[arq.slice(0, -3)] = require(path.join(RAIZ, "api", arq));
}

// Os atalhos res.status(...).json(...) que a Vercel acrescentava.
function completarResposta(res) {
  res.status = (codigo) => {
    res.statusCode = codigo;
    return res;
  };
  res.json = (dados) => {
    if (!res.getHeader("Content-Type")) res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify(dados));
    return res;
  };
  return res;
}

const TIPOS = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml",
  ".pdf": "application/pdf",
};

// Arquivos do site, para testes locais. Nada fora da raiz, nada de pastas
// internas (api, servidor, dados, node_modules, .git...).
const PROIBIDO = /^\/(api|servidor|dados|node_modules|scripts|\.|package)/;
function arquivoEstatico(req, res, caminho) {
  if (PROIBIDO.test(caminho)) return false;
  let alvo = path.join(RAIZ, decodeURIComponent(caminho));
  if (alvo !== RAIZ && !alvo.startsWith(RAIZ + path.sep)) return false;
  try {
    if (fs.statSync(alvo).isDirectory()) alvo = path.join(alvo, "index.html");
    const info = fs.statSync(alvo);
    res.writeHead(200, {
      "Content-Type": TIPOS[path.extname(alvo).toLowerCase()] || "application/octet-stream",
      "Content-Length": info.size,
    });
    if (req.method === "HEAD") res.end();
    else fs.createReadStream(alvo).pipe(res);
    return true;
  } catch {
    return false;
  }
}

// Mesmas regras do antigo vercel.json para app.ibjardins.com.br.
function reescreverApp(req, caminho) {
  const host = String(req.headers.host || "").split(":")[0];
  if (host !== HOST_APP) return caminho;
  if (caminho === "/sw.js") return "/app/sw.js";
  // painel de gestão, com o login do app
  if (/^\/gestao\/?$/.test(caminho)) return "/admin/index.html";
  if (/^\/(api\/|app\/|admin\/|img\/|favicon|apple-touch-icon|icon-)/.test(caminho)) return caminho;
  return "/app/index.html";
}

const servidor = http.createServer(async (req, res) => {
  completarResposta(res);
  const url = new URL(req.url, "http://x");
  const rota = /^\/api\/([a-z0-9-]+)\/?$/.exec(url.pathname);
  if (rota) {
    const handler = ROTAS[rota[1]];
    if (!handler) return res.status(404).json({ erro: "Não encontrado." });
    try {
      await handler(req, res);
    } catch (erro) {
      console.error(erro);
      if (!res.headersSent) res.status(500).json({ erro: "Erro interno." });
      else res.end();
    }
    return;
  }
  if ((req.method === "GET" || req.method === "HEAD") && arquivoEstatico(req, res, reescreverApp(req, url.pathname))) return;
  res.statusCode = 404;
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.end("Página não encontrada.");
});

// Cópia diária da auditoria em DATA_DIR/auditoria (o publicar.sh e o backup
// levam junto; ver LEIAME.md para mandar também para fora da VM).
const auditoria = require(path.join(RAIZ, "api/_lib/auditoria.js"));
const PASTA_COPIAS = path.join(process.env.DATA_DIR || path.join(RAIZ, "dados"), "auditoria");
function copiarAuditoria() {
  if (!process.env.REDIS_URL) return;
  auditoria.copiaDiaria(PASTA_COPIAS)
    .then((arq) => arq && console.log(`Auditoria: cópia do dia gravada em ${arq}`))
    .catch((erro) => console.error("Auditoria: falha na cópia diária", erro.message));
}
setTimeout(copiarAuditoria, 30e3);
setInterval(copiarAuditoria, 60 * 60e3);

// Envios de vídeo de até 100 MB em conexões lentas: sem limite de tempo por pedido.
servidor.requestTimeout = 0;
servidor.listen(PORTA, () => console.log(`IBJ: ouvindo na porta ${PORTA}`));
