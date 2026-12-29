// Tema (claro, escuro ou automático) e convite para instalar o App IBJ no celular.
// O tema já é aplicado antes de a página aparecer por um trecho no <head> do index.html;
// aqui ficam os botões, a escolha em Minha conta e o "Instalar".
(function () {
  const $ = (id) => document.getElementById(id);
  const raiz = document.documentElement;
  const CHAVE_TEMA = "ibj-tema";
  const sistemaEscuro = window.matchMedia("(prefers-color-scheme: dark)");

  // ---------- tema ----------
  const escolha = () => { try { return localStorage.getItem(CHAVE_TEMA) || "claro"; } catch { return "claro"; } };
  function aplicar() {
    const e = escolha();
    const escuro = e === "escuro" || (e === "auto" && sistemaEscuro.matches);
    raiz.dataset.tema = escuro ? "escuro" : "claro";
    raiz.setAttribute("data-bs-theme", escuro ? "dark" : "light");
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = escuro ? "#18201c" : "#0F8A3C";
    document.querySelectorAll('input[name="tema"]').forEach((r) => (r.checked = r.value === e));
    document.querySelectorAll("[data-alternar-tema]").forEach((b) => {
      b.innerHTML = `<i class="fa-solid ${escuro ? "fa-sun" : "fa-moon"}"></i>`;
      b.setAttribute("aria-label", escuro ? "Usar tema claro" : "Usar tema escuro");
      b.title = escuro ? "Tema claro" : "Tema escuro";
    });
  }
  function escolher(valor) {
    try { localStorage.setItem(CHAVE_TEMA, valor); } catch {}
    aplicar();
  }
  document.querySelectorAll('input[name="tema"]').forEach((r) => r.addEventListener("change", () => escolher(r.value)));
  document.querySelectorAll("[data-alternar-tema]").forEach((b) =>
    b.addEventListener("click", () => escolher(raiz.dataset.tema === "escuro" ? "claro" : "escuro"))
  );
  sistemaEscuro.addEventListener("change", () => { if (escolha() === "auto") aplicar(); });
  aplicar();

  // ---------- tamanho da letra (o app inteiro) ----------
  const CHAVE_LETRA = "ibj-letra-app";
  const letras = document.querySelectorAll('input[name="letra-app"]');
  function aplicarLetra(valor) {
    if (valor === "grande" || valor === "maior") raiz.dataset.letra = valor;
    else delete raiz.dataset.letra;
    letras.forEach((r) => (r.checked = r.value === (raiz.dataset.letra || "normal")));
  }
  letras.forEach((r) => r.addEventListener("change", () => {
    try { localStorage.setItem(CHAVE_LETRA, r.value); } catch {}
    aplicarLetra(r.value);
    r.closest(".opcoes").scrollIntoView({ block: "center" }); // a página cresce: mantém a escolha à vista
  }));
  aplicarLetra(raiz.dataset.letra);

  // ---------- instalar o app ----------
  const instalado = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const ehIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const ehCelular = window.matchMedia("(max-width: 900px)").matches;
  const CHAVE_FECHADO = "ibj-instalar-app-fechado-em";
  const DIAS_ESPERA = 14;
  let pedido = null; // evento do Chrome/Edge/Android para abrir a instalação

  const cartao = $("instalar-cartao");
  const aviso = $("instalar-aviso");
  const DICA_MENU = 'No menu <i class="fa-solid fa-ellipsis-vertical"></i> do navegador, toque em <strong>Instalar app</strong> ou <strong>Adicionar à tela inicial</strong>.';
  const DICA_IOS = 'No Safari, toque em <i class="fa-solid fa-arrow-up-from-bracket"></i> <strong>Compartilhar</strong> e depois em <strong>Adicionar à Tela de Início</strong>.';

  function fechadoHaPouco() {
    try { return Date.now() - Number(localStorage.getItem(CHAVE_FECHADO) || 0) < DIAS_ESPERA * 864e5; } catch { return false; }
  }
  function atualizar() {
    // o cartão em Minha conta aparece sempre que o app ainda não está instalado
    cartao.hidden = instalado();
    const pode = !instalado() && (pedido || ehIOS);
    document.querySelectorAll("[data-instalar-botao]").forEach((b) => (b.hidden = !pedido));
    document.querySelectorAll("[data-instalar-dica]").forEach((d) => {
      d.innerHTML = pedido ? "Abra o app direto da tela do celular, como os outros aplicativos." : ehIOS ? DICA_IOS : DICA_MENU;
    });
    // aviso que sobe no celular: só dentro do app (logado), e não insiste se a pessoa fechou
    const logado = document.body.dataset.modo === "sistema";
    aviso.hidden = !(pode && ehCelular && logado && !fechadoHaPouco());
  }
  async function instalar() {
    if (!pedido) return;
    pedido.prompt();
    try { await pedido.userChoice; } catch {}
    pedido = null;
    atualizar();
  }
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    pedido = e;
    atualizar();
  });
  window.addEventListener("appinstalled", () => { pedido = null; atualizar(); });
  document.querySelectorAll("[data-instalar-botao]").forEach((b) => b.addEventListener("click", instalar));
  $("instalar-fechar").addEventListener("click", () => {
    try { localStorage.setItem(CHAVE_FECHADO, String(Date.now())); } catch {}
    aviso.hidden = true;
  });
  // o app troca de tela pelo endereço; ao entrar, o aviso pode aparecer
  new MutationObserver(atualizar).observe(document.body, { attributes: true, attributeFilter: ["data-modo"] });
  atualizar();
})();
