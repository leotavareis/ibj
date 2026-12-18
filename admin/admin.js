// Núcleo da área restrita: sessão, navegação entre seções, avisos e
// confirmações, login, primeiro acesso (troca da senha padrão) e "Minha conta".
// As seções (relatórios, agenda, galeria, usuários) ficam cada uma no seu
// arquivo e se registram em IBJ.secoes.
(function () {
  const $ = (id) => document.getElementById(id);
  const IBJ = (window.IBJ = { secoes: {}, usuario: null });
  // Em app.ibjardins.com.br/gestao o painel usa o login do App IBJ.
  const NO_APP = /^\/gestao\/?$/.test(location.pathname);
  IBJ.noApp = NO_APP;
  const PAINEL_NOVO = "https://app.ibjardins.com.br/gestao/";
  IBJ.pode = (permissao) => !!(IBJ.usuario && (IBJ.usuario.permissoes || []).includes(permissao));
  if (NO_APP) {
    document.title = "Gestão | App IBJ";
    $("lateral-sub").textContent = "Gestão";
    $("link-ver-site").href = "https://www.ibjardins.com.br";
  }

  // ---------- utilidades ----------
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

  // Chamada à API. 401 volta ao login; 403 de primeiro acesso abre a troca de senha.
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
    if (r.status === 401 && rota !== "/api/login") {
      if (NO_APP) location.replace("/?voltar=gestao#entrar");
      else mostrarEntrada("login");
      IBJ.toast("Sua sessão terminou. Entre de novo.", "aviso");
      throw new Error(j.erro || "Não autenticado.");
    }
    if (r.status === 403 && j.trocarSenha) {
      verificarSessao();
      throw new Error(j.erro);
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

  // ---------- regras de senha (lista que vai ficando verde) ----------
  const regras = {
    tamanho: (s) => s.length >= 8,
    letra: (s) => /[a-zA-Z]/.test(s),
    numero: (s) => /\d/.test(s),
  };
  IBJ.senhaValida = (s) => Object.values(regras).every((f) => f(s));
  document.querySelectorAll(".adm-regras").forEach((lista) => {
    const campo = $(lista.dataset.regrasDe);
    const confirma = $(lista.dataset.confirma);
    const atualizar = () => {
      lista.querySelectorAll("[data-regra]").forEach((li) => {
        const nome = li.dataset.regra;
        const ok = nome === "igual" ? !!campo.value && campo.value === confirma.value : regras[nome](campo.value);
        li.classList.toggle("ok", ok);
      });
    };
    campo.addEventListener("input", atualizar);
    confirma.addEventListener("input", atualizar);
  });

  document.querySelectorAll(".adm-ver-senha").forEach((b) => {
    b.addEventListener("click", () => {
      const campo = b.parentElement.querySelector("input");
      const ver = campo.type === "password";
      campo.type = ver ? "text" : "password";
      b.innerHTML = `<i class="fa-regular ${ver ? "fa-eye-slash" : "fa-eye"}"></i>`;
      b.setAttribute("aria-label", ver ? "Esconder senha" : "Mostrar senha");
    });
  });

  // ---------- telas ----------
  function esconderTudo() {
    $("tela-carregando").hidden = true;
    $("tela-entrada").hidden = true;
    $("tela-painel").hidden = true;
  }

  function mostrarEntrada(qual) {
    esconderTudo();
    $("tela-entrada").hidden = false;
    $("tela-login").hidden = qual !== "login";
    $("tela-troca").hidden = qual !== "troca";
    const foco = qual === "login" ? $("login-email") : $("troca-nova");
    setTimeout(() => foco.focus(), 50);
  }

  const NOMES_PAPEL = { admin: "Administrador", editor: "Editor", agenda: "Agenda" };
  IBJ.nomePapel = (u) => (u.dono ? "Administrador principal" : NOMES_PAPEL[u.papel] || u.papel);

  // O perfil de quem entrou pode ver este item? (data-permissao="agenda site": basta uma)
  function pode(el) {
    if (el.hasAttribute("data-so-app") && !NO_APP) return false;
    if (el.dataset.permissao) return el.dataset.permissao.split(" ").some(IBJ.pode);
    return true;
  }

  let carregadas = new Set();
  function mostrarPainel() {
    esconderTudo();
    const u = IBJ.usuario;
    document.querySelectorAll("[data-permissao], [data-so-app]").forEach((el) => {
      if (!el.classList.contains("adm-secao")) el.hidden = !pode(el);
    });
    $("eu-avatar").textContent = $("conta-avatar").textContent = IBJ.iniciais(u.nome);
    $("eu-nome").textContent = $("conta-nome").textContent = u.nome;
    $("eu-papel").textContent = $("conta-papel").textContent = u.nomePerfil;
    $("conta-email").textContent = u.email;
    $("conta-dono-aviso").hidden = !u.dono;
    $("conta-app-aviso").hidden = u.dono || u.origem !== "app";
    $("form-conta-senha").hidden = !!u.dono || u.origem === "app";
    $("tela-painel").hidden = false;
    carregadas = new Set();
    irPara(location.hash.slice(1));
  }

  function irPara(secao) {
    let alvo = secao ? document.querySelector(`.adm-secao#${CSS.escape(secao)}`) : null;
    // sem seção ou sem permissão: abre a primeira que o perfil pode ver
    if (!alvo || !pode(alvo)) alvo = [...document.querySelectorAll(".adm-secao")].find(pode);
    document.querySelectorAll(".adm-secao").forEach((s) => (s.hidden = s !== alvo));
    document.querySelectorAll(".adm-menu [data-secao]").forEach((a) => {
      const ativo = a.dataset.secao === alvo.id;
      a.classList.toggle("ativo", ativo);
      if (ativo) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
    $("titulo-secao").textContent = alvo.dataset.titulo;
    $("sub-secao").textContent = alvo.dataset.sub || "";
    document.title = `${alvo.dataset.titulo} | ${NO_APP ? "Gestão IBJ" : "Área Restrita IBJ"}`;
    if (location.hash !== `#${alvo.id}`) history.replaceState(null, "", `#${alvo.id}`);
    document.querySelectorAll(".modal.show").forEach((m) => bootstrap.Modal.getOrCreateInstance(m).hide());
    fecharMenu();
    window.scrollTo(0, 0);
    const modulo = IBJ.secoes[alvo.id];
    if (modulo && !carregadas.has(alvo.id)) {
      carregadas.add(alvo.id);
      modulo.carregar();
    }
  }

  window.addEventListener("hashchange", () => {
    if (!$("tela-painel").hidden) irPara(location.hash.slice(1));
  });

  // menu no celular
  const abrirMenu = $("abrir-menu");
  function fecharMenu() {
    document.body.classList.remove("menu-aberto");
    $("cortina").hidden = true;
    abrirMenu.setAttribute("aria-expanded", "false");
  }
  abrirMenu.addEventListener("click", () => {
    document.body.classList.add("menu-aberto");
    $("cortina").hidden = false;
    abrirMenu.setAttribute("aria-expanded", "true");
  });
  $("cortina").addEventListener("click", fecharMenu);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") fecharMenu();
  });

  async function verificarSessao() {
    try {
      const r = await fetch("/api/sessao", { credentials: "include", cache: "no-store" });
      const j = await r.json();
      // painel antigo desligado: todo mundo vai para o painel no app
      if (!NO_APP && j.painelDesligado) return location.replace(PAINEL_NOVO);
      if (!j.autenticado) return NO_APP ? location.replace("/?voltar=gestao#entrar") : mostrarEntrada("login");
      IBJ.usuario = j.usuario;
      // no app, quem não tem nenhuma permissão de gestão volta para o app
      if (NO_APP && !(j.usuario.permissoes || []).length) return location.replace("/");
      if (j.usuario.trocarSenha) {
        $("troca-nome").textContent = j.usuario.nome.split(" ")[0];
        return mostrarEntrada("troca");
      }
      mostrarPainel();
    } catch {
      mostrarEntrada("login");
    }
  }

  // ---------- login ----------
  $("form-login").addEventListener("submit", async (e) => {
    e.preventDefault();
    const erro = $("login-erro");
    const botao = $("login-botao");
    IBJ.mostrarErro(erro, "");
    const email = $("login-email").value.trim();
    const senha = $("login-senha").value;
    if (!email || !senha) return IBJ.mostrarErro(erro, "Informe o e-mail e a senha.");
    IBJ.ocupado(botao, true, "Entrando…");
    try {
      await IBJ.api("/api/login", { metodo: "POST", corpo: { email, senha } });
      $("form-login").reset();
      await verificarSessao();
    } catch (falha) {
      IBJ.mostrarErro(erro, falha.message);
      if (/App IBJ/.test(falha.message)) setTimeout(() => location.replace(PAINEL_NOVO), 2500);
    } finally {
      IBJ.ocupado(botao, false);
    }
  });

  // ---------- primeiro acesso ----------
  $("form-troca").addEventListener("submit", async (e) => {
    e.preventDefault();
    const erro = $("troca-erro");
    const botao = $("troca-botao");
    const nova = $("troca-nova").value;
    IBJ.mostrarErro(erro, "");
    if (!IBJ.senhaValida(nova)) return IBJ.mostrarErro(erro, "A nova senha ainda não atende às regras abaixo.");
    if (nova !== $("troca-confirma").value) return IBJ.mostrarErro(erro, "As duas senhas não são iguais.");
    IBJ.ocupado(botao, true);
    try {
      await IBJ.api("/api/senha", { metodo: "POST", corpo: { novaSenha: nova } });
      $("form-troca").reset();
      document.querySelectorAll(".adm-regras li").forEach((li) => li.classList.remove("ok"));
      await verificarSessao();
      IBJ.toast("Senha criada. Bem-vindo(a)!");
    } catch (falha) {
      IBJ.mostrarErro(erro, falha.message);
    } finally {
      IBJ.ocupado(botao, false);
    }
  });

  // ---------- minha conta ----------
  $("form-conta-senha").addEventListener("submit", async (e) => {
    e.preventDefault();
    const erro = $("conta-erro");
    const botao = $("conta-botao");
    const atual = $("conta-atual").value;
    const nova = $("conta-nova").value;
    IBJ.mostrarErro(erro, "");
    if (!atual) return IBJ.mostrarErro(erro, "Informe a senha atual.");
    if (!IBJ.senhaValida(nova)) return IBJ.mostrarErro(erro, "A nova senha ainda não atende às regras abaixo.");
    if (nova !== $("conta-confirma").value) return IBJ.mostrarErro(erro, "As duas senhas não são iguais.");
    IBJ.ocupado(botao, true);
    try {
      await IBJ.api("/api/senha", { metodo: "POST", corpo: { senhaAtual: atual, novaSenha: nova } });
      $("form-conta-senha").reset();
      document.querySelectorAll(".adm-regras li").forEach((li) => li.classList.remove("ok"));
      IBJ.toast("Senha alterada com sucesso.");
    } catch (falha) {
      IBJ.mostrarErro(erro, falha.message);
    } finally {
      IBJ.ocupado(botao, false);
    }
  });

  // ---------- sair ----------
  document.querySelectorAll('[data-acao="sair"]').forEach((b) =>
    b.addEventListener("click", async () => {
      if (NO_APP) {
        try {
          await fetch("/api/app", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: '{"acao":"sair"}' });
        } catch {}
        return location.replace("/");
      }
      try { await fetch("/api/logout", { method: "POST", credentials: "include" }); } catch {}
      IBJ.usuario = null;
      mostrarEntrada("login");
    })
  );

  // começa depois que os outros scripts registrarem as seções
  window.addEventListener("DOMContentLoaded", verificarSessao);
})();
