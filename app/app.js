// App IBJ: cadastro, login e área do membro.
// Telas pelo endereço: #entrar, #cadastro (ou /cadastro, do QR Code) sem login;
// #inicio, #campanha, #dados, #perfil depois de entrar; as da leitura bíblica
// (#capitulo/<chave>, #livros, #livro/<id>, #pontos, #favoritos, em app/leitura/); e as de gestão
// (#gestao e cada módulo), que só aparecem para o perfil com a permissão.
(function () {
  const $ = (id) => document.getElementById(id);
  const $$ = (sel) => document.querySelectorAll(sel);
  const VINCULOS = { membro: "Membro", congregado: "Congregado", visitante: "Visitante" };
  const INICIO_CAMPANHA = new Date("2027-01-01T00:00:00-03:00");
  const TELAS_SISTEMA = {
    inicio: "Início", campanha: "Leitura Bíblica", dados: "Minha conta", perfil: "Editar dados", senha: "Trocar senha",
    capitulo: "Leitura Bíblica", livros: "Livros da Bíblia", livro: "Sobre o livro", pontos: "Minha pontuação", favoritos: "Meus favoritos",
    creditos: "Créditos",
    gestao: "Gestão", agenda: "Agenda", galeria: "Galeria", hero: "Imagens da Hero",
    relatorios: "Relatórios", "painel-leitura": "Campanha de Leitura", membros: "Pessoas e acessos", auditoria: "Auditoria",
  };
  // telas de gestão -> permissão exigida ("*" = qualquer uma). O servidor confere de novo.
  const PERMISSAO_DA_TELA = {
    gestao: "*", agenda: "agenda", galeria: "site", hero: "site",
    relatorios: "relatorios", "painel-leitura": "campanha", membros: "membros", auditoria: "auditoria",
  };
  const NAV_DE = { perfil: "dados", senha: "dados", capitulo: "campanha", livros: "campanha", livro: "campanha", pontos: "campanha", favoritos: "campanha", creditos: "campanha" }; // item do menu que fica aceso em cada tela
  let membro = null;
  let acesso = null; // { perfil, nomePerfil, permissoes }
  let trocandoSenha = false;
  // Vindo do botão "App IBJ" do site (?login): só o login, sem oferecer o cadastro.
  // Vale até fechar a aba (o cadastro continua pelo QR Code / link /cadastro).
  const parametros = new URLSearchParams(location.search);
  if (parametros.has("login")) {
    try { sessionStorage.setItem("ibj-so-login", "1"); } catch {}
    parametros.delete("login");
    const resto = parametros.toString();
    history.replaceState(null, "", location.pathname + (resto ? `?${resto}` : "") + location.hash);
  }
  let soLogin = false;
  try { soLogin = sessionStorage.getItem("ibj-so-login") === "1"; } catch {}
  if (soLogin) document.querySelectorAll("[data-oferta-cadastro]").forEach((el) => (el.hidden = true));
  const temGestao = () => !!(acesso && acesso.permissoes && acesso.permissoes.length);
  // o perfil de quem entrou pode abrir esta tela?
  function podeTela(tela) {
    const p = PERMISSAO_DA_TELA[tela];
    if (!p) return true;
    if (!temGestao()) return false;
    return p === "*" || acesso.permissoes.includes(p);
  }
  // o endereço é #tela ou #tela/argumento (ex.: #capitulo/1.1.gn.1)
  const hashTela = () => location.hash.slice(1).split("/")[0];
  const hashArg = () => decodeURIComponent(location.hash.slice(1).split("/").slice(1).join("/"));
  // endereços antigos do painel (/gestao/#agenda) viram telas do app (#agenda)
  if (/^\/gestao\/?$/.test(location.pathname)) {
    history.replaceState(null, "", `/#${location.hash.slice(1) || "gestao"}`);
  }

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

  window.avisoApp = (texto) => aviso(texto);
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
    const original = b.innerHTML;
    b.disabled = true;
    b.textContent = "Aguarde…";
    erroDe(form, "");
    try { await fn(); } catch (f) { erroDe(form, f.message); } finally { b.disabled = false; b.innerHTML = original; }
  }

  const texto = (sel, valor) => $$(sel).forEach((el) => (el.textContent = valor));
  const iniciais = (nome) => {
    const p = nome.trim().split(/\s+/);
    return ((p[0] || "")[0] + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase();
  };
  const dataBR = (iso) => iso.split("-").reverse().join("/");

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
  // ---------- endereço ----------
  const CAMPOS_END = ["cep", "logradouro", "numero", "complemento", "bairro", "cidade", "uf"];
  const lerEndereco = (p) => Object.fromEntries(CAMPOS_END.map((c) => [c, $(`${p}-${c}`).value.trim()]));
  function preencherEndereco(p, e) {
    for (const c of CAMPOS_END) $(`${p}-${c}`).value = (e && e[c]) || "";
    if (!e) { $(`${p}-cidade`).value = "São Gonçalo do Amarante"; $(`${p}-uf`).value = "RN"; }
  }
  function checarEndereco(e) {
    if (e.cep && e.cep.replace(/\D/g, "").length !== 8) return "CEP inválido: são 8 números.";
    if (e.logradouro.length < 3) return "Informe a rua do endereço.";
    if (!e.numero) return 'Informe o número da casa (ou "S/N").';
    if (e.bairro.length < 2) return "Informe o bairro.";
    if (e.cidade.length < 2 || e.uf.length !== 2) return "Informe a cidade e o estado (UF).";
    return null;
  }
  const enderecoEmTexto = (e) => e
    ? `${e.logradouro}, ${e.numero}${e.complemento ? ` – ${e.complemento}` : ""} · ${e.bairro} · ${e.cidade}/${e.uf}${e.cep ? ` · CEP ${e.cep}` : ""}`
    : null;

  // CEP: máscara e busca do endereço (ViaCEP, serviço público dos Correios)
  function ligarCep(p) {
    const cep = $(`${p}-cep`);
    const dica = $(`${p}-cep-dica`);
    const dicaOriginal = dica.innerHTML;
    let ultimo = "";
    cep.addEventListener("input", async () => {
      const d = cep.value.replace(/\D/g, "").slice(0, 8);
      cep.value = d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
      if (d.length !== 8 || d === ultimo) return;
      ultimo = d;
      dica.className = "suave cep-dica";
      dica.textContent = "Buscando endereço…";
      try {
        const r = await fetch(`https://viacep.com.br/ws/${d}/json/`).then((x) => x.json());
        if (r.erro) throw new Error();
        if (r.logradouro) $(`${p}-logradouro`).value = r.logradouro;
        if (r.bairro) $(`${p}-bairro`).value = r.bairro;
        if (r.localidade) $(`${p}-cidade`).value = r.localidade;
        if (r.uf) $(`${p}-uf`).value = r.uf;
        dica.className = "cep-dica ok";
        dica.innerHTML = '<i class="fa-solid fa-check"></i> Endereço encontrado. Confira e informe o número.';
        $(`${p}-numero`).focus();
      } catch {
        dica.className = "cep-dica falha";
        dica.textContent = "Não achamos esse CEP. Preencha o endereço abaixo.";
      }
    });
    cep.addEventListener("blur", () => { if (!cep.value) { dica.className = "suave cep-dica"; dica.innerHTML = dicaOriginal; } });
  }
  ligarCep("cad");
  ligarCep("per");

  mascaraTelefone($("cad-telefone"));
  mascaraTelefone($("per-telefone"));

  $$(".ver-senha").forEach((b) =>
    b.addEventListener("click", () => {
      const i = b.previousElementSibling;
      const ver = i.type === "password";
      i.type = ver ? "text" : "password";
      b.innerHTML = `<i class="fa-regular ${ver ? "fa-eye-slash" : "fa-eye"}"></i>`;
      b.setAttribute("aria-label", ver ? "Esconder senha" : "Mostrar senha");
    })
  );

  // ---------- navegação ----------
  function mostrar(tela) {
    const sistema = tela in TELAS_SISTEMA;
    document.body.dataset.modo = sistema ? "sistema" : "acesso";
    $$("[data-tela]").forEach((s) => (s.hidden = s.dataset.tela !== tela));
    if (sistema) {
      const nav = NAV_DE[tela] || tela;
      const deGestao = tela in PERMISSAO_DA_TELA;
      // no menu lateral acende o módulo; nas abas do celular, a aba Gestão
      $$("[data-nav]").forEach((a) => a.classList.toggle("ativo", a.dataset.nav === nav || (deGestao && a.dataset.nav === "gestao")));
      $("titulo-tela").textContent = TELAS_SISTEMA[tela];
      document.title = `${TELAS_SISTEMA[tela]} · App IBJ`;
      if (tela === "perfil") preencherPerfil();
      if (deGestao && window.IBJ) IBJ.abrir(tela);
      if (window.Leitura && Leitura.telas.includes(tela)) Leitura.abrir(tela, hashArg());
    } else {
      document.title = "App IBJ | Igreja Batista Jardins";
    }
    // sem rolagem suave: a tela nova começa no topo (a leitura confere se o fim do capítulo apareceu)
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  // Qual tela o endereço pede, respeitando se há alguém logado.
  function telaPedida() {
    const h = hashTela();
    if (membro) {
      if (trocandoSenha) return "nova-senha";
      return h in TELAS_SISTEMA && podeTela(h) ? h : "inicio";
    }
    if (h === "entrar") return "entrar"; // "Já tenho cadastro" vale mesmo vindo do /cadastro do QR Code
    if (h === "cadastro" || /\/cadastro\/?$/.test(location.pathname)) return "cadastro";
    return "entrar";
  }
  const irPara = (tela) => {
    if (location.hash !== `#${tela}`) location.hash = tela; // o hashchange mostra
    else mostrar(tela);
  };
  window.addEventListener("hashchange", () => {
    const tela = telaPedida();
    // tela sem permissão (ou inexistente): o endereço acompanha a tela mostrada
    if (membro && !trocandoSenha && hashTela() !== tela) history.replaceState(null, "", `#${tela}`);
    mostrar(tela);
  });

  function entrou(m, trocarSenha, ac) {
    membro = m;
    if (ac) acesso = ac;
    trocandoSenha = !!trocarSenha;
    if (window.IBJ) {
      IBJ.entrar({
        origem: "app", id: m.id, nome: m.nome, email: m.email, dono: !!m.dono,
        perfil: acesso ? acesso.perfil : "participante",
        permissoes: (acesso && acesso.permissoes) || [],
      });
    }
    renderMembro();
    const base = location.pathname.replace(/cadastro\/?$/, ""); // o /cadastro do QR Code vira a raiz do app
    if (trocandoSenha) {
      history.replaceState(null, "", base);
      return mostrar("nova-senha");
    }
    const h = hashTela();
    const tela = h in TELAS_SISTEMA && podeTela(h) ? h : "inicio";
    history.replaceState(null, "", `${base}#${tela === h ? location.hash.slice(1) : tela}`);
    if (window.Leitura) Leitura.entrou(m);
    mostrar(tela);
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
      form.reset();
      entrou(r.membro, r.trocarSenha, r.acesso);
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
        endereco: lerEndereco("cad"),
        senha: $("cad-senha").value,
        aceite: $("cad-aceite").checked,
      };
      if (!dados.nome.includes(" ")) throw new Error("Informe seu nome e sobrenome.");
      if (dados.telefone.replace(/\D/g, "").length < 10) throw new Error("Informe o telefone com DDD.");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(dados.email)) throw new Error("Informe um e-mail válido.");
      if (!vinculo) throw new Error("Diga se você é membro, congregado ou visitante.");
      const pe = checarEndereco(dados.endereco);
      if (pe) throw new Error(pe);
      if (dados.senha.length < 6) throw new Error("A senha precisa ter pelo menos 6 caracteres.");
      if (!dados.aceite) throw new Error("Marque a autorização de uso dos dados para concluir.");
      const r = await api(dados);
      form.reset();
      entrou(r.membro, false, r.acesso);
      aviso("Cadastro feito! Bem-vindo(a) 🎉");
    });
  });

  // ---------- nova senha ----------
  $("form-nova-senha").addEventListener("submit", (e) => {
    e.preventDefault();
    const form = e.target;
    ocupado(form, async () => {
      const nova = $("nova-senha").value;
      if (nova.length < 6) throw new Error("A senha precisa ter pelo menos 6 caracteres.");
      await api({ acao: "senha", nova });
      form.reset();
      trocandoSenha = false;
      irPara("inicio");
      aviso("Senha salva.");
    });
  });

  // ---------- menu do avatar (Minha conta / Sair) ----------
  $$(".conta-menu").forEach((caixa) => {
    const botao = caixa.querySelector("button.avatar");
    const lista = caixa.querySelector(".conta-menu-lista");
    const abrir = (sim) => { lista.hidden = !sim; botao.setAttribute("aria-expanded", String(sim)); };
    botao.addEventListener("click", (e) => { e.stopPropagation(); abrir(lista.hidden); });
    lista.addEventListener("click", (e) => { if (e.target.closest("a, button")) abrir(false); });
    document.addEventListener("click", (e) => { if (!caixa.contains(e.target)) abrir(false); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !lista.hidden) { abrir(false); botao.focus(); } });
    window.addEventListener("hashchange", () => abrir(false));
  });

  // ---------- minha conta: trocar senha ----------
  $("form-senha").addEventListener("submit", (e) => {
    e.preventDefault();
    const form = e.target;
    ocupado(form, async () => {
      const atual = $("senha-atual").value;
      const nova = $("senha-nova").value;
      if (!atual) throw new Error("Digite sua senha atual.");
      if (nova.length < 6) throw new Error("A nova senha precisa ter pelo menos 6 caracteres.");
      if (nova !== $("senha-repetir").value) throw new Error("As duas senhas novas não são iguais.");
      if (nova === atual) throw new Error("A nova senha precisa ser diferente da atual.");
      await api({ acao: "senha", atual, nova });
      form.reset();
      irPara("dados");
      aviso("Senha trocada. Nos outros aparelhos, entre de novo com a senha nova.");
    });
  });

  // ---------- minha conta: foto de perfil ----------
  // A foto é recortada em quadrado no próprio celular e enviada pequena (400x400, ~30 KB).
  function mostrarFoto() {
    const url = membro.foto ? `/api/app?acao=foto&id=${encodeURIComponent(membro.id)}&v=${membro.foto}` : "";
    $$("[data-avatar]").forEach((el) => {
      el.textContent = url ? "" : iniciais(membro.nome);
      el.style.backgroundImage = url ? `url("${url}")` : "";
      el.classList.toggle("com-foto", !!url);
    });
    $("foto-rotulo").textContent = url ? "Trocar foto" : "Inserir foto";
    $("foto-remover").hidden = !url;
  }
  async function fotoQuadrada(arquivo, lado = 400) {
    const img = await createImageBitmap(arquivo, { imageOrientation: "from-image" }).catch(() => null);
    if (!img) throw new Error("Não consegui abrir essa imagem. Tente uma foto JPG ou PNG.");
    const m = Math.min(img.width, img.height);
    const tela = document.createElement("canvas");
    tela.width = tela.height = lado;
    const ctx = tela.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, lado, lado);
    ctx.drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, lado, lado);
    const blob = await new Promise((ok) => tela.toBlob(ok, "image/jpeg", 0.85));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  async function salvarFoto(imagem, mensagem) {
    const alvo = document.querySelector(".foto-perfil");
    alvo.classList.add("enviando");
    try {
      const r = await api({ acao: "foto", imagem });
      membro = r.membro;
      mostrarFoto();
      aviso(mensagem);
    } catch (f) {
      aviso(f.message);
    } finally {
      alvo.classList.remove("enviando");
    }
  }
  $("foto-arquivo").addEventListener("change", async (e) => {
    const arquivo = e.target.files[0];
    e.target.value = "";
    if (!arquivo) return;
    try {
      await salvarFoto(await fotoQuadrada(arquivo), "Foto salva.");
    } catch (f) {
      aviso(f.message);
    }
  });
  $("foto-remover").addEventListener("click", () => {
    if (confirm("Remover sua foto de perfil?")) salvarFoto(null, "Foto removida.");
  });

  // "Bom dia" e a data: também quando o app fica aberto de um dia para o outro
  function saudar() {
    const agora = new Date();
    const h = agora.getHours();
    $("periodo").textContent = h < 5 ? "Boa noite" : h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
    const hoje = agora.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
    $("hoje").textContent = hoje[0].toUpperCase() + hoje.slice(1);
  }
  window.novoDiaApp = saudar; // a Leitura avisa quando o dia vira
  document.addEventListener("visibilitychange", () => { if (membro && !document.hidden) saudar(); });

  // ---------- dados do membro em todas as telas ----------
  function renderMembro() {
    const primeiro = membro.nome.split(" ")[0];
    const vinculo = VINCULOS[membro.vinculo] || "";
    mostrarFoto();
    texto("[data-nome]", membro.nome);
    texto("[data-nome-curto]", membro.nome.split(" ").length > 1 ? `${primeiro} ${membro.nome.split(" ").pop()}` : primeiro);
    texto("[data-vinculo]", vinculo);
    texto("[data-vinculo-etiqueta]", vinculo);
    $("ola-nome").textContent = primeiro;
    saudar();
    $("desde").textContent = membro.criadoEm
      ? new Date(membro.criadoEm).toLocaleDateString("pt-BR", { month: "short", year: "numeric" }).replace(".", "")
      : "—";

    const nasc = membro.nascimento ? dataBR(membro.nascimento) : null;
    preencherLista($("resumo-dados"), [
      ["Telefone", membro.telefone],
      ["E-mail", membro.email],
      ["Bairro", membro.endereco ? membro.endereco.bairro : null],
    ]);
    preencherLista($("meus-dados"), [
      ["Nome", membro.nome],
      ["Telefone", membro.telefone],
      ["E-mail", membro.email],
      ["Vínculo", vinculo],
      ["Nascimento", nasc],
      ["Endereço", enderecoEmTexto(membro.endereco)],
    ].filter(([, v]) => v || !membro.dono)); // a conta principal só tem nome e e-mail
    // perfil de acesso: a aba Gestão só aparece para quem tem alguma permissão
    $$("[data-gestao]").forEach((el) => (el.hidden = !temGestao()));
    document.body.classList.toggle("com-gestao", temGestao());
    const perfilEl = $$("[data-perfil-acesso]");
    perfilEl.forEach((el) => {
      el.hidden = !temGestao();
      el.textContent = acesso ? acesso.nomePerfil : "";
    });
    texto("[data-perfil-nome]", acesso ? acesso.nomePerfil : "");
    // a conta principal não tem dados para editar no app
    $$('[data-editar-dados], [href="#perfil"], [data-so-membro]').forEach((el) => (el.hidden = !!membro.dono));
    $$("[data-vinculo-etiqueta]").forEach((el) => (el.hidden = !vinculo));
    contagem();
  }

  function preencherLista(dl, linhas) {
    dl.innerHTML = "";
    for (const [k, v] of linhas) {
      const dt = document.createElement("dt");
      const dd = document.createElement("dd");
      dt.textContent = k;
      dd.textContent = v || "não informado";
      if (!v) dd.className = "vazio";
      dl.append(dt, dd);
    }
  }

  function contagem() {
    const els = $$("[data-contagem]");
    const falta = INICIO_CAMPANHA - Date.now();
    clearTimeout(contagem.t);
    if (falta <= 0) {
      els.forEach((el) => {
        el.className = "contagem comecou";
        el.textContent = "A campanha começou!";
      });
      $$(".contagem-rotulo").forEach((el) => (el.hidden = true));
      $$("[data-antes-campanha]").forEach((el) => (el.hidden = true));
      return;
    }
    const d = Math.floor(falta / 864e5);
    const h = Math.floor((falta % 864e5) / 36e5);
    const m = Math.floor((falta % 36e5) / 6e4);
    const s = Math.floor((falta % 6e4) / 1e3);
    const html = [[d, "dias"], [h, "horas"], [m, "min"], [s, "seg"]]
      .map(([n, r]) => `<div><b>${String(n).padStart(2, "0")}</b><small>${r}</small></div>`).join("");
    els.forEach((el) => { el.className = "contagem"; el.innerHTML = html; });
    contagem.t = setTimeout(contagem, 1000);
  }

  $$("[data-sair]").forEach((b) =>
    b.addEventListener("click", async () => {
      await api({ acao: "sair" }).catch(() => {});
      // a gestão guarda dados na página: recarrega para não sobrar nada para o próximo
      if (window.IBJ && IBJ.sair()) {
        history.replaceState(null, "", "#entrar");
        return location.reload();
      }
      membro = null;
      acesso = null;
      trocandoSenha = false;
      if (window.Leitura) Leitura.sair();
      clearTimeout(contagem.t);
      history.replaceState(null, "", "#entrar");
      mostrar("entrar");
    })
  );

  // ---------- editar perfil ----------
  function preencherPerfil() {
    $("per-nome").value = membro.nome;
    $("per-telefone").value = membro.telefone;
    $("per-email").value = membro.email;
    $("per-nascimento").value = membro.nascimento || "";
    $$('input[name="per-vinculo"]').forEach((r) => (r.checked = r.value === membro.vinculo));
    preencherEndereco("per", membro.endereco);
    erroDe($("form-perfil"), "");
  }
  $("form-perfil").addEventListener("submit", (e) => {
    e.preventDefault();
    const form = e.target;
    ocupado(form, async () => {
      const endereco = lerEndereco("per");
      const pe = checarEndereco(endereco);
      if (pe) throw new Error(pe);
      const r = await api({
        acao: "perfil",
        endereco,
        nome: $("per-nome").value.trim(),
        telefone: $("per-telefone").value,
        email: $("per-email").value.trim(),
        vinculo: (form.querySelector('input[name="per-vinculo"]:checked') || {}).value,
        nascimento: $("per-nascimento").value,
      });
      membro = r.membro;
      renderMembro();
      irPara("dados");
      aviso("Dados atualizados.");
    });
  });

  // O app não usa service worker: se sobrou o do site neste endereço, remove.
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister())).catch(() => {});
  }

  // ---------- começo ----------
  lerEu()
    .then((r) => (r && r.membro ? entrou(r.membro, false, r.acesso) : mostrar(telaPedida())))
    .catch(() => mostrar(telaPedida()));
})();
