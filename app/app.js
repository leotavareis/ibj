// App IBJ: cadastro, login e tela inicial do membro.
(function () {
  const $ = (id) => document.getElementById(id);
  const VINCULOS = { membro: "Membro", congregado: "Congregado", visitante: "Visitante" };
  const INICIO_CAMPANHA = new Date("2027-01-01T00:00:00-03:00");
  let membro = null;

  // ---------- utilidades ----------
  async function api(corpo) {
    let r;
    try {
      r = await fetch("/api/app", {
        method: corpo ? "POST" : "GET",
        credentials: "include",
        headers: corpo ? { "Content-Type": "application/json" } : undefined,
        body: corpo ? JSON.stringify(corpo) : undefined,
      });
    } catch {
      throw new Error("Sem conexão. Confira a internet e tente de novo.");
    }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.erro || "Algo deu errado. Tente novamente.");
    return j;
  }
  const lerEu = () => fetch("/api/app?acao=eu", { credentials: "include" }).then((r) => r.json());

  function aviso(texto) {
    const el = $("aviso");
    el.textContent = texto;
    el.hidden = false;
    clearTimeout(aviso.t);
    aviso.t = setTimeout(() => (el.hidden = true), 3500);
  }

  function erroDe(form, texto) {
    const el = form.querySelector(".erro");
    el.textContent = texto || "";
    el.hidden = !texto;
    if (texto) el.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  async function ocupado(form, fn) {
    const b = form.querySelector('button[type="submit"]');
    const original = b.textContent;
    b.disabled = true;
    b.textContent = "Aguarde…";
    erroDe(form, "");
    try { await fn(); } catch (f) { erroDe(form, f.message); } finally { b.disabled = false; b.textContent = original; }
  }

  // (84) 99999-9999 enquanto digita
  function mascaraTelefone(input) {
    input.addEventListener("input", () => {
      let d = input.value.replace(/\D/g, "");
      if (d.length > 11 && d.startsWith("55")) d = d.slice(2);
      d = d.slice(0, 11);
      let v = d;
      if (d.length > 2) v = `(${d.slice(0, 2)}) ${d.slice(2)}`;
      if (d.length > 7) v = `(${d.slice(0, 2)}) ${d.slice(2, d.length === 11 ? 7 : 6)}-${d.slice(d.length === 11 ? 7 : 6)}`;
      input.value = v;
    });
  }
  mascaraTelefone($("cad-telefone"));
  mascaraTelefone($("per-telefone"));

  document.querySelectorAll(".ver-senha").forEach((b) =>
    b.addEventListener("click", () => {
      const i = b.previousElementSibling;
      const ver = i.type === "password";
      i.type = ver ? "text" : "password";
      b.innerHTML = `<i class="fa-regular ${ver ? "fa-eye-slash" : "fa-eye"}"></i>`;
      b.setAttribute("aria-label", ver ? "Esconder senha" : "Mostrar senha");
    })
  );

  // ---------- telas ----------
  function mostrar(tela) {
    document.querySelectorAll("[data-tela]").forEach((s) => (s.hidden = s.dataset.tela !== tela));
    window.scrollTo(0, 0);
    if (tela === "inicio") renderInicio();
  }
  document.querySelectorAll("[data-ir]").forEach((b) => b.addEventListener("click", () => mostrar(b.dataset.ir)));

  // Tela pedida pelo endereço: /cadastro (QR Code) ou #cadastro / #entrar
  const telaDoEndereco = () =>
    location.hash === "#cadastro" || /\/cadastro\/?$/.test(location.pathname) ? "cadastro" : "entrar";
  window.addEventListener("hashchange", () => { if (!membro) mostrar(telaDoEndereco()); });

  function entrou(m, trocarSenha) {
    membro = m;
    history.replaceState(null, "", location.pathname.replace(/cadastro\/?$/, ""));
    mostrar(trocarSenha ? "nova-senha" : "inicio");
  }

  // ---------- entrar ----------
  $("form-entrar").addEventListener("submit", (e) => {
    e.preventDefault();
    const form = e.target;
    ocupado(form, async () => {
      const login = $("entrar-login").value.trim();
      const senha = $("entrar-senha").value;
      if (!login || !senha) throw new Error("Preencha o e-mail (ou telefone) e a senha.");
      const r = await api({ acao: "entrar", login, senha });
      entrou(r.membro, r.trocarSenha);
    });
  });

  // ---------- cadastro ----------
  $("form-cadastro").addEventListener("submit", (e) => {
    e.preventDefault();
    const form = e.target;
    ocupado(form, async () => {
      const vinculo = (form.querySelector('input[name="vinculo"]:checked') || {}).value;
      const dados = {
        acao: "cadastro",
        nome: $("cad-nome").value.trim(),
        telefone: $("cad-telefone").value,
        email: $("cad-email").value.trim(),
        vinculo,
        nascimento: $("cad-nascimento").value,
        senha: $("cad-senha").value,
        aceite: $("cad-aceite").checked,
      };
      if (!dados.nome.includes(" ")) throw new Error("Informe seu nome e sobrenome.");
      if (dados.telefone.replace(/\D/g, "").length < 10) throw new Error("Informe o telefone com DDD.");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(dados.email)) throw new Error("Informe um e-mail válido.");
      if (!vinculo) throw new Error("Diga se você é membro, congregado ou visitante.");
      if (dados.senha.length < 6) throw new Error("A senha precisa ter pelo menos 6 caracteres.");
      if (!dados.aceite) throw new Error("Marque a autorização de uso dos dados para concluir.");
      const r = await api(dados);
      entrou(r.membro);
      aviso("Cadastro feito! Bem-vindo(a) 🎉");
    });
  });

  // ---------- nova senha ----------
  $("form-nova-senha").addEventListener("submit", (e) => {
    e.preventDefault();
    ocupado(e.target, async () => {
      const nova = $("nova-senha").value;
      if (nova.length < 6) throw new Error("A senha precisa ter pelo menos 6 caracteres.");
      await api({ acao: "senha", nova });
      mostrar("inicio");
      aviso("Senha salva.");
    });
  });

  // ---------- início ----------
  function renderInicio() {
    $("ola-nome").textContent = membro.nome.split(" ")[0];
    const linhas = [
      ["Nome", membro.nome],
      ["Telefone", membro.telefone],
      ["E-mail", membro.email],
      ["Vínculo", VINCULOS[membro.vinculo]],
      ["Nascimento", membro.nascimento ? membro.nascimento.split("-").reverse().join("/") : "não informado"],
    ];
    const dl = $("meus-dados");
    dl.innerHTML = "";
    for (const [k, v] of linhas) {
      const dt = document.createElement("dt");
      const dd = document.createElement("dd");
      dt.textContent = k;
      dd.textContent = v;
      dl.append(dt, dd);
    }
    contagem();
  }

  function contagem() {
    const el = $("contagem");
    const falta = INICIO_CAMPANHA - Date.now();
    clearTimeout(contagem.t);
    if (falta <= 0) {
      el.className = "contagem comecou";
      el.textContent = "A campanha começou! A leitura do dia aparece aqui em breve.";
      return;
    }
    const d = Math.floor(falta / 864e5);
    const h = Math.floor((falta % 864e5) / 36e5);
    const m = Math.floor((falta % 36e5) / 6e4);
    const s = Math.floor((falta % 6e4) / 1e3);
    el.className = "contagem";
    el.innerHTML = [[d, "dias"], [h, "horas"], [m, "min"], [s, "seg"]].map(([n, r]) => `<div><b>${n}</b><small>${r}</small></div>`).join("");
    contagem.t = setTimeout(contagem, 1000);
  }

  $("sair").addEventListener("click", async () => {
    await api({ acao: "sair" }).catch(() => {});
    membro = null;
    mostrar("entrar");
  });

  // ---------- perfil ----------
  $("editar-perfil").addEventListener("click", () => {
    $("per-nome").value = membro.nome;
    $("per-telefone").value = membro.telefone;
    $("per-email").value = membro.email;
    $("per-nascimento").value = membro.nascimento || "";
    const r = document.querySelector(`input[name="per-vinculo"][value="${membro.vinculo}"]`);
    if (r) r.checked = true;
    erroDe($("form-perfil"), "");
    mostrar("perfil");
  });
  $("form-perfil").addEventListener("submit", (e) => {
    e.preventDefault();
    const form = e.target;
    ocupado(form, async () => {
      const r = await api({
        acao: "perfil",
        nome: $("per-nome").value.trim(),
        telefone: $("per-telefone").value,
        email: $("per-email").value.trim(),
        vinculo: (form.querySelector('input[name="per-vinculo"]:checked') || {}).value,
        nascimento: $("per-nascimento").value,
      });
      membro = r.membro;
      mostrar("inicio");
      aviso("Dados atualizados.");
    });
  });

  // O app não usa service worker: se sobrou o do site neste endereço, remove.
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister())).catch(() => {});
  }

  // ---------- começo ----------
  lerEu()
    .then((r) => (r && r.membro ? entrou(r.membro) : mostrar(telaDoEndereco())))
    .catch(() => mostrar(telaDoEndereco()));
})();
