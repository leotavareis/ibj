// Versículos favoritos: tocar no versículo do capítulo e a tela #favoritos.
// O leitura.js avisa quando o texto de um capítulo aparece (noCapitulo) e
// quando a tela é aberta (abrir); o texto salvo vem do servidor (/api/leitura).
(function () {
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const avisar = (t) => (window.avisoApp ? window.avisoApp(t) : alert(t));

  let lista = null; // favoritos da pessoa (null = ainda não buscou)
  let conta = 0; // muda ao sair: resposta da conta anterior é ignorada
  let capitulo = null; // { chave: "1.1.gn.1", ref: "GEN.1" } do texto na tela
  let ordem = "biblia";
  const selecao = new Set(); // números dos versículos tocados

  async function api(corpo) {
    let r;
    try {
      r = await fetch(corpo ? "/api/leitura" : "/api/leitura?acao=favoritos", {
        method: corpo ? "POST" : "GET",
        credentials: "include",
        headers: corpo ? { "Content-Type": "application/json" } : undefined,
        body: corpo ? JSON.stringify(corpo) : undefined,
      });
    } catch {
      throw new Error("Sem conexão. Confira a internet e tente de novo.");
    }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.erro || "Não foi possível falar com o servidor.");
    return j;
  }
  // busca (ou grava) e guarda a lista; devolve false se a conta mudou no meio
  async function atualizar(corpo) {
    const minha = conta;
    const j = await api(corpo);
    if (minha !== conta) return false;
    lista = j.favoritos;
    return true;
  }

  // ---------- no capítulo ----------
  // Envolve o texto de cada versículo em <span class="vs" data-v="N">. Um
  // versículo pode continuar em outro parágrafo (poesia); títulos ficam de fora.
  function envolver(raiz) {
    let verso = null;
    for (const bloco of raiz.children) {
      if (bloco.tagName !== "P" || bloco.matches(".d, .sp, .qa")) continue;
      for (const no of [...bloco.childNodes]) {
        if (no.nodeType === 1 && no.matches("sup.v")) verso = parseInt(no.id.slice(1), 10);
        if (!verso) continue;
        const span = document.createElement("span");
        span.className = "vs";
        span.dataset.v = verso;
        no.replaceWith(span);
        span.append(no);
      }
    }
  }

  const ehFavorito = (v) => !!lista && lista.some((f) => f.ref === `${capitulo.ref}.${v}`);

  function pintar() {
    for (const s of $("cap-texto").querySelectorAll(".vs")) {
      const v = Number(s.dataset.v);
      s.classList.toggle("fav", ehFavorito(v));
      s.classList.toggle("sel", selecao.has(v));
    }
    $("fav-barra").hidden = !selecao.size;
    if (!selecao.size) return;
    const todos = [...selecao].every(ehFavorito);
    $("fav-contagem").textContent = `${selecao.size} versículo${selecao.size > 1 ? "s" : ""}`;
    $("fav-salvar").innerHTML = todos ? `<i class="fa-solid fa-heart-crack"></i> Remover` : `<i class="fa-solid fa-heart"></i> Favoritar`;
  }

  function limparSelecao() {
    selecao.clear();
    $("fav-barra").hidden = true;
    for (const s of $("cap-texto").querySelectorAll(".vs.sel")) s.classList.remove("sel");
  }

  $("cap-texto").addEventListener("click", (e) => {
    if (e.target.closest("a")) return; // notas de rodapé
    const s = e.target.closest(".vs");
    if (!s || String(window.getSelection())) return; // quem está copiando um trecho
    const v = Number(s.dataset.v);
    if (!selecao.delete(v)) selecao.add(v);
    pintar();
  });
  $("fav-cancelar").addEventListener("click", limparSelecao);
  $("fav-salvar").addEventListener("click", async () => {
    const botao = $("fav-salvar");
    const versos = [...selecao].map(String);
    const tirar = [...selecao].every(ehFavorito);
    botao.disabled = true;
    try {
      const ok = await atualizar(tirar
        ? { acao: "desfavoritar", refs: versos.map((v) => `${capitulo.ref}.${v}`) }
        : { acao: "favoritar", chave: capitulo.chave, versos });
      if (ok) {
        limparSelecao();
        pintar();
        avisar(tirar ? "Removido dos favoritos." : "Salvo em Meus favoritos.");
      }
    } catch (e) {
      avisar(e.message);
    }
    botao.disabled = false;
  });

  // ---------- tela: meus favoritos ----------
  const referencia = (f) => {
    const r = window.Leitura.referencia(f.codigo, f.capitulo);
    return { ...r, texto: `${r.nome} ${f.capitulo}.${f.rotulo}` };
  };
  const paraEnviar = (f) => `"${f.texto}"\n${referencia(f).texto} (Nova Bíblia Viva)`;

  function desenhar() {
    for (const b of document.querySelectorAll("[data-ordem]")) b.classList.toggle("ativo", b.dataset.ordem === ordem);
    const itens = ordem === "recentes" ? [...lista].sort((a, b) => b.ms - a.ms) : lista;
    $("fav-lista").innerHTML = itens.length ? itens.map((f) => {
      const r = referencia(f);
      return `<article class="cartao fav-item" data-ref="${esc(f.ref)}">
        <h3>${esc(r.texto)}</h3>
        <blockquote>${esc(f.texto)}</blockquote>
        <div class="fav-acoes">
          ${r.chave ? `<a class="btn-texto" href="#capitulo/${esc(r.chave)}"><i class="fa-solid fa-book-open"></i> Abrir capítulo</a>` : ""}
          <button type="button" class="btn-texto" data-acao="copiar"><i class="fa-regular fa-copy"></i> Copiar</button>
          ${navigator.share ? `<button type="button" class="btn-texto" data-acao="enviar"><i class="fa-solid fa-share-nodes"></i> Compartilhar</button>` : ""}
          <button type="button" class="btn-texto" data-acao="remover"><i class="fa-solid fa-trash-can"></i> Remover</button>
        </div>
      </article>`;
    }).join("") + `<p class="credito"><a href="#creditos">Biblica® Open Nova Bíblia Viva™ · Biblica, Inc. · CC BY-SA 4.0</a></p>`
      : `<p class="suave centro-texto">Você ainda não tem favoritos. Abra um capítulo e toque num versículo.</p>`;
  }

  async function abrir() {
    if (!lista) $("fav-lista").innerHTML = `<p class="suave centro-texto">Carregando…</p>`;
    else desenhar();
    try {
      if (await atualizar()) desenhar();
    } catch (e) {
      if (!lista) $("fav-lista").innerHTML = `<p class="suave centro-texto">${esc(e.message)}</p>`;
    }
  }

  for (const b of document.querySelectorAll("[data-ordem]")) {
    b.addEventListener("click", () => { ordem = b.dataset.ordem; if (lista) desenhar(); });
  }
  $("fav-lista").addEventListener("click", async (e) => {
    const b = e.target.closest("button[data-acao]");
    if (!b) return;
    const ref = b.closest("[data-ref]").dataset.ref;
    const f = lista.find((x) => x.ref === ref);
    if (!f) return;
    try {
      if (b.dataset.acao === "copiar") {
        await navigator.clipboard.writeText(paraEnviar(f));
        avisar("Versículo copiado.");
      } else if (b.dataset.acao === "enviar") {
        await navigator.share({ text: paraEnviar(f) });
      } else if (confirm(`Remover ${referencia(f).texto} dos favoritos?`)) {
        if (await atualizar({ acao: "desfavoritar", refs: [ref] })) desenhar();
      }
    } catch (erro) {
      if (erro.name !== "AbortError") avisar(erro.message); // AbortError: desistiu de compartilhar
    }
  });

  window.Favoritos = {
    abrir,
    limparSelecao,
    noCapitulo(chave, ref) {
      capitulo = { chave, ref };
      selecao.clear();
      const texto = $("cap-texto").querySelector(".texto-biblico");
      if (texto) envolver(texto);
      pintar();
      if (!lista) atualizar().then((ok) => ok && pintar()).catch(() => {}); // sem os destaques, só isso
    },
    sair() {
      conta++;
      lista = null;
      capitulo = null;
      selecao.clear();
      $("fav-barra").hidden = true;
      $("fav-lista").innerHTML = "";
    },
  };
})();
