// Imagens da Hero: a principal (atrás da logo) e os slides que vêm depois dela.
(function () {
  const $ = (id) => document.getElementById(id);
  const LIMITE = 6;
  const ORIGINAL = "/img/hero-bg.webp"; // foto principal que já vem no site (css/style.css)
  const TAMANHO_MAX = 1.4 * 1024 * 1024; // um pouco abaixo do limite do servidor
  // Medidas recomendadas (as mesmas escritas na tela).
  const IDEAL = {
    computador: { l: 1920, a: 1080, nome: "computador" },
    celular: { l: 1080, a: 1920, nome: "celular" },
  };
  const SECOES = { "#agenda": "Agenda", "#oracao": "Pedido de oração", "#local": "Localização", "#momentos": "Momentos", "#igreja": "A Igreja" };

  const modal = new bootstrap.Modal($("modal-hero"));
  const form = $("form-hero");
  const erro = $("hero-erro");
  let slides = [];
  let principal = null; // null = a original
  let modoPrincipal = false; // a janela está aberta para a imagem principal
  let editando = null;
  let novas = {}; // { computador: base64, celular: base64 } escolhidas agora
  let tirarCelular = false;
  let lendo = 0; // imagens ainda sendo preparadas

  // ---------- imagem principal ----------
  function renderPrincipal() {
    const p = principal || { imagem: ORIGINAL };
    $("hero-principal").innerHTML = `
      <div class="adm-hero-item">
        <div class="adm-hero-minis">
          <img src="${IBJ.escapar(p.imagem)}" alt="Imagem principal para computador" class="adm-hero-mini">
          ${p.imagemCelular ? `<img src="${IBJ.escapar(p.imagemCelular)}" alt="Imagem principal para celular" class="adm-hero-mini adm-hero-mini-cel">` : ""}
        </div>
        <div class="adm-hero-info">
          <strong>${principal ? "Imagem escolhida por vocês" : "Foto original do site"}</strong>
          <span>Aparece atrás da logo, com os botões Nossa Agenda e Como Chegar.</span>
        </div>
        <div class="adm-hero-acoes adm-hero-acoes-texto">
          <button type="button" class="btn adm-btn-secundario" id="hero-principal-trocar"><i class="fa-regular fa-image me-2"></i>Trocar imagem</button>
          ${principal ? '<button type="button" class="btn btn-link adm-link-discreto" id="hero-principal-original">Voltar à original</button>' : ""}
        </div>
      </div>`;
  }

  $("hero-principal").addEventListener("click", async (e) => {
    if (e.target.closest("#hero-principal-trocar")) return abrir(principal, true);
    if (!e.target.closest("#hero-principal-original")) return;
    const ok = await IBJ.confirmar({ titulo: "Voltar à foto original?", texto: "A imagem principal que vocês escolheram será apagada. Não dá para desfazer.", botao: "Voltar à original" });
    if (!ok) return;
    try {
      await IBJ.api("/api/hero", { metodo: "DELETE", corpo: { principal: true } });
      IBJ.toast("A foto original voltou.");
    } catch (falha) {
      IBJ.toast(falha.message, "erro");
    }
    carregar();
  });

  // ---------- lista ----------
  function render() {
    renderPrincipal();
    $("hero-total").textContent = `· ${slides.length} de ${LIMITE}`;
    $("hero-nova").disabled = slides.length >= LIMITE;
    if (!slides.length) {
      $("lista-hero").innerHTML = '<p class="adm-vazio">Nenhuma imagem ainda. O site mostra só a imagem principal, com a logo.</p>';
      return;
    }
    const botao = (acao, icone, titulo, extra = "") =>
      `<button type="button" class="adm-btn-icone ${acao === "excluir" ? "adm-btn-icone-perigo" : ""}" data-hero-acao="${acao}" title="${titulo}" aria-label="${titulo}" ${extra}><i class="${icone}"></i></button>`;
    $("lista-hero").innerHTML = slides.map((s, i) => `
      <div class="adm-hero-item" data-id="${IBJ.escapar(s.id)}">
        <div class="adm-hero-minis">
          <img src="${IBJ.escapar(s.imagem)}" alt="Imagem para computador" class="adm-hero-mini">
          ${s.imagemCelular ? `<img src="${IBJ.escapar(s.imagemCelular)}" alt="Imagem para celular" class="adm-hero-mini adm-hero-mini-cel">` : ""}
        </div>
        <div class="adm-hero-info">
          <strong>${IBJ.escapar(s.titulo || "Sem título")}</strong>
          ${s.texto ? `<span>${IBJ.escapar(s.texto)}</span>` : ""}
          ${s.botao ? `<span><i class="fa-solid fa-link me-1"></i>${IBJ.escapar(s.botao)} → ${IBJ.escapar(SECOES[s.link] || s.link)}</span>` : ""}
          ${s.imagemCelular ? "" : '<span class="adm-hero-falta"><i class="fa-solid fa-mobile-screen me-1"></i>Sem imagem para celular: usa a do computador, cortada</span>'}
        </div>
        <div class="adm-hero-acoes">
          ${botao("subir", "fa-solid fa-arrow-up", "Mostrar antes", i === 0 ? "disabled" : "")}
          ${botao("descer", "fa-solid fa-arrow-down", "Mostrar depois", i === slides.length - 1 ? "disabled" : "")}
          ${botao("editar", "fa-regular fa-pen-to-square", "Editar")}
          ${botao("excluir", "fa-regular fa-trash-can", "Excluir")}
        </div>
      </div>`).join("");
  }

  async function carregar() {
    try {
      ({ principal, slides } = await IBJ.api("/api/hero"));
      render();
    } catch (falha) {
      $("lista-hero").innerHTML = '<p class="adm-vazio">Não foi possível carregar.</p>';
      IBJ.toast(falha.message, "erro");
    }
  }

  $("lista-hero").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-hero-acao]");
    if (!b) return;
    const s = slides.find((x) => x.id === b.closest(".adm-hero-item").dataset.id);
    if (!s) return;
    const acao = b.dataset.heroAcao;
    if (acao === "editar") return abrir(s);
    if (acao === "excluir") {
      const ok = await IBJ.confirmar({ titulo: "Excluir esta imagem?", texto: "Ela sai da abertura do site. Não dá para desfazer.", botao: "Excluir" });
      if (!ok) return;
    }
    $("lista-hero").querySelectorAll("button").forEach((x) => (x.disabled = true));
    try {
      if (acao === "excluir") {
        await IBJ.api("/api/hero", { metodo: "DELETE", corpo: { id: s.id } });
        IBJ.toast("Imagem excluída.");
      } else {
        await IBJ.api("/api/hero", { metodo: "PUT", corpo: { id: s.id, mover: acao === "subir" ? -1 : 1 } });
      }
    } catch (falha) {
      IBJ.toast(falha.message, "erro");
    }
    carregar();
  });

  // ---------- janela ----------
  function mostrarPrevia(qual, src) {
    const previa = $(`hero-previa-${qual}`);
    previa.classList.toggle("vazia", !src);
    const img = previa.querySelector("img");
    if (src) img.src = src;
    else img.removeAttribute("src");
    img.hidden = !src;
  }

  // Sem imagem própria, a prévia do celular mostra o corte da imagem do computador.
  function atualizarPrevias() {
    const atual = editando ? editando.imagem : modoPrincipal && ORIGINAL;
    const doComputador = novas.computador ? `data:image/jpeg;base64,${novas.computador}` : atual;
    const doCelular = novas.celular
      ? `data:image/jpeg;base64,${novas.celular}`
      : editando && !tirarCelular && editando.imagemCelular;
    mostrarPrevia("computador", doComputador);
    mostrarPrevia("celular", doCelular || doComputador);
    $("hero-corte").hidden = !!doCelular || !doComputador;
    $("hero-tirar-celular").hidden = !doCelular;
  }

  function atualizarTextos() {
    const t = { titulo: $("hero-titulo").value.trim(), texto: $("hero-texto").value.trim(), botao: $("hero-botao").value.trim() };
    form.querySelectorAll("[data-previa]").forEach((el) => {
      el.textContent = t[el.dataset.previa];
      el.hidden = !t[el.dataset.previa];
    });
    form.querySelectorAll(".adm-hero-previa").forEach((p) => p.classList.toggle("com-texto", !!(t.titulo || t.texto || t.botao)));
  }
  ["hero-titulo", "hero-texto", "hero-botao"].forEach((id) => $(id).addEventListener("input", atualizarTextos));

  const ajustarLink = () => ($("hero-url-bloco").hidden = $("hero-link").value !== "outro");
  $("hero-link").addEventListener("change", ajustarLink);

  function dica(qual, texto, ruim) {
    const el = $(`hero-dica-${qual}`);
    el.textContent = texto;
    el.className = `form-text ${ruim ? "adm-hero-atencao" : ""}`;
  }

  async function escolher(qual) {
    const campo = $(`hero-arquivo-${qual}`);
    const arquivo = campo.files[0];
    if (!arquivo) return;
    const ideal = IDEAL[qual];
    IBJ.mostrarErro(erro, "");
    lendo++;
    try {
      const { base64, largura, altura } = await IBJ.reduzirImagem(arquivo, 1920, TAMANHO_MAX);
      if (campo.files[0] !== arquivo) return; // já escolheu outra
      novas[qual] = base64;
      if (qual === "celular") tirarCelular = false;
      const medida = `Sua imagem: ${largura} × ${altura} px. `;
      const proporcao = largura / altura / (ideal.l / ideal.a);
      if (largura < ideal.l * 0.95 || altura < ideal.a * 0.95) dica(qual, `${medida}É menor que o recomendado e pode ficar sem nitidez.`, true);
      else if (proporcao > 1.15 || proporcao < 0.87) dica(qual, `${medida}O formato é diferente do recomendado: as bordas serão cortadas.`, true);
      else dica(qual, `${medida}Tamanho bom.`);
    } catch {
      campo.value = "";
      delete novas[qual];
      dica(qual, "");
      IBJ.mostrarErro(erro, `Não foi possível abrir "${arquivo.name}". Use uma imagem JPG, PNG ou WebP.`);
    } finally {
      lendo--;
      atualizarPrevias();
    }
  }
  ["computador", "celular"].forEach((q) => $(`hero-arquivo-${q}`).addEventListener("change", () => escolher(q)));

  $("hero-tirar-celular").addEventListener("click", () => {
    delete novas.celular;
    tirarCelular = true;
    $("hero-arquivo-celular").value = "";
    dica("celular", "");
    atualizarPrevias();
  });

  function abrir(s, ehPrincipal = false) {
    editando = s || null;
    modoPrincipal = ehPrincipal;
    novas = {};
    tirarCelular = false;
    form.reset();
    IBJ.mostrarErro(erro, "");
    dica("computador", "");
    dica("celular", "");
    $("modal-hero-titulo").textContent = ehPrincipal ? "Imagem principal" : s ? "Editar imagem da hero" : "Nova imagem da hero";
    // a principal não tem textos: a logo e os botões do site ficam na frente dela
    $("hero-campos").hidden = ehPrincipal;
    $("hero-aviso-principal").hidden = !ehPrincipal;
    if (s && !ehPrincipal) {
      $("hero-titulo").value = s.titulo || "";
      $("hero-texto").value = s.texto || "";
      $("hero-botao").value = s.botao || "";
      const conhecido = !s.link || SECOES[s.link];
      $("hero-link").value = conhecido ? s.link || "" : "outro";
      $("hero-url").value = conhecido ? "" : s.link;
    }
    ajustarLink();
    atualizarPrevias();
    atualizarTextos();
    modal.show();
  }
  $("hero-nova").addEventListener("click", () => abrir(null));

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    IBJ.mostrarErro(erro, "");
    if (lendo) return IBJ.mostrarErro(erro, "Aguarde a imagem terminar de carregar.");
    if (!editando && !novas.computador) return IBJ.mostrarErro(erro, "Escolha a imagem para computador.");
    if (modoPrincipal && !novas.computador && !novas.celular && !tirarCelular) return modal.hide(); // nada mudou
    let link = modoPrincipal ? "" : $("hero-link").value;
    if (link === "outro") {
      link = $("hero-url").value.trim();
      if (!link) return IBJ.mostrarErro(erro, "Escreva o endereço do link.");
      if (!/^(https?:\/\/|[#/])/i.test(link)) link = `https://${link}`;
    }
    const corpo = modoPrincipal ? { principal: true } : {
      titulo: $("hero-titulo").value.trim(),
      texto: $("hero-texto").value.trim(),
      botao: $("hero-botao").value.trim(),
      link,
    };
    if (novas.computador) corpo.imagem = novas.computador;
    if (novas.celular) corpo.imagemCelular = novas.celular;
    if (tirarCelular) corpo.removerCelular = true;
    if (editando && !modoPrincipal) corpo.id = editando.id;
    const b = $("hero-salvar");
    IBJ.ocupado(b, true, "Enviando…");
    try {
      await IBJ.api("/api/hero", { metodo: editando || modoPrincipal ? "PUT" : "POST", corpo });
      modal.hide();
      IBJ.toast(modoPrincipal ? "Imagem principal trocada." : editando ? "Alterações salvas." : "Imagem publicada na abertura do site.");
      carregar();
    } catch (falha) {
      IBJ.mostrarErro(erro, falha.message);
    } finally {
      IBJ.ocupado(b, false);
    }
  });

  IBJ.secoes.hero = { carregar };
})();
