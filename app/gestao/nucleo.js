// Gestão dentro do App IBJ: ferramentas comuns aos módulos (agenda, galeria,
// hero, relatórios, pessoas e acessos, auditoria). Cada módulo fica no seu
// arquivo e se registra em IBJ.secoes; o app.js chama IBJ.abrir(tela) ao
// mostrar uma tela de gestão e IBJ.entrar(usuario) depois do login.
// As permissões valem de verdade no servidor (api/_lib/acesso.js); aqui só
// escondem o que o perfil não usa.
(function () {
  const $ = (id) => document.getElementById(id);
  const IBJ = (window.IBJ = { secoes: {}, usuario: null, noApp: true });

  IBJ.pode = (permissao) => !!(IBJ.usuario && (IBJ.usuario.permissoes || []).includes(permissao));
  // data-permissao="agenda site": basta uma
  IBJ.podeVer = (el) => !el.dataset.permissao || el.dataset.permissao.split(" ").some(IBJ.pode);

  IBJ.escapar = (texto) => {
    const div = document.createElement("div");
    div.textContent = texto == null ? "" : String(texto);
    return div.innerHTML;
  };

  IBJ.iniciais = (nome) =>
    String(nome || "?").trim().split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join("") || "?";

  IBJ.mostrarErro = (el, texto) => {
    el.textContent = texto || "";
    el.hidden = !texto;
  };

  // Chamada à API. 401 (sessão acabou) volta para o login do app.
  IBJ.api = async (rota, { metodo = "GET", corpo } = {}) => {
    let r;
    try {
      r = await fetch(rota, {
        method: metodo,
        credentials: "include",
        cache: "no-store",
        headers: corpo ? { "Content-Type": "application/json" } : undefined,
        body: corpo ? JSON.stringify(corpo) : undefined,
      });
    } catch {
      throw new Error("Falha de conexão. Confira a internet e tente de novo.");
    }
    const j = await r.json().catch(() => ({}));
    if (r.status === 401) {
      IBJ.toast("Sua sessão terminou. Entre de novo.", "aviso");
      setTimeout(() => { location.hash = "entrar"; location.reload(); }, 1500);
      throw new Error(j.erro || "Não autenticado.");
    }
    if (!r.ok) throw new Error(j.erro || "Algo deu errado. Tente novamente.");
    return j;
  };

  IBJ.toast = (texto, tipo = "ok") => {
    const icones = { ok: "fa-circle-check", erro: "fa-circle-exclamation", aviso: "fa-circle-info" };
    const el = document.createElement("div");
    el.className = `adm-toast adm-toast-${tipo}`;
    el.setAttribute("role", tipo === "erro" ? "alert" : "status");
    el.innerHTML = `<i class="fa-solid ${icones[tipo] || icones.ok}"></i><span></span>`;
    el.querySelector("span").textContent = texto;
    $("toasts").append(el);
    setTimeout(() => el.classList.add("saindo"), 3800);
    setTimeout(() => el.remove(), 4200);
  };

  // Confirmação numa janela (no lugar do confirm() do navegador). Devolve true/false.
  const modalConfirmar = new bootstrap.Modal($("modal-confirmar"));
  let respostaConfirmar = null;
  IBJ.confirmar = ({ titulo, texto = "", botao = "Confirmar", perigo = true, icone }) =>
    new Promise((resolve) => {
      $("confirmar-titulo").textContent = titulo;
      $("confirmar-texto").textContent = texto;
      const ok = $("confirmar-ok");
      ok.textContent = botao;
      ok.className = `btn ${perigo ? "adm-btn-perigo" : "adm-btn-primario"}`;
      const selo = $("confirmar-icone");
      selo.className = `adm-selo-icone ${perigo ? "adm-selo-perigo" : ""}`;
      selo.innerHTML = `<i class="fa-solid ${icone || (perigo ? "fa-triangle-exclamation" : "fa-circle-question")}"></i>`;
      respostaConfirmar = resolve;
      modalConfirmar.show();
    });
  $("confirmar-ok").addEventListener("click", () => {
    const r = respostaConfirmar;
    respostaConfirmar = null;
    modalConfirmar.hide();
    if (r) r(true);
  });
  $("modal-confirmar").addEventListener("hidden.bs.modal", () => {
    if (respostaConfirmar) respostaConfirmar(false);
    respostaConfirmar = null;
  });

  // Reduz uma imagem no navegador e devolve o JPEG em base64, com a medida original.
  // O navegador já aplica a rotação da câmera. tamanhoMax (bytes) baixa a qualidade se preciso.
  IBJ.reduzirImagem = async (arquivo, ladoMax, tamanhoMax = Infinity) => {
    const url = URL.createObjectURL(arquivo);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const largura = img.naturalWidth;
      const altura = img.naturalHeight;
      const escala = Math.min(1, ladoMax / Math.max(largura, altura));
      const tela = document.createElement("canvas");
      tela.width = Math.max(1, Math.round(largura * escala));
      tela.height = Math.max(1, Math.round(altura * escala));
      const ctx = tela.getContext("2d");
      ctx.fillStyle = "#fff"; // fundo branco para PNG transparente
      ctx.fillRect(0, 0, tela.width, tela.height);
      ctx.drawImage(img, 0, 0, tela.width, tela.height);
      let base64;
      for (const qualidade of [0.85, 0.75, 0.6, 0.45]) {
        base64 = tela.toDataURL("image/jpeg", qualidade).split(",")[1];
        if (base64.length * 0.75 <= tamanhoMax) break;
      }
      return { base64, largura, altura };
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  // Botão "carregando" padrão
  IBJ.ocupado = (botao, sim, texto) => {
    if (sim) {
      botao.dataset.original = botao.innerHTML;
      botao.innerHTML = `<span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>${texto || "Salvando…"}`;
      botao.disabled = true;
    } else {
      if (botao.dataset.original) botao.innerHTML = botao.dataset.original;
      botao.disabled = false;
    }
  };

  // ---------- ligação com o app ----------
  let carregadas = new Set();

  // Depois do login: quem é e o que pode. Esconde o que o perfil não usa.
  IBJ.entrar = (usuario) => {
    IBJ.usuario = usuario;
    carregadas = new Set();
    document.querySelectorAll("[data-permissao]").forEach((el) => {
      if (!el.matches("[data-tela]")) el.hidden = !IBJ.podeVer(el);
    });
  };
  IBJ.sair = () => {
    const tinha = carregadas.size > 0;
    IBJ.usuario = null;
    carregadas = new Set();
    return tinha; // se algum módulo já carregou dados, o app recarrega a página
  };

  // O app mostrou a tela: fecha janelas abertas e carrega o módulo na primeira vez.
  IBJ.abrir = (tela) => {
    document.querySelectorAll("#gestao-janelas .modal.show").forEach((m) => bootstrap.Modal.getOrCreateInstance(m).hide());
    const modulo = IBJ.secoes[tela];
    if (modulo && !carregadas.has(tela)) {
      carregadas.add(tela);
      modulo.carregar();
    }
  };
})();
