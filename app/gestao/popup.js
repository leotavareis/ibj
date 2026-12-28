// Pop-up do site: um aviso sobre a página inicial. Fica na tela Galeria.
(function () {
  const $ = (id) => document.getElementById(id);
  const TAMANHO_MAX = 1.4 * 1024 * 1024; // um pouco abaixo do limite do servidor
  const modal = new bootstrap.Modal($("modal-popup"));
  const form = $("form-popup");
  const erro = $("popup-erro");
  let popup = null; // o que está salvo (ou null)
  let nova = null; // imagem escolhida agora (base64)
  let tirarImagem = false;
  let lendo = 0;

  function render() {
    $("popup-novo").hidden = !!popup;
    const caixa = $("popup-resumo");
    if (!popup) {
      caixa.innerHTML = '<p class="adm-vazio mb-0">Nenhum pop-up. O site abre normalmente.</p>';
      return;
    }
    const e = IBJ.escapar;
    caixa.innerHTML = `
      <div class="adm-hero-item">
        <div class="adm-hero-minis">
          ${popup.imagem ? `<img src="${e(popup.imagem)}" alt="Imagem do pop-up" class="adm-hero-mini" style="width:80px;height:100px">` : ""}
        </div>
        <div class="adm-hero-info">
          <span class="adm-etiqueta ${popup.ativo ? "adm-etiqueta-ok" : "adm-etiqueta-aviso"}">${popup.ativo ? "Aparecendo no site" : "Desligado"}</span>
          <strong>${e(popup.titulo || (popup.texto ? "Sem título" : "Só imagem"))}</strong>
          ${popup.texto ? `<span>${e(popup.texto)}</span>` : ""}
          ${popup.botao ? `<span><i class="fa-solid fa-link me-1"></i>${e(popup.botao)} → ${e(popup.link)}</span>` : ""}
        </div>
        <div class="adm-hero-acoes adm-hero-acoes-texto">
          <button type="button" class="btn adm-btn-secundario" data-popup-acao="editar"><i class="fa-regular fa-pen-to-square me-2"></i>Editar</button>
          <button type="button" class="btn adm-btn-secundario" data-popup-acao="alternar">${popup.ativo ? "Desligar" : "Ligar"}</button>
          <button type="button" class="btn adm-btn-perigo" data-popup-acao="excluir"><i class="fa-regular fa-trash-can me-2"></i>Excluir</button>
        </div>
      </div>`;
  }

  async function carregar() {
    try {
      ({ popup } = await IBJ.api("/api/popup?gestao=1"));
      render();
    } catch (falha) {
      $("popup-resumo").innerHTML = '<p class="adm-vazio mb-0">Não foi possível carregar.</p>';
      IBJ.toast(falha.message, "erro");
    }
  }

  $("popup-resumo").addEventListener("click", async (ev) => {
    const b = ev.target.closest("[data-popup-acao]");
    if (!b || !popup) return;
    const acao = b.dataset.popupAcao;
    if (acao === "editar") return abrir(popup);
    if (acao === "excluir") {
      const ok = await IBJ.confirmar({ titulo: "Excluir o pop-up?", texto: "Ele sai do site e a imagem é apagada. Não dá para desfazer.", botao: "Excluir" });
      if (!ok) return;
    }
    $("popup-resumo").querySelectorAll("button").forEach((x) => (x.disabled = true));
    try {
      if (acao === "excluir") {
        await IBJ.api("/api/popup", { metodo: "DELETE" });
        IBJ.toast("Pop-up excluído.");
      } else {
        await IBJ.api("/api/popup", { metodo: "POST", corpo: { ativo: !popup.ativo } });
        IBJ.toast(popup.ativo ? "Pop-up desligado." : "Pop-up ligado.");
      }
    } catch (falha) {
      IBJ.toast(falha.message, "erro");
    }
    carregar();
  });

  function atualizarPrevia() {
    const src = nova ? `data:image/jpeg;base64,${nova}` : popup && !tirarImagem && popup.imagem;
    $("popup-previa").hidden = !src;
    const img = $("popup-previa").querySelector("img");
    if (src) img.src = src;
    else img.removeAttribute("src");
    $("popup-tirar-imagem").hidden = !src;
  }

  $("popup-arquivo").addEventListener("change", async () => {
    const campo = $("popup-arquivo");
    const arquivo = campo.files[0];
    if (!arquivo) return;
    IBJ.mostrarErro(erro, "");
    lendo++;
    try {
      const { base64 } = await IBJ.reduzirImagem(arquivo, 1350, TAMANHO_MAX);
      if (campo.files[0] !== arquivo) return; // já escolheu outra
      nova = base64;
      tirarImagem = false;
    } catch {
      campo.value = "";
      nova = null;
      IBJ.mostrarErro(erro, `Não foi possível abrir "${arquivo.name}". Use uma imagem JPG, PNG ou WebP.`);
    } finally {
      lendo--;
      atualizarPrevia();
    }
  });

  $("popup-tirar-imagem").addEventListener("click", () => {
    nova = null;
    tirarImagem = true;
    $("popup-arquivo").value = "";
    atualizarPrevia();
  });

  function abrir(p) {
    nova = null;
    tirarImagem = false;
    form.reset();
    IBJ.mostrarErro(erro, "");
    $("modal-popup-titulo").textContent = p ? "Editar pop-up" : "Criar pop-up";
    $("popup-titulo").value = (p && p.titulo) || "";
    $("popup-texto").value = (p && p.texto) || "";
    $("popup-botao").value = (p && p.botao) || "";
    $("popup-link").value = (p && p.link) || "";
    $("popup-ativo").checked = p ? p.ativo : true;
    atualizarPrevia();
    modal.show();
  }
  $("popup-novo").addEventListener("click", () => abrir(null));

  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    IBJ.mostrarErro(erro, "");
    if (lendo) return IBJ.mostrarErro(erro, "Aguarde a imagem terminar de carregar.");
    let link = $("popup-link").value.trim();
    if (link && !/^(https?:\/\/|[#/])/i.test(link)) link = `https://${link}`;
    const corpo = {
      titulo: $("popup-titulo").value.trim(),
      texto: $("popup-texto").value.trim(),
      botao: $("popup-botao").value.trim(),
      link,
      ativo: $("popup-ativo").checked,
    };
    if (nova) corpo.imagem = nova;
    if (tirarImagem) corpo.removerImagem = true;
    const b = $("popup-salvar");
    IBJ.ocupado(b, true, "Salvando…");
    try {
      await IBJ.api("/api/popup", { metodo: "POST", corpo });
      modal.hide();
      IBJ.toast(popup ? "Pop-up atualizado." : "Pop-up criado.");
      carregar();
    } catch (falha) {
      IBJ.mostrarErro(erro, falha.message);
    } finally {
      IBJ.ocupado(b, false);
    }
  });

  // O pop-up fica na tela Galeria: carrega junto com ela.
  const galeria = IBJ.secoes.galeria;
  IBJ.secoes.galeria = {
    carregar() {
      galeria.carregar();
      carregar();
    },
  };
})();
