// Campanha de Leitura Bíblica no App IBJ.
// Telas: #campanha (semana e dia, marcar capítulos), #capitulo/<chave>, #livros,
// #livro/<id> e #pontos. O app.js chama Leitura.entrou / abrir / sair.
// O plano e as regras vêm de /api/leitura (o servidor marca a data e conta os pontos);
// as introduções dos livros, de /app/leitura/livros.json.
(function () {
  const $ = (id) => document.getElementById(id);
  const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const MESES_LONGOS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  const SEMANA_LONGA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

  let plano = null; // { inicio, fim, pontos, semanas: [{ semana, prazo, dias: [{ dia, abre, leituras, itens }] }] }
  let livros = null; // id -> livro
  let ordemLivros = [];
  let sit = null; // { hoje, pontos, lidos, total, marcados: {chave: dia}, extrato, ... }
  let itens = []; // todos os capítulos do ano, em ordem
  let porChave = new Map();
  let sel = null; // { semana, dia } escolhidos na tela
  let carregando = null;
  let telaPendente = null;
  let logado = false;
  let conta = 0; // muda ao entrar/sair: resposta de uma conta antiga é ignorada
  let extratoMostra = 40;

  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const data = (iso) => new Date(`${iso}T12:00:00`);
  const curta = (iso) => { const d = data(iso); return `${d.getDate()}/${MESES[d.getMonth()]}`; };
  const longa = (iso) => { const d = data(iso); return `${SEMANA_LONGA[d.getDay()]}, ${d.getDate()} de ${MESES_LONGOS[d.getMonth()]}`; };
  const avisar = (t) => (window.avisoApp ? window.avisoApp(t) : alert(t));
  const numero = (n) => Number(n || 0).toLocaleString("pt-BR");

  async function api(corpo) {
    let r;
    try {
      r = await fetch("/api/leitura", {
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

  // ---------- dados ----------
  function carregar() {
    if (carregando) return carregando;
    const minha = conta;
    carregando = (async () => {
      const [p, l, s] = await Promise.all([
        plano || fetch("/api/leitura?acao=plano").then((r) => { if (!r.ok) throw new Error("Não foi possível carregar o plano."); return r.json(); }),
        livros ? null : fetch("/app/leitura/livros.json").then((r) => r.json()),
        api(),
      ]);
      if (!plano) {
        plano = p;
        itens = [];
        porChave = new Map();
        for (const s of plano.semanas) for (const d of s.dias) for (const l of d.leituras) for (let c = l.de; c <= l.ate; c++) {
          const it = { chave: `${s.semana}.${d.dia}.${l.livro}.${c}`, semana: s.semana, dia: d.dia, livro: l.livro, capitulo: c, abre: d.abre, prazo: s.prazo };
          it.i = itens.length;
          itens.push(it);
          porChave.set(it.chave, it);
        }
      }
      if (l) {
        livros = Object.fromEntries(l.map((x) => [x.id, x]));
        ordemLivros = l.map((x) => x.id);
      }
      if (minha !== conta) return;
      sit = s;
      ultimaBusca = { em: Date.now(), dia: diaDoAparelho() };
      if (!sel) sel = diaAtual();
    })();
    carregando.catch(() => {}).finally(() => { carregando = null; });
    return carregando;
  }

  // ---------- manter em dia ----------
  // Muita gente deixa o app aberto de um dia para o outro: ao voltar para ele, ao
  // virar o dia ou a cada 15 minutos, busca a situação de novo (e o "hoje" do servidor).
  let ultimaBusca = { em: 0, dia: "" };
  const diaDoAparelho = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10); // Natal/RN
  async function manterEmDia(folga) {
    if (!logado || document.hidden || carregando || marcacoes.pendentes) return;
    if (!sit) return window.Leitura.entrou(); // a primeira carga falhou: tenta de novo
    if (Date.now() - ultimaBusca.em < folga && ultimaBusca.dia === diaDoAparelho()) return;
    const minha = conta;
    const antes = { ultimaBusca, feitas: marcacoes.feitas, hoje: sit.hoje, atual: diaAtual() };
    ultimaBusca = { em: Date.now(), dia: diaDoAparelho() };
    let nova;
    try { nova = await api(); } catch { if (minha === conta) ultimaBusca = antes.ultimaBusca; return; }
    // marcou algum capítulo enquanto buscava: a resposta da marcação é mais nova
    if (minha !== conta || marcacoes.feitas !== antes.feitas) return;
    // quem estava na leitura do dia (ou numa já terminada) passa para a de hoje;
    // quem estava pondo um dia atrasado em ordem continua nele
    const seguirHoje = sel && ((sel.semana === antes.atual.semana && sel.dia === antes.atual.dia) || estadoDia(sel.semana, sel.dia).estado === "completo");
    const mudou = JSON.stringify(nova) !== JSON.stringify(sit);
    sit = nova;
    const virou = nova.hoje !== antes.hoje;
    if (!mudou) return;
    const tela = document.querySelector("[data-tela]:not([hidden])");
    if (virou && seguirHoje && !(tela && tela.dataset.tela === "capitulo")) sel = diaAtual();
    if (virou && window.novoDiaApp) window.novoDiaApp();
    atualizarTudo();
  }
  document.addEventListener("visibilitychange", () => manterEmDia(60e3));
  window.addEventListener("pageshow", () => manterEmDia(60e3));
  window.addEventListener("online", () => manterEmDia(0));
  setInterval(() => manterEmDia(15 * 60e3), 30e3);

  // a semana e o dia de hoje (antes do início: semana 1, dia 1)
  function diaAtual() {
    const hoje = sit.hoje;
    if (hoje < plano.inicio) return { semana: 1, dia: 1 };
    const s = plano.semanas.find((x) => x.prazo >= hoje) || plano.semanas[51];
    const abertos = s.dias.filter((d) => d.abre <= hoje);
    return { semana: s.semana, dia: (abertos.pop() || s.dias[0]).dia };
  }

  const semana = (n) => plano.semanas[n - 1];
  const diaDe = (s, d) => semana(s).dias[d - 1];
  const lido = (chave) => !!(sit && sit.marcados[chave]);

  function estadoDia(s, d) {
    const dia = diaDe(s, d);
    const total = dia.itens.length;
    const feitos = dia.itens.filter(lido).length;
    const aberto = dia.abre <= sit.hoje;
    const vencido = semana(s).prazo < sit.hoje;
    let estado = "aberto";
    if (!aberto) estado = "bloqueado";
    else if (feitos === total) estado = "completo";
    else if (vencido) estado = "atrasado";
    else if (feitos) estado = "parcial";
    return { estado, total, feitos, aberto, vencido, dia };
  }

  function nomeCap(livro, cap) {
    const l = livros[livro];
    return l.capitulos === 1 ? l.nome : `${l.nome} ${cap}`;
  }
  function refLeitura(l) {
    const lv = livros[l.livro];
    if (lv.capitulos === 1) return lv.nome;
    return l.de === l.ate ? `${lv.nome} ${l.de}` : `${lv.nome} ${l.de}–${l.ate}`;
  }
  const textoDia = (dia) => dia.leituras.map(refLeitura).join(" · ");

  // ---------- capítulo lido até o fim ----------
  // Só dá para marcar depois de abrir o capítulo e rolar até o fim do texto.
  // Fica guardado no aparelho, separado por conta.
  let idMembro = "";
  let vistos = new Set();
  const chaveVistos = () => `ibj-visto:${idMembro}`;
  function carregarVistos(m) {
    idMembro = m.id;
    try { vistos = new Set(JSON.parse(localStorage.getItem(chaveVistos())) || []); } catch { vistos = new Set(); }
  }
  let olheiro = null;
  function pararDeOlhar() {
    if (olheiro) olheiro.disconnect();
    olheiro = null;
  }
  // o fim do texto apareceu na tela (acima da barra de abas do celular)
  function esperarFim(it, fim) {
    pararDeOlhar();
    if (vistos.has(it.chave)) return;
    olheiro = new IntersectionObserver((entradas) => {
      if (capAtual !== it || !entradas.some((x) => x.isIntersecting)) return;
      pararDeOlhar();
      vistos.add(it.chave);
      try { localStorage.setItem(chaveVistos(), JSON.stringify([...vistos])); } catch {}
      renderRodapeCapitulo();
    }, { rootMargin: "0px 0px -70px 0px" });
    olheiro.observe(fim);
  }

  // ---------- marcar ----------
  // A tela muda na hora; os pedidos vão ao servidor um de cada vez, na ordem dos toques.
  const marcacoes = { pendentes: 0, feitas: 0, fila: Promise.resolve() };
  function marcar(chave, valor) {
    const it = porChave.get(chave);
    if (!valor && !confirm(`Desmarcar ${nomeCap(it.livro, it.capitulo)}?\n\nEle volta a aparecer como não lido.`)) {
      return;
    }
    const minha = conta;
    const antes = sit.marcados[chave];
    if (valor) sit.marcados[chave] = sit.hoje; else delete sit.marcados[chave];
    marcacoes.pendentes++;
    marcacoes.feitas++;
    atualizarTudo();
    marcacoes.fila = marcacoes.fila.then(async () => {
      let nova = null;
      try {
        if (minha === conta) nova = await api({ acao: "marcar", chave, lido: valor });
      } catch (e) {
        if (minha === conta) {
          if (antes) sit.marcados[chave] = antes; else delete sit.marcados[chave];
          avisar(e.message);
        }
      }
      marcacoes.pendentes--;
      if (minha !== conta) return;
      // só a última resposta vale: as do meio ainda não têm os toques seguintes
      if (nova && !marcacoes.pendentes) sit = nova;
      if (!nova) ultimaBusca = { em: 0, dia: "" }; // deu erro: confere com o servidor daqui a pouco
      atualizarTudo();
    });
  }

  function atualizarTudo() {
    resumoInicio();
    const tela = document.querySelector("[data-tela]:not([hidden])");
    const t = tela && tela.dataset.tela;
    if (t === "campanha") renderCampanha();
    if (t === "capitulo" && capAtual) {
      if (textoTravado && capAtual.abre <= sit.hoje) carregarTexto(capAtual, livros[capAtual.livro]); // abriu agora
      renderRodapeCapitulo();
    }
    if (t === "livros") renderLivros();
    if (t === "pontos") renderPontos();
  }

  // ---------- tela: campanha ----------
  function renderPlacar() {
    $("lei-pontos").textContent = numero(sit.pontos);
    $("lei-lidos").textContent = numero(sit.lidos);
    $("lei-total").textContent = numero(sit.total);
    $("lei-progresso").style.width = `${(100 * sit.lidos) / sit.total}%`;
    const caixa = $("lei-situacao-caixa");
    const antes = sit.hoje < plano.inicio;
    caixa.classList.toggle("ruim", !antes && sit.atrasados > 0);
    $("lei-situacao").textContent = antes ? "1º/jan" : sit.atrasados ? numero(sit.atrasados) : "Em dia";
    $("lei-sequencia").textContent = antes ? "começa a leitura" : sit.atrasados ? `capítulo${sit.atrasados > 1 ? "s" : ""} atrasado${sit.atrasados > 1 ? "s" : ""}` : sit.sequencia > 1 ? `${sit.sequencia} semanas seguidas` : sit.semanasCompletas ? `${sit.semanasCompletas} semana${sit.semanasCompletas > 1 ? "s" : ""} completa${sit.semanasCompletas > 1 ? "s" : ""}` : "";
    const primeiro = itens.find((it) => it.prazo < sit.hoje && !lido(it.chave));
    const botao = $("lei-ir-atraso");
    botao.hidden = !primeiro;
    if (primeiro) {
      $("lei-atraso-texto").textContent = `Continue de onde parou: ${nomeCap(primeiro.livro, primeiro.capitulo)} (semana ${primeiro.semana}, dia ${primeiro.dia})`;
      botao.onclick = () => { sel = { semana: primeiro.semana, dia: primeiro.dia }; renderCampanha(); $("lei-dias").scrollIntoView({ behavior: "smooth", block: "start" }); };
    }
  }

  function renderSemana() {
    const s = semana(sel.semana);
    $("lei-sem-titulo").textContent = `Semana ${s.semana} de 52`;
    const ini = s.dias[0].abre;
    $("lei-sem-datas").textContent = s.semana === 1 ? `1 a 10 de janeiro` : `${curta(ini)} a ${curta(s.prazo)}`;
    $("lei-sem-ant").disabled = s.semana === 1;
    $("lei-sem-prox").disabled = s.semana === 52;
    const caixa = $("lei-dias");
    caixa.innerHTML = "";
    for (const d of s.dias) {
      const e = estadoDia(s.semana, d.dia);
      const b = document.createElement("button");
      b.type = "button";
      b.className = `dia-chip ${e.estado}${d.dia === sel.dia ? " ativo" : ""}${d.abre === sit.hoje ? " hoje" : ""}`;
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", d.dia === sel.dia ? "true" : "false");
      const dt = data(d.abre);
      const rotulo = s.semana === 1 ? `Dia ${d.dia}` : SEMANA[dt.getDay()];
      const num = s.semana === 1 ? d.dia : dt.getDate();
      const icone = { completo: "fa-solid fa-circle-check", atrasado: "fa-solid fa-circle-exclamation", bloqueado: "fa-solid fa-lock", parcial: "fa-solid fa-circle-half-stroke", aberto: "fa-regular fa-circle" }[e.estado];
      b.innerHTML = `<small>${rotulo}</small><b>${num}</b><i class="${icone}"></i>`;
      b.setAttribute("aria-label", `${s.semana === 1 ? `Dia ${d.dia}` : longa(d.abre)}: ${e.feitos} de ${e.total} lidos`);
      b.onclick = () => { sel = { semana: s.semana, dia: d.dia }; renderSemana(); renderDia(); };
      caixa.append(b);
    }
    const livre = document.createElement("div");
    livre.className = "dia-chip livre";
    livre.innerHTML = `<small>Dom</small><b>${data(s.prazo).getDate()}</b><i class="fa-solid fa-mug-hot"></i>`;
    livre.title = "Domingo livre: dia de pôr a leitura em dia";
    caixa.append(livre);
  }

  function renderDia() {
    const e = estadoDia(sel.semana, sel.dia);
    const s = semana(sel.semana);
    const d = e.dia;
    const quando = `${longa(d.abre)} · dia ${d.dia}`;
    let html = `<div class="dia-topo"><div><h2>${esc(textoDia(d))}</h2><p class="suave">${esc(quando)}</p></div>
      <span class="dia-conta ${e.estado}">${e.feitos}/${e.total}</span></div>`;
    if (!e.aberto) html += `<p class="dia-aviso"><i class="fa-solid fa-lock"></i> Esta leitura abre em ${esc(longa(d.abre))}.</p>`;
    else if (e.vencido && e.estado !== "completo") html += `<p class="dia-aviso ruim"><i class="fa-solid fa-clock-rotate-left"></i> Semana já encerrada. Ainda vale ler: cada capítulo conta ${plano.pontos.atrasado} pontos.</p>`;
    else if (e.estado !== "completo") html += `<p class="dia-aviso"><i class="fa-regular fa-clock"></i> Lendo até ${esc(longa(s.prazo))}, cada capítulo vale ${plano.pontos.emDia} pontos.</p>`;

    // livros que começam neste dia: a introdução aparece aqui
    for (const id of ordemLivros) {
      const l = livros[id];
      if (!l.comeca || l.comeca.semana !== sel.semana || l.comeca.dia !== sel.dia) continue;
      // "hoje" só no próprio dia
      const ehHoje = d.abre === sit.hoje;
      html += `<a class="comeca" href="#livro/${l.id}">
        <span class="comeca-selo">${ehHoje ? "Começa hoje" : e.aberto ? "Livro novo" : `Começa em ${curta(d.abre)}`}</span>
        <strong>${esc(l.nome)}</strong><em>${esc(l.subtitulo)}</em>
        <span class="comeca-resumo">${esc(l.resumo)}</span>
        <span class="btn-texto">Ler a introdução <i class="fa-solid fa-chevron-right"></i></span>
      </a>`;
    }

    let falta = false; // há capítulo aberto que ainda não foi lido até o fim
    const inicioPassagens = html.length;
    for (const lei of d.leituras) {
      const lv = livros[lei.livro];
      html += `<article class="cartao passagem"><div class="passagem-topo"><h3>${esc(refLeitura(lei))}</h3>
        <a href="#livro/${lv.id}" class="btn-texto" aria-label="Sobre o livro de ${esc(lv.nome)}"><i class="fa-solid fa-circle-info"></i> Sobre o livro</a></div><ul class="caps">`;
      for (let c = lei.de; c <= lei.ate; c++) {
        const chave = `${sel.semana}.${sel.dia}.${lei.livro}.${c}`;
        const ok = lido(chave);
        // o botão: Ler (abre o capítulo) -> Marcar (já rolou até o fim) -> Lido
        const nome = esc(nomeCap(lei.livro, c));
        const acao = !e.aberto
          ? `<span class="cap-acao travado" aria-label="${nome} ainda não abriu"><i class="fa-solid fa-lock"></i></span>`
          : ok ? `<a class="cap-acao feito" href="#capitulo/${chave}" aria-label="${nome}: lido"><i class="fa-solid fa-check"></i> Lido</a>`
          : vistos.has(chave) ? `<button type="button" class="cap-acao marcar" data-chave="${chave}" aria-label="Marcar ${nome} como lido">Marcar</button>`
          : `<a class="cap-acao ler" href="#capitulo/${chave}" aria-label="Ler ${nome}">Ler <i class="fa-solid fa-chevron-right"></i></a>`;
        if (e.aberto && !ok) falta = true;
        html += `<li class="cap${ok ? " lido" : ""}">
          ${e.aberto
            ? `<a class="cap-nome" href="#capitulo/${chave}"><i class="fa-solid fa-book-open"></i> ${esc(nomeCap(lei.livro, c))}</a>`
            : `<span class="cap-nome travado"><i class="fa-solid fa-lock"></i> ${esc(nomeCap(lei.livro, c))}</span>`}
          ${acao}
        </li>`;
      }
      html += `</ul></article>`;
    }
    if (falta) html = `${html.slice(0, inicioPassagens)}<p class="dia-aviso"><i class="fa-solid fa-book-open"></i> Toque em Ler e role até o fim do capítulo. Depois é só marcar.</p>${html.slice(inicioPassagens)}`;
    const caixa = $("lei-dia");
    caixa.innerHTML = html;
    caixa.querySelectorAll("button[data-chave]").forEach((b) => b.addEventListener("click", () => marcar(b.dataset.chave, true)));
  }

  function renderCampanha() {
    if (!sit) return;
    renderPlacar();
    renderSemana();
    renderDia();
  }
  $("lei-sem-ant").addEventListener("click", () => mudarSemana(-1));
  $("lei-sem-prox").addEventListener("click", () => mudarSemana(1));
  function mudarSemana(n) {
    const s = Math.min(52, Math.max(1, sel.semana + n));
    const atual = diaAtual();
    sel = { semana: s, dia: s === atual.semana ? atual.dia : 1 };
    renderSemana();
    renderDia();
  }

  // ---------- tela: capítulo ----------
  let capAtual = null;
  function renderCapitulo(chave) {
    const it = porChave.get(chave);
    if (!it) { location.hash = "campanha"; return; }
    capAtual = it;
    sel = { semana: it.semana, dia: it.dia };
    const lv = livros[it.livro];
    $("cap-titulo").textContent = nomeCap(it.livro, it.capitulo);
    $("cap-quando").textContent = `Semana ${it.semana} · dia ${it.dia} · ${curta(it.abre)}`;
    carregarTexto(it, lv);
    $("cap-sobre-titulo").textContent = `Sobre ${lv.nome}: ${lv.subtitulo}`;
    $("cap-sobre-corpo").innerHTML = introLivro(lv, false);
    $("cap-sobre").open = it.capitulo === 1;
    renderRodapeCapitulo();
  }
  // texto do capítulo (Nova Bíblia Viva), guardado na memória enquanto o app está aberto
  const textos = new Map();
  let textoTravado = false;
  async function carregarTexto(it, lv) {
    const caixa = $("cap-texto");
    pararDeOlhar();
    if (window.Favoritos) Favoritos.limparSelecao();
    textoTravado = it.abre > sit.hoje; // o servidor também não entrega antes da data
    if (textoTravado) {
      caixa.innerHTML = `<div class="leitor-erro"><i class="fa-solid fa-lock leitor-cadeado"></i>
        <p><strong>Este capítulo abre em ${esc(longa(it.abre))}.</strong></p>
        <p class="suave">Volte nesse dia para ler e marcar como lido.</p></div>`;
      return;
    }
    const chave = `${lv.usfm}.${it.capitulo}`;
    caixa.innerHTML = `<p class="suave centro-texto">Carregando o texto…</p>`;
    let t = textos.get(chave);
    if (!t) {
      try {
        const r = await fetch(`/api/leitura?acao=texto&chave=${it.chave}`, { credentials: "include" });
        if (!r.ok) throw new Error();
        t = await r.json();
        textos.set(chave, t);
      } catch {
        if (capAtual !== it) return;
        caixa.innerHTML = `<div class="leitor-erro"><p class="suave">Não foi possível carregar o texto agora.</p>
          <button type="button" class="btn btn-claro btn-pequeno">Tentar de novo</button></div>`;
        caixa.querySelector("button").onclick = () => carregarTexto(it, lv);
        return;
      }
    }
    if (capAtual !== it) return; // trocou de capítulo enquanto carregava
    const notas = t.notas.length
      ? `<ol class="notas" type="a">${t.notas.map((n, k) => `<li id="nota-${k + 1}">${n} <a href="#ref-${k + 1}" aria-label="Voltar ao texto">↩</a></li>`).join("")}</ol>`
      : "";
    // o HTML vem do nosso servidor, montado e escapado pelo conversor
    caixa.innerHTML = `<div class="texto-biblico">${t.html}</div>${notas}
      <p class="credito"><a href="#creditos">${esc(t.versao.nome)} · Biblica, Inc. · ${esc(t.versao.licenca)}</a></p>`;
    if (window.Favoritos) Favoritos.noCapitulo(it.chave, `${lv.usfm}.${it.capitulo}`);
    esperarFim(it, caixa.querySelector(".credito")); // a última linha do capítulo
  }
  // notas de rodapé: rolam dentro da página (o # do endereço é das telas do app)
  $("cap-texto").addEventListener("click", (e) => {
    const a = e.target.closest('a[href^="#nota-"], a[href^="#ref-"]');
    if (!a) return;
    e.preventDefault();
    const alvo = $("cap-texto").querySelector(`[id="${a.getAttribute("href").slice(1)}"]`);
    if (alvo) alvo.scrollIntoView({ behavior: "smooth", block: "center" });
  });
  // tamanho da letra (guardado no aparelho)
  const TAMANHOS = [0.95, 1.05, 1.18, 1.32];
  let tamanho = 1;
  try { tamanho = Math.min(3, Math.max(0, Number(localStorage.getItem("ibj-letra") ?? 1))); } catch {}
  const aplicarTamanho = () => {
    $("cap-texto").style.setProperty("--letra", `${TAMANHOS[tamanho]}rem`);
    $("cap-letra-menor").disabled = tamanho === 0;
    $("cap-letra-maior").disabled = tamanho === TAMANHOS.length - 1;
    try { localStorage.setItem("ibj-letra", tamanho); } catch {}
  };
  $("cap-letra-menor").addEventListener("click", () => { tamanho--; aplicarTamanho(); });
  $("cap-letra-maior").addEventListener("click", () => { tamanho++; aplicarTamanho(); });
  aplicarTamanho();

  function renderRodapeCapitulo() {
    const it = capAtual;
    if (!it) return;
    const ok = lido(it.chave);
    const aberto = it.abre <= sit.hoje;
    const b = $("cap-marcar");
    const falta = aberto && !ok && !vistos.has(it.chave);
    b.disabled = !aberto || falta;
    b.classList.toggle("lido", ok);
    b.innerHTML = !aberto ? `<i class="fa-solid fa-lock"></i> Abre em ${curta(it.abre)}` : falta ? `<i class="fa-solid fa-arrow-down"></i> Role até o fim para marcar` : ok ? `<i class="fa-solid fa-circle-check"></i> Lido em ${curta(sit.marcados[it.chave])} · desmarcar` : `<i class="fa-regular fa-circle-check"></i> Marcar como lido`;
    const ant = itens[it.i - 1];
    const prox = itens[it.i + 1];
    $("cap-ant").disabled = !ant;
    $("cap-prox").disabled = !prox || prox.abre > sit.hoje;
    $("cap-prox").classList.toggle("destacado", ok && !!prox && prox.abre <= sit.hoje);
  }
  $("cap-marcar").addEventListener("click", () => capAtual && marcar(capAtual.chave, !lido(capAtual.chave)));
  $("cap-ant").addEventListener("click", () => { const x = itens[capAtual.i - 1]; if (x) location.hash = `capitulo/${x.chave}`; });
  $("cap-prox").addEventListener("click", () => { const x = itens[capAtual.i + 1]; if (x) location.hash = `capitulo/${x.chave}`; });

  // ---------- telas: livros ----------
  function progressoLivro(id) {
    const lidos = new Set();
    for (const k of Object.keys(sit.marcados)) {
      const it = porChave.get(k);
      if (it && it.livro === id) lidos.add(it.capitulo);
    }
    return lidos.size;
  }
  function renderLivros() {
    for (const [test, caixa] of [["AT", $("livros-at")], ["NT", $("livros-nt")]]) {
      caixa.innerHTML = ordemLivros.filter((id) => livros[id].testamento === test).map((id) => {
        const l = livros[id];
        const feitos = progressoLivro(id);
        return `<a href="#livro/${id}" class="livro-item${feitos === l.capitulos ? " completo" : ""}">
          <span class="livro-sigla">${esc(l.sigla)}</span>
          <span class="livro-texto"><strong>${esc(l.nome)}</strong><small>${feitos ? `${feitos} de ${l.capitulos} cap.` : `Semana ${l.comeca.semana}`}</small></span>
        </a>`;
      }).join("");
    }
  }
  function introLivro(lv, completo) {
    return `<dl class="intro-dados">
        <dt>Autor</dt><dd>${esc(lv.autor)}</dd>
        <dt>Data</dt><dd>${esc(lv.data)}</dd>
        <dt>Palavra-chave</dt><dd>${esc(lv.palavraChave)}</dd>
        <dt>Versículo-chave</dt><dd>${esc(lv.versiculoChave)}</dd>
      </dl>
      <p class="intro-resumo">${esc(lv.resumo)}</p>
      ${completo ? "" : `<a class="btn-texto" href="#livro/${lv.id}">Ver o livro <i class="fa-solid fa-chevron-right"></i></a>`}`;
  }
  function renderLivro(id) {
    const lv = livros[id];
    if (!lv) { location.hash = "livros"; return; }
    const feitos = progressoLivro(id);
    const c = lv.comeca;
    $("livro-corpo").innerHTML = `<div class="cabecalho-tela livro-cabecalho">
        <span class="livro-sigla grande">${esc(lv.sigla)}</span>
        <div><h1>${esc(lv.nome)}</h1><p class="suave">${esc(lv.subtitulo)}</p></div>
      </div>
      <article class="cartao">${introLivro(lv, true)}</article>
      <article class="cartao livro-plano">
        <div><small class="suave">No plano</small><strong>Começa na semana ${c.semana}, dia ${c.dia}</strong>
        <span class="progresso"><span style="width:${(100 * feitos) / lv.capitulos}%"></span></span>
        <small class="suave">${feitos} de ${lv.capitulos} capítulo${lv.capitulos > 1 ? "s" : ""} lido${feitos === 1 ? "" : "s"}</small></div>
        <button type="button" class="btn btn-pequeno" id="livro-ir">Ir para a leitura</button>
      </article>`;
    $("livro-ir").onclick = () => { sel = { semana: c.semana, dia: c.dia }; location.hash = "campanha"; };
  }

  // ---------- tela: pontos ----------
  function renderPontos() {
    const p = plano.pontos;
    const emDia = sit.extrato.filter((x) => x.tipo === "em-dia").length;
    const atrasados = sit.extrato.filter((x) => x.tipo === "atrasado").length;
    $("pts-resumo").innerHTML = [
      ["fa-solid fa-star", "Pontos", numero(sit.pontos), "verde"],
      ["fa-solid fa-book-open-reader", "Capítulos lidos", `${numero(sit.lidos)} de ${numero(sit.total)}`, "verde"],
      ["fa-solid fa-calendar-check", "Lidos em dia", numero(emDia), "verde"],
      ["fa-solid fa-clock-rotate-left", "Lidos com atraso", numero(atrasados), "creme"],
      ["fa-solid fa-medal", "Semanas completas em dia", numero(sit.semanasCompletas), "creme"],
      ["fa-solid fa-fire", "Semanas seguidas", numero(sit.sequencia), "creme"],
    ].map(([i, t, v, cor]) => `<div class="indicador"><span class="indicador-icone ${cor}"><i class="${i}"></i></span><div><small>${t}</small><strong>${v}</strong></div></div>`).join("");
    $("pts-regras").innerHTML = [
      ["Capítulo lido em dia", "até o domingo da semana", `+${p.emDia}`],
      ["Capítulo lido depois", "ler atrasado sempre vale a pena", `+${p.atrasado}`],
      ["Semana inteira em dia", "todos os capítulos da semana até o domingo", `+${p.semanaCompleta}`],
      ["Provas a cada 3 meses", "em abril, julho, outubro e janeiro", "extra"],
    ].map(([t, d, v]) => `<dt>${t}<small>${d}</small></dt><dd>${v}</dd>`).join("");
    const lista = sit.extrato.slice(0, extratoMostra);
    $("pts-extrato").innerHTML = lista.length ? lista.map((x) => {
      const quando = curta(x.dia);
      if (x.tipo === "semana") return `<li class="extrato-item semana"><span><strong>Semana ${x.semana} completa em dia</strong><small>${quando}</small></span><b>+${x.pontos}</b></li>`;
      const lv = livros[x.livro];
      return `<li class="extrato-item ${x.tipo}"><span><strong>${esc(nomeCap(x.livro, x.capitulo))}</strong><small>${quando} · semana ${x.semana} · ${x.tipo === "em-dia" ? "em dia" : "atrasado"}</small></span><b>+${x.pontos}</b></li>`;
    }).join("") : `<li class="extrato-vazio suave">Quando você marcar um capítulo, os pontos aparecem aqui.</li>`;
    $("pts-mais").hidden = sit.extrato.length <= extratoMostra;
  }
  $("pts-mais").addEventListener("click", () => { extratoMostra += 60; renderPontos(); });

  // ---------- início: leitura de hoje ----------
  function resumoInicio() {
    const caixa = $("inicio-hoje");
    if (!caixa || !sit) return;
    if (sit.hoje < plano.inicio) { caixa.hidden = true; return; }
    // a data que vale é a do servidor (o relógio do celular pode estar errado)
    document.querySelectorAll("[data-antes-campanha]").forEach((el) => (el.hidden = true));
    const atual = diaAtual();
    const e = estadoDia(atual.semana, atual.dia);
    caixa.hidden = false;
    caixa.innerHTML = `<p class="contagem-rotulo">Leitura de hoje</p>
      <strong>${esc(textoDia(e.dia))}</strong>
      <span class="progresso claro"><span style="width:${(100 * e.feitos) / e.total}%"></span></span>
      <small>${e.feitos} de ${e.total} lidos · ${numero(sit.pontos)} pontos</small>`;
    $("inicio-leitura-texto").textContent = sit.atrasados
      ? `Você tem ${sit.atrasados} capítulo${sit.atrasados > 1 ? "s" : ""} atrasado${sit.atrasados > 1 ? "s" : ""}. Ainda dá tempo: continue de onde parou.`
      : "A Bíblia inteira em 52 semanas: 6 leituras por semana e o domingo livre para pôr em dia.";
    $("inicio-leitura-botao").innerHTML = `${e.estado === "completo" ? "Ver a leitura" : "Ler agora"} <i class="fa-solid fa-arrow-right"></i>`;
    $("inicio-leitura-botao").onclick = () => { sel = atual; };
  }

  // ---------- o que o app.js chama ----------
  const TELAS = ["campanha", "capitulo", "livros", "livro", "pontos", "favoritos", "creditos"];
  function desenhar(tela, arg) {
    if (tela === "campanha") renderCampanha();
    if (tela === "capitulo") renderCapitulo(arg);
    if (tela === "favoritos" && window.Favoritos) Favoritos.abrir();
    if (tela === "livros") renderLivros();
    if (tela === "livro") renderLivro(arg);
    if (tela === "pontos") { extratoMostra = 40; renderPontos(); }
  }
  window.Leitura = {
    telas: TELAS,
    // nome do livro pelo código do arquivo (ex.: GEN) e a primeira leitura já aberta do capítulo
    referencia(codigo, capitulo) {
      const lv = Object.values(livros).find((x) => x.usfm === codigo);
      const it = itens.find((x) => x.livro === lv.id && x.capitulo === capitulo && x.abre <= sit.hoje);
      return { nome: lv.nome, chave: it && it.chave };
    },
    entrou(m) {
      if (m) carregarVistos(m); // sem m: nova tentativa da mesma conta
      if (!logado) conta++;
      logado = true;
      const minha = conta;
      carregar().then(() => {
        if (minha !== conta || !sit) return;
        resumoInicio();
        if (telaPendente) { desenhar(...telaPendente); telaPendente = null; }
      }).catch((e) => {
        if (minha !== conta) return;
        // sem internet na abertura: mostra o motivo e deixa tentar de novo em qualquer tela
        for (const id of ["lei-dia", "cap-texto"]) {
          $(id).innerHTML = `<div class="leitor-erro"><p class="suave">${esc(e.message)}</p>
            <button type="button" class="btn btn-claro btn-pequeno">Tentar de novo</button></div>`;
          $(id).querySelector("button").onclick = () => window.Leitura.entrou();
        }
      });
    },
    abrir(tela, arg) {
      if (sit && plano && livros) return desenhar(tela, arg);
      telaPendente = [tela, arg];
    },
    sair() {
      logado = false;
      conta++;
      pararDeOlhar();
      idMembro = "";
      vistos = new Set();
      carregando = null;
      if (window.Favoritos) Favoritos.sair();
      sit = null;
      sel = null;
      capAtual = null;
      telaPendente = null;
      const caixa = $("inicio-hoje");
      if (caixa) caixa.hidden = true;
    },
  };
})();
