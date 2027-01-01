// Campanha de Leitura Bíblica (regras e calendário em _lib/campanha.js).
//   GET  /api/leitura?acao=plano          -> o plano de 52 semanas, com datas e valores dos pontos (público)
//   GET  /api/leitura                     -> minha situação: marcados, pontos, extrato (membro logado)
//   GET  /api/leitura?acao=texto&chave=1.1.gn.1 -> texto do capítulo, só a partir do dia dele (membro logado; _lib/biblia.js)
//   POST /api/leitura {acao:"marcar", chave, lido}  -> marca/desmarca e devolve a situação
//   GET  /api/leitura?acao=painel[&id=]    -> resumo de todos, ou o extrato de um (permissão "campanha")
//   GET  /api/leitura?acao=favoritos       -> meus versículos favoritos, com o texto
//   POST /api/leitura {acao:"favoritar", chave, versos} | {acao:"desfavoritar", refs} -> a lista atualizada
const auth = require("./_lib/auth");
const banco = require("./_lib/banco");
const membros = require("./_lib/membros");
const campanha = require("./_lib/campanha");
const biblia = require("./_lib/biblia");
const favoritos = require("./_lib/favoritos");
const painel = require("./_lib/painel");
const acesso = require("./_lib/acesso");

module.exports = async (req, res) => {
  try {
    const params = new URL(req.url, "http://x").searchParams;
    if (req.method === "GET" && params.get("acao") === "plano") {
      res.setHeader("Cache-Control", "public, max-age=600");
      return res.status(200).json(campanha.plano());
    }
    res.setHeader("Cache-Control", "no-store");
    if (!banco.configurado()) return res.status(500).json({ erro: "O app ainda não está configurado no servidor." });
    if (req.method === "GET" && params.get("acao") === "painel") {
      if (!(await acesso.exigir(req, res, "campanha"))) return;
      const id = params.get("id");
      const r = id ? await painel.participante(id) : await painel.resumo();
      return r ? res.status(200).json(r) : res.status(404).json({ erro: "Participante não encontrado." });
    }
    const m = await membros.sessao(req);
    if (!m) return res.status(401).json({ erro: "Entre no app para continuar." });

    if (req.method === "GET" && params.get("acao") === "texto") {
      const l = campanha.leituraAberta(params.get("chave"));
      if (l.erro) return res.status(l.status).json({ erro: l.erro });
      const cap = biblia.capitulo(biblia.CODIGOS[l.livro], String(l.capitulo));
      if (!cap) return res.status(404).json({ erro: "Capítulo não encontrado." });
      res.setHeader("Cache-Control", "private, max-age=86400");
      return res.status(200).json(cap);
    }
    if (req.method === "GET" && params.get("acao") === "favoritos") return res.status(200).json(await favoritos.listar(m.id));
    if (req.method === "GET") return res.status(200).json(await campanha.situacao(m.id));

    if (req.method === "POST") {
      const b = await auth.lerCorpoJSON(req);
      if (b.acao === "marcar") {
        if (typeof b.chave !== "string") return res.status(400).json({ erro: "Leitura inválida." });
        // até 400 marcações por hora (evita robôs; ninguém lê tanto assim)
        if (!(await banco.dentroDoLimite(req, `leitura:${m.id}`, 400))) {
          return res.status(429).json({ erro: "Muitas marcações seguidas. Aguarde um pouco." });
        }
        const r = await campanha.marcar(m.id, b.chave, b.lido !== false);
        if (r.erro) return res.status(400).json(r);
        return res.status(200).json(await campanha.situacao(m.id));
      }
      if (b.acao === "favoritar" || b.acao === "desfavoritar") {
        if (!(await banco.dentroDoLimite(req, `favoritos:${m.id}`, 400))) {
          return res.status(429).json({ erro: "Muitas alterações seguidas. Aguarde um pouco." });
        }
        const r = b.acao === "favoritar" ? await favoritos.favoritar(m.id, b.chave, b.versos) : await favoritos.remover(m.id, b.refs);
        if (r.erro) return res.status(400).json(r);
        return res.status(200).json(await favoritos.listar(m.id));
      }
      return res.status(400).json({ erro: "Ação desconhecida." });
    }
    return res.status(405).json({ erro: "Método não permitido." });
  } catch (erro) {
    console.error(erro);
    return res.status(500).json({ erro: "Não foi possível carregar a leitura. Tente novamente." });
  }
};
