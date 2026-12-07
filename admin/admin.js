(function () {
  const telaLogin = document.getElementById("tela-login");
  const telaPainel = document.getElementById("tela-painel");
  const formLogin = document.getElementById("form-login");
  const loginErro = document.getElementById("login-erro");
  const loginBotao = document.getElementById("login-botao");
  const botaoSair = document.getElementById("botao-sair");
  const formEvento = document.getElementById("form-evento");
  const eventoErro = document.getElementById("evento-erro");
  const eventoSucesso = document.getElementById("evento-sucesso");
  const eventoBotao = document.getElementById("evento-botao");
  const listaEventos = document.getElementById("lista-eventos");

  function mostrarPainel() {
    telaLogin.hidden = true;
    telaPainel.hidden = false;
    carregarEventos();
    carregarFotos();
    window.carregarRelatorios();
  }

  function mostrarLogin() {
    telaPainel.hidden = true;
    telaLogin.hidden = false;
  }

  async function verificarSessao() {
    try {
      const r = await fetch("/api/sessao", { credentials: "include" });
      const j = await r.json();
      if (j.autenticado) mostrarPainel();
      else mostrarLogin();
    } catch {
      mostrarLogin();
    }
  }

  formLogin.addEventListener("submit", async (e) => {
    e.preventDefault();
    loginErro.hidden = true;
    loginBotao.disabled = true;
    try {
      const email = document.getElementById("login-email").value.trim();
      const senha = document.getElementById("login-senha").value;
      const r = await fetch("/api/login", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, senha }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        loginErro.textContent = j.erro || "Não foi possível entrar.";
        loginErro.hidden = false;
        return;
      }
      formLogin.reset();
      mostrarPainel();
    } catch {
      loginErro.textContent = "Falha de conexão. Tente novamente.";
      loginErro.hidden = false;
    } finally {
      loginBotao.disabled = false;
    }
  });

  botaoSair.addEventListener("click", async () => {
    try { await fetch("/api/logout", { method: "POST", credentials: "include" }); } catch {}
    mostrarLogin();
  });

  function formatarDataCurta(iso) {
    const [ano, mes, dia] = iso.split("-");
    const data = new Date(Number(ano), Number(mes) - 1, Number(dia));
    const mesCurto = data.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "");
    return { dia, mesCurto };
  }

  function renderEventos(lista) {
    if (!lista.length) {
      listaEventos.innerHTML = '<p class="ibj-texto" style="font-size:.95rem;">Nenhum evento especial cadastrado ainda.</p>';
      return;
    }
    listaEventos.innerHTML = lista
      .map((e) => {
        const { dia, mesCurto } = formatarDataCurta(e.data);
        return `<div class="ibj-ev-item" data-id="${e.id}">
          <div class="ibj-ev-data"><b>${dia}</b><small>${mesCurto}</small></div>
          <div class="ibj-ev-info"><strong>${escaparHTML(e.titulo)}</strong><span>${escaparHTML(e.hora)}${e.local ? " · " + escaparHTML(e.local) : ""}</span></div>
          <button type="button" class="ibj-ev-apagar" title="Remover" aria-label="Remover ${escaparHTML(e.titulo)}"><i class="fa-solid fa-trash"></i></button>
        </div>`;
      })
      .join("");

    listaEventos.querySelectorAll(".ibj-ev-apagar").forEach((botao) => {
      botao.addEventListener("click", async () => {
        const item = botao.closest(".ibj-ev-item");
        const id = item.dataset.id;
        if (!confirm("Remover este evento da agenda?")) return;
        botao.disabled = true;
        try {
          await fetch("/api/eventos", {
            method: "DELETE",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id }),
          });
          carregarEventos();
        } catch {
          alert("Não foi possível remover. Tente novamente.");
          botao.disabled = false;
        }
      });
    });
  }

  function escaparHTML(texto) {
    const div = document.createElement("div");
    div.textContent = texto == null ? "" : String(texto);
    return div.innerHTML;
  }

  async function carregarEventos() {
    try {
      const r = await fetch("/api/eventos", { credentials: "include", cache: "no-store" });
      if (!r.ok) throw new Error("Falha ao ler eventos");
      const lista = await r.json();
      renderEventos(Array.isArray(lista) ? lista : []);
    } catch {
      listaEventos.innerHTML = '<p class="text-danger" style="font-size:.95rem;">Não foi possível carregar os eventos.</p>';
    }
  }

  formEvento.addEventListener("submit", async (e) => {
    e.preventDefault();
    eventoErro.hidden = true;
    eventoSucesso.hidden = true;
    eventoBotao.disabled = true;
    try {
      const corpo = {
        data: document.getElementById("ev-data").value,
        hora: document.getElementById("ev-hora").value.trim(),
        titulo: document.getElementById("ev-titulo").value.trim(),
        local: document.getElementById("ev-local").value.trim(),
      };
      const r = await fetch("/api/eventos", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(corpo),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        eventoErro.textContent = j.erro || "Não foi possível adicionar o evento.";
        eventoErro.hidden = false;
        return;
      }
      formEvento.reset();
      eventoSucesso.textContent = "Evento adicionado com sucesso!";
      eventoSucesso.hidden = false;
      setTimeout(() => { eventoSucesso.hidden = true; }, 3000);
      carregarEventos();
    } catch {
      eventoErro.textContent = "Falha de conexão. Tente novamente.";
      eventoErro.hidden = false;
    } finally {
      eventoBotao.disabled = false;
    }
  });

  // Galeria: fotos e vídeos numa grade só, com seleção para excluir vários.
  const listaFotos = document.getElementById("lista-fotos");
  const fotosTotal = document.getElementById("fotos-total");
  const fotosAviso = document.getElementById("fotos-aviso");
  const selTodos = document.getElementById("sel-todos");
  const selExcluir = document.getElementById("sel-excluir");
  const selecionados = new Set();
  let itensGaleria = [];

  function avisarFotos(texto, ok) {
    fotosAviso.textContent = texto;
    fotosAviso.className = "small mb-3 " + (ok ? "text-success" : "text-danger");
    fotosAviso.hidden = !texto;
  }

  function atualizarSelecao() {
    const n = selecionados.size;
    selExcluir.disabled = !n;
    selExcluir.innerHTML = `<i class="fa-solid fa-trash me-2"></i>Excluir selecionados${n ? ` (${n})` : ""}`;
    selTodos.textContent = n && n === itensGaleria.length ? "Desmarcar todos" : "Marcar todos";
    selTodos.disabled = !itensGaleria.length;
    listaFotos.querySelectorAll("figure").forEach((fig) => {
      const marcado = selecionados.has(fig.dataset.id);
      fig.classList.toggle("ibj-marcado", marcado);
      fig.querySelector(".ibj-marca").setAttribute("aria-pressed", String(marcado));
    });
  }

  async function carregarFotos() {
    try {
      const r = await fetch("/api/fotos", { credentials: "include" });
      if (!r.ok) throw new Error();
      renderFotos(await r.json());
    } catch {
      avisarFotos("Não foi possível carregar a galeria.");
    }
  }
  window.carregarFotos = carregarFotos;

  function renderFotos(lista) {
    itensGaleria = lista;
    // tira da seleção o que não existe mais
    for (const id of [...selecionados]) if (!lista.some((x) => x.id === id)) selecionados.delete(id);
    const nFotos = lista.filter((x) => x.tipo !== "video").length;
    fotosTotal.textContent = `(${nFotos} foto${nFotos === 1 ? "" : "s"}, ${lista.length - nFotos} vídeo${lista.length - nFotos === 1 ? "" : "s"})`;
    listaFotos.replaceChildren(...lista.map((item, i) => {
      const nome = item.tipo === "video" ? `vídeo ${i + 1}` : `foto ${i + 1}`;
      const fig = document.createElement("figure");
      fig.dataset.id = item.id;
      // o botão de marcar cobre a miniatura inteira: um toque marca/desmarca
      const marca = document.createElement("button");
      marca.type = "button";
      marca.className = "ibj-marca";
      marca.setAttribute("aria-label", `Marcar ${nome}`);
      let midia;
      if (item.tipo === "video") {
        midia = document.createElement("video");
        midia.src = item.url + "#t=0.5";
        midia.preload = "metadata";
        midia.muted = true;
        midia.playsInline = true;
      } else {
        midia = document.createElement("img");
        midia.src = item.url;
        midia.alt = "";
        midia.loading = "lazy";
      }
      const selo = document.createElement("span");
      selo.className = "ibj-selo";
      selo.innerHTML = item.tipo === "video" ? '<i class="fa-solid fa-video"></i>' : '<i class="fa-solid fa-image"></i>';
      const check = document.createElement("span");
      check.className = "ibj-check";
      check.innerHTML = '<i class="fa-solid fa-check"></i>';
      marca.append(midia, selo, check);
      marca.addEventListener("click", () => {
        if (selecionados.has(item.id)) selecionados.delete(item.id);
        else selecionados.add(item.id);
        atualizarSelecao();
      });
      const centro = document.createElement("button");
      centro.type = "button";
      centro.className = "ibj-foto-centro";
      centro.textContent = item.destaque ? "No centro" : "Centralizar";
      centro.setAttribute("aria-pressed", String(!!item.destaque));
      centro.setAttribute("aria-label", `Abrir a galeria em ${nome}`);
      centro.addEventListener("click", () => centralizarFoto(item.id));
      fig.append(marca, centro);
      return fig;
    }));
    atualizarSelecao();
  }

  selTodos.addEventListener("click", () => {
    if (selecionados.size === itensGaleria.length) selecionados.clear();
    else itensGaleria.forEach((x) => selecionados.add(x.id));
    atualizarSelecao();
  });

  function travar(sim) {
    listaFotos.querySelectorAll("button").forEach((b) => (b.disabled = sim));
    selTodos.disabled = sim;
    selExcluir.disabled = sim || !selecionados.size;
  }

  async function centralizarFoto(id) {
    avisarFotos("");
    travar(true);
    try {
      const r = await fetch("/api/fotos", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (r.status === 401) return mostrarLogin();
      if (!r.ok) throw new Error();
      await carregarFotos();
    } catch {
      avisarFotos("Não foi possível centralizar. Tente novamente.");
      travar(false);
    }
  }

  selExcluir.addEventListener("click", async () => {
    const ids = [...selecionados];
    if (!ids.length) return;
    if (!confirm(`Excluir ${ids.length} ${ids.length === 1 ? "item" : "itens"} do site? Não dá para desfazer.`)) return;
    avisarFotos("");
    travar(true);
    try {
      // um pedido só: o servidor grava cada lista uma vez
      const r = await fetch("/api/fotos", {
        method: "DELETE",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      if (r.status === 401) return mostrarLogin();
      if (!r.ok) throw new Error();
      const { removidos } = await r.json();
      selecionados.clear();
      avisarFotos(`${removidos} ${removidos === 1 ? "item excluído" : "itens excluídos"}.`, true);
    } catch {
      avisarFotos("Não foi possível excluir. Tente novamente.");
    }
    await carregarFotos();
    travar(false);
  });

  verificarSessao();
})();
