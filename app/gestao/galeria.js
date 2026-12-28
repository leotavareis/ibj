// Galeria: fotos e vídeos numa grade só, com seleção para excluir vários.
(function () {
  const $ = (id) => document.getElementById(id);
  const listaFotos = $("lista-fotos");
  const fotosTotal = $("fotos-total");
  const fotosAviso = $("fotos-aviso");
  const selTodos = $("sel-todos");
  const selExcluir = $("sel-excluir");
  const selecionados = new Set();
  let itensGaleria = [];

  function avisarFotos(texto) {
    fotosAviso.textContent = texto;
    fotosAviso.className = "small mb-3 text-danger";
    fotosAviso.hidden = !texto;
  }

  function atualizarSelecao() {
    const n = selecionados.size;
    selExcluir.disabled = !n;
    selExcluir.innerHTML = `<i class="fa-solid fa-trash me-2"></i>Excluir${n ? ` (${n})` : " selecionados"}`;
    selTodos.textContent = n && n === itensGaleria.length ? "Desmarcar todos" : "Marcar todos";
    selTodos.disabled = !itensGaleria.length;
    listaFotos.querySelectorAll("figure").forEach((fig) => {
      const marcado = selecionados.has(fig.dataset.id);
      fig.classList.toggle("adm-marcado", marcado);
      fig.querySelector(".adm-marca").setAttribute("aria-pressed", String(marcado));
    });
  }

  async function carregar() {
    avisarFotos("");
    try {
      renderFotos(await IBJ.api("/api/fotos"));
    } catch {
      avisarFotos("Não foi possível carregar a galeria.");
    }
  }
  window.carregarFotos = carregar; // usado pelo envio de fotos e vídeos (videos.js)

  function renderFotos(lista) {
    itensGaleria = lista;
    // tira da seleção o que não existe mais
    for (const id of [...selecionados]) if (!lista.some((x) => x.id === id)) selecionados.delete(id);
    const nFotos = lista.filter((x) => x.tipo !== "video").length;
    const nVideos = lista.length - nFotos;
    fotosTotal.textContent = `· ${nFotos} foto${nFotos === 1 ? "" : "s"}, ${nVideos} vídeo${nVideos === 1 ? "" : "s"}`;
    if (!lista.length) {
      listaFotos.innerHTML = '<p class="adm-vazio">A galeria está vazia.</p>';
      atualizarSelecao();
      return;
    }
    listaFotos.replaceChildren(...lista.map((item, i) => {
      const nome = item.tipo === "video" ? `vídeo ${i + 1}` : `foto ${i + 1}`;
      const fig = document.createElement("figure");
      fig.dataset.id = item.id;
      // o botão de marcar cobre a miniatura inteira: um toque marca/desmarca
      const marca = document.createElement("button");
      marca.type = "button";
      marca.className = "adm-marca";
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
      selo.className = "adm-selo";
      selo.innerHTML = item.tipo === "video" ? '<i class="fa-solid fa-video"></i>' : '<i class="fa-solid fa-image"></i>';
      const check = document.createElement("span");
      check.className = "adm-check";
      check.innerHTML = '<i class="fa-solid fa-check"></i>';
      marca.append(midia, selo, check);
      marca.addEventListener("click", () => {
        if (selecionados.has(item.id)) selecionados.delete(item.id);
        else selecionados.add(item.id);
        atualizarSelecao();
      });
      const centro = document.createElement("button");
      centro.type = "button";
      centro.className = "adm-foto-centro";
      centro.innerHTML = item.destaque ? '<i class="fa-solid fa-star me-1"></i>No centro' : "Centralizar";
      centro.setAttribute("aria-pressed", String(!!item.destaque));
      centro.setAttribute("aria-label", `Abrir a galeria em ${nome}`);
      centro.addEventListener("click", () => centralizar(item.id));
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

  async function centralizar(id) {
    travar(true);
    try {
      await IBJ.api("/api/fotos", { metodo: "POST", corpo: { id } });
      IBJ.toast("Item centralizado na galeria do site.");
    } catch (falha) {
      IBJ.toast(falha.message || "Não foi possível centralizar.", "erro");
    }
    await carregar();
    travar(false);
  }

  selExcluir.addEventListener("click", async () => {
    const ids = [...selecionados];
    if (!ids.length) return;
    const ok = await IBJ.confirmar({
      titulo: `Excluir ${ids.length} ${ids.length === 1 ? "item" : "itens"}?`,
      texto: "Saem do site na hora. Não dá para desfazer.",
      botao: "Excluir",
    });
    if (!ok) return;
    travar(true);
    try {
      // um pedido só: o servidor grava cada lista uma vez
      const { removidos } = await IBJ.api("/api/fotos", { metodo: "DELETE", corpo: { ids } });
      selecionados.clear();
      IBJ.toast(`${removidos} ${removidos === 1 ? "item excluído" : "itens excluídos"}.`);
    } catch (falha) {
      IBJ.toast(falha.message || "Não foi possível excluir.", "erro");
    }
    await carregar();
    travar(false);
  });

  IBJ.secoes.galeria = { carregar };
})();
