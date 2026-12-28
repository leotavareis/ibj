// Agenda no estilo Google Agenda: calendário do mês (ou lista), detalhes ao
// tocar num evento, um formulário só (com "Repetição") e, para eventos que se
// repetem, a pergunta "Este evento / Este e os seguintes / Todos os eventos".
//
// Por baixo continuam as duas listas da API: eventos de uma data só
// ("especiais") e séries semanais ("semanais", com inicio/fim e mudanças de um dia).
(function () {
  const $ = (id) => document.getElementById(id);
  const esc = (t) => IBJ.escapar(t);
  const DIAS = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
  const maiuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  const todoDia = (d) => `${d === 0 || d === 6 ? "Todo" : "Toda"} ${DIAS[d]}`;

  // Categorias (nome e cor) vêm de /api/eventos?categorias=1; estas são só a reserva.
  let categorias = [
    { id: "manha", nome: "EBD", cor: "#f5a623" },
    { id: "noite", nome: "Louvor e Adoração", cor: "#4b4ba8" },
    { id: "estudo", nome: "Oração", cor: "#38a73a" },
    { id: "especial", nome: "Evento especial", cor: "#d6336c" },
  ];
  let semanais = [];
  let especiais = [];

  // ---------- datas e horas ----------
  const pad = (n) => String(n).padStart(2, "0");
  const isoDe = (a, m, d) => `${a}-${pad(m + 1)}-${pad(d)}`;
  const hojeISO = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10); // horário de Natal/RN
  const utc = (iso) => new Date(`${iso}T12:00:00Z`);
  const diaDaSemana = (iso) => utc(iso).getUTCDay();
  const somarDias = (iso, n) => new Date(utc(iso).getTime() + n * 86400e3).toISOString().slice(0, 10);
  const dataBR = (iso) => iso.split("-").reverse().join("/");
  const dataLonga = (iso, ano) =>
    maiuscula(utc(iso).toLocaleDateString("pt-BR", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", ...(ano ? { year: "numeric" } : {}) }));

  // "19h30" <-> "19:30" (o site guarda no formato "19h30")
  function horaParaCampo(h) {
    const m = /(\d{1,2})\s*[h:]\s*(\d{2})?/.exec(h || "");
    return m ? `${pad(Number(m[1]))}:${m[2] || "00"}` : "";
  }
  function campoParaHora(v) {
    const [h, m] = v.split(":");
    return `${Number(h)}h${m && m !== "00" ? m : ""}`;
  }
  const minutos = (h) => {
    const m = /(\d{1,2})\s*[h:]\s*(\d{2})?/.exec(h || "");
    return m ? Number(m[1]) * 60 + Number(m[2] || 0) : 0;
  };

  // ---------- categorias ----------
  function categoriaDe(tipo, semanal) {
    const achar = (id) => categorias.find((c) => c.id === id);
    return achar(tipo) || achar(semanal ? "noite" : "especial") || categorias[0] || { id: "", nome: "", cor: "#888888" };
  }

  // ---------- ocorrências ----------
  // Tudo o que acontece num dia: séries semanais (com mudanças de um dia) e eventos de data única.
  function ocorrencias(iso) {
    const lista = [];
    const dia = diaDaSemana(iso);
    for (const s of semanais) {
      if (s.dia !== dia || (s.inicio && iso < s.inicio) || (s.fim && iso > s.fim)) continue;
      const exc = s.excecoes && s.excecoes[iso];
      if (exc && exc.cancelado) continue;
      const tipo = (exc && exc.tipo) || s.tipo;
      lista.push({
        chave: `s|${s.id}|${iso}`, semanal: true, serie: s, data: iso, alterado: !!exc,
        hora: exc ? exc.hora : s.hora, titulo: exc ? exc.titulo : s.titulo, local: exc ? exc.local : s.local,
        tipo, cat: categoriaDe(tipo, true),
      });
    }
    for (const e of especiais) {
      if (e.data !== iso) continue;
      lista.push({ chave: `e|${e.id}|${iso}`, semanal: false, ev: e, data: iso, hora: e.hora, titulo: e.titulo, local: e.local, tipo: e.tipo, cat: categoriaDe(e.tipo, false) });
    }
    return lista.sort((a, b) => minutos(a.hora) - minutos(b.hora));
  }
  const acharOcorrencia = (chave) => ocorrencias(chave.split("|")[2]).find((o) => o.chave === chave);

  function textoRepeticao(s) {
    let t = todoDia(s.dia);
    if (s.inicio && s.inicio > hojeISO()) t += `, a partir de ${dataBR(s.inicio)}`;
    if (s.fim) t += `, até ${dataBR(s.fim)}`;
    return t;
  }

  // ---------- estado da tela ----------
  let vista = "mes";
  let mes = null; // { a, m }
  let diaSel = null;

  function render() {
    if (!mes) irPara(hojeISO());
    const t = new Date(mes.a, mes.m, 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
    $("cal-titulo").textContent = maiuscula(t);
    $("ag-vista-mes").hidden = vista !== "mes";
    $("ag-vista-lista").hidden = vista !== "lista";
    document.querySelectorAll("[data-vista]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.vista === vista)));
    if (vista === "mes") renderMes();
    else renderLista();
    renderLegenda();
  }

  function irPara(iso) {
    mes = { a: Number(iso.slice(0, 4)), m: Number(iso.slice(5, 7)) - 1 };
    diaSel = iso;
  }

  function chip(o) {
    return `<button type="button" class="adm-ag-chip${o.semanal ? "" : " unico"}" style="--c:${o.cat.cor}" data-oc="${esc(o.chave)}" title="${esc(`${o.hora} ${o.titulo}`)}">
      <i></i><b>${esc(o.hora)}</b><span>${esc(o.titulo)}</span></button>`;
  }

  function renderMes() {
    const { a, m } = mes;
    const hoje = hojeISO();
    const primeiro = isoDe(a, m, 1);
    let iso = somarDias(primeiro, -diaDaSemana(primeiro));
    const ultimo = isoDe(a, m, new Date(a, m + 1, 0).getDate());
    let html = "";
    while (iso <= ultimo || diaDaSemana(iso) !== 0) {
      const ocs = ocorrencias(iso);
      const d = Number(iso.slice(8));
      const fora = iso.slice(5, 7) !== pad(m + 1);
      const classes = ["adm-ag-cel", fora && "fora", iso === hoje && "hoje", iso === diaSel && "sel", ocs.length && "tem"].filter(Boolean).join(" ");
      const mais = ocs.length > 3 ? `<span class="adm-ag-mais">+${ocs.length - 3} mais</span>` : "";
      const pontos = [...new Set(ocs.map((o) => o.cat.cor))].slice(0, 4).map((c) => `<i style="--c:${c}"></i>`).join("");
      html += `<div class="${classes}" data-dia="${iso}">
        <button type="button" class="adm-ag-num" aria-label="${esc(dataLonga(iso))}, ${ocs.length ? `${ocs.length} evento${ocs.length > 1 ? "s" : ""}` : "nenhum evento"}" aria-pressed="${iso === diaSel}">${d}</button>
        <div class="adm-ag-chips">${ocs.slice(0, 3).map(chip).join("")}${mais}</div>
        <span class="adm-ag-pontos" aria-hidden="true">${pontos}</span>
      </div>`;
      iso = somarDias(iso, 1);
    }
    $("cal-grade").innerHTML = html;
    renderDia();
  }

  function linhaEvento(o) {
    const extra = [o.cat.nome, o.local].filter(Boolean).map(esc).join(" · ");
    return `<button type="button" class="adm-ag-item" style="--c:${o.cat.cor}" data-oc="${esc(o.chave)}">
      <span class="adm-ag-item-hora">${esc(o.hora)}</span>
      <span class="adm-ag-item-barra"></span>
      <span class="adm-ag-item-info">
        <strong>${esc(o.titulo)}</strong>
        <small>${o.semanal ? `<i class="fa-solid fa-repeat" title="Repete toda semana"></i> ` : ""}${extra}${o.alterado ? ' · <em>alterado neste dia</em>' : ""}</small>
      </span>
      <i class="fa-solid fa-chevron-right adm-ag-item-seta" aria-hidden="true"></i>
    </button>`;
  }

  function renderDia() {
    $("cal-dia-titulo").textContent = dataLonga(diaSel, true);
    const ocs = ocorrencias(diaSel);
    $("cal-dia-lista").innerHTML = ocs.length ? ocs.map(linhaEvento).join("") : '<p class="adm-vazio">Nada programado neste dia.</p>';
  }

  // Lista (como a "Programação" do Google): do mês mostrado, a partir de hoje se for o mês atual.
  function renderLista() {
    const { a, m } = mes;
    const hoje = hojeISO();
    let iso = isoDe(a, m, 1);
    if (iso < hoje && hoje.slice(0, 7) === iso.slice(0, 7)) iso = hoje;
    const ultimo = isoDe(a, m, new Date(a, m + 1, 0).getDate());
    let html = "";
    for (; iso <= ultimo; iso = somarDias(iso, 1)) {
      const ocs = ocorrencias(iso);
      if (!ocs.length) continue;
      const u = utc(iso);
      const sem = u.toLocaleDateString("pt-BR", { timeZone: "UTC", weekday: "short" }).replace(".", "");
      html += `<div class="adm-ag-grupo${iso === hoje ? " hoje" : ""}">
        <div class="adm-ag-grupo-data"><b>${u.getUTCDate()}</b><small>${sem}</small></div>
        <div class="adm-ag-itens">${ocs.map(linhaEvento).join("")}</div>
      </div>`;
    }
    $("cal-lista").innerHTML = html || '<p class="adm-vazio">Nada programado neste mês.</p>';
  }

  function renderLegenda() {
    $("cal-legenda").innerHTML = categorias.map((c) => `<span><i style="--c:${c.cor}"></i>${esc(c.nome)}</span>`).join("");
  }

  async function carregar() {
    $("cal-dia-lista").innerHTML = '<p class="adm-vazio">Carregando…</p>';
    try {
      let cats;
      [semanais, especiais, cats] = await Promise.all([
        IBJ.api("/api/eventos?semanais=1"),
        IBJ.api("/api/eventos"),
        IBJ.api("/api/eventos?categorias=1"),
      ]);
      if (Array.isArray(cats) && cats.length) categorias = cats;
      render();
    } catch (falha) {
      $("cal-dia-lista").innerHTML = "";
      IBJ.toast(falha.message || "Não foi possível carregar a agenda.", "erro");
    }
  }

  // ---------- navegação ----------
  $("cal-hoje").addEventListener("click", () => { irPara(hojeISO()); render(); });
  const mudarMes = (n) => {
    const d = new Date(mes.a, mes.m + n, 1);
    mes = { a: d.getFullYear(), m: d.getMonth() };
    // mantém um dia selecionado dentro do mês mostrado
    const hoje = hojeISO();
    diaSel = hoje.slice(0, 7) === isoDe(mes.a, mes.m, 1).slice(0, 7) ? hoje : isoDe(mes.a, mes.m, 1);
    render();
  };
  $("cal-ant").addEventListener("click", () => mudarMes(-1));
  $("cal-prox").addEventListener("click", () => mudarMes(1));
  document.querySelectorAll("[data-vista]").forEach((b) =>
    b.addEventListener("click", () => { vista = b.dataset.vista; render(); })
  );

  $("gestao-agenda").addEventListener("click", (e) => {
    const oc = e.target.closest("[data-oc]");
    if (oc) {
      const o = acharOcorrencia(oc.dataset.oc);
      if (o) abrirDetalhe(o);
      return;
    }
    const cel = e.target.closest(".adm-ag-cel");
    if (cel) {
      const iso = cel.dataset.dia;
      if (iso.slice(0, 7) !== isoDe(mes.a, mes.m, 1).slice(0, 7)) irPara(iso);
      diaSel = iso;
      renderMes();
      // no celular, leva até a lista do dia
      if (window.matchMedia("(max-width: 767.98px)").matches) $("cal-dia-titulo").scrollIntoView({ behavior: "smooth", block: "start" });
    }
  });

  $("cal-criar").addEventListener("click", () => abrirForm(null, diaSel && diaSel >= hojeISO() ? diaSel : hojeISO()));
  $("cal-novo").addEventListener("click", () => abrirForm(null, diaSel));

  // ---------- trocar de uma janela para outra sem empilhar ----------
  function trocarModal(de, para) {
    return new Promise((resolve) => {
      const el = $(de);
      if (!el.classList.contains("show")) { if (para) bootstrap.Modal.getOrCreateInstance($(para)).show(); return resolve(); }
      el.addEventListener("hidden.bs.modal", () => { if (para) bootstrap.Modal.getOrCreateInstance($(para)).show(); resolve(); }, { once: true });
      bootstrap.Modal.getOrCreateInstance(el).hide();
    });
  }

  // ---------- detalhes ----------
  let ocDetalhe = null;
  function abrirDetalhe(o) {
    ocDetalhe = o;
    $("det-cor").style.setProperty("--c", o.cat.cor);
    $("det-titulo").textContent = o.titulo;
    $("det-quando").textContent = `${dataLonga(o.data, true)} · ${o.hora}`;
    const linhas = [];
    if (o.semanal) {
      linhas.push(["fa-solid fa-repeat", esc(textoRepeticao(o.serie))]);
      if (o.alterado) linhas.push(["fa-solid fa-pen", `Alterado só neste dia <span class="adm-sub">(normal: ${esc(o.serie.hora)} · ${esc(o.serie.titulo)})</span>`]);
    }
    linhas.push(["fa-solid fa-tag", `<span class="adm-ponto" style="--c:${o.cat.cor}"></span>${esc(o.cat.nome)}`]);
    if (o.local) linhas.push(["fa-solid fa-location-dot", esc(o.local)]);
    $("det-info").innerHTML = linhas.map(([i, t]) => `<p class="adm-det-info"><i class="${i}" aria-hidden="true"></i><span>${t}</span></p>`).join("");
    bootstrap.Modal.getOrCreateInstance($("modal-detalhe")).show();
  }
  $("det-editar").addEventListener("click", async () => { await trocarModal("modal-detalhe"); abrirForm(ocDetalhe); });
  $("det-excluir").addEventListener("click", async () => { await trocarModal("modal-detalhe"); excluir(ocDetalhe); });

  // ---------- pergunta: este / este e os seguintes / todos ----------
  const formEscopo = $("form-escopo");
  let respostaEscopo = null;
  function perguntarEscopo(acao, voltarPara) {
    $("escopo-titulo").textContent = acao === "excluir" ? "Excluir evento recorrente" : "Editar evento recorrente";
    formEscopo.querySelector('input[value="este"]').checked = true;
    return new Promise(async (resolve) => {
      respostaEscopo = resolve;
      if (voltarPara) await trocarModal(voltarPara, "modal-escopo");
      else bootstrap.Modal.getOrCreateInstance($("modal-escopo")).show();
    }).then(async (escopo) => {
      // cancelou a pergunta de edição: volta para o formulário como estava
      if (!escopo && voltarPara) bootstrap.Modal.getOrCreateInstance($(voltarPara)).show();
      return escopo;
    });
  }
  formEscopo.addEventListener("submit", (e) => {
    e.preventDefault();
    const r = respostaEscopo;
    respostaEscopo = null;
    const escopo = formEscopo.querySelector('input[name="escopo"]:checked').value;
    trocarModal("modal-escopo").then(() => r && r(escopo));
  });
  $("modal-escopo").addEventListener("hidden.bs.modal", () => {
    if (respostaEscopo) { const r = respostaEscopo; respostaEscopo = null; r(null); }
  });

  // ---------- aviso com "Desfazer" ----------
  function avisoDesfazer(texto, desfazer) {
    const el = document.createElement("div");
    el.className = "adm-toast adm-toast-ok";
    el.setAttribute("role", "status");
    el.innerHTML = '<i class="fa-solid fa-circle-check"></i><span></span><button type="button" class="adm-toast-acao">Desfazer</button>';
    el.querySelector("span").textContent = texto;
    const sair = () => { el.classList.add("saindo"); setTimeout(() => el.remove(), 400); };
    el.querySelector("button").addEventListener("click", async () => {
      sair();
      try { await desfazer(); IBJ.toast("Pronto, desfeito."); carregar(); } catch (f) { IBJ.toast(f.message, "erro"); }
    });
    $("toasts").append(el);
    setTimeout(sair, 7000);
  }

  // ---------- excluir ----------
  async function excluir(o) {
    try {
      if (o.semanal) {
        const escopo = await perguntarEscopo("excluir");
        if (!escopo) return;
        await IBJ.api("/api/eventos", { metodo: "DELETE", corpo: { id: o.serie.id, escopo, data: o.data } });
        if (escopo === "este") {
          avisoDesfazer(`"${o.titulo}" removido de ${dataBR(o.data).slice(0, 5)}.`, () =>
            IBJ.api("/api/eventos", { metodo: "PUT", corpo: { id: o.serie.id, removerExcecao: o.data } })
          );
        } else {
          IBJ.toast(escopo === "todos" ? `"${o.serie.titulo}" excluído de todas as semanas.` : `"${o.titulo}" excluído deste dia em diante.`);
        }
      } else {
        const ok = await IBJ.confirmar({ titulo: "Excluir este evento?", texto: `"${o.titulo}" sai da agenda do site.`, botao: "Excluir" });
        if (!ok) return;
        await IBJ.api("/api/eventos", { metodo: "DELETE", corpo: { id: o.ev.id } });
        const { id, ...copia } = o.ev;
        avisoDesfazer("Evento excluído.", () => IBJ.api("/api/eventos", { metodo: "POST", corpo: copia }));
      }
      carregar();
    } catch (falha) {
      IBJ.toast(falha.message, "erro");
    }
  }

  // ---------- formulário (criar / editar) ----------
  const form = $("form-evento");
  const erro = $("evento-erro");
  let ocForm = null; // ocorrência em edição (null = novo)

  function preencherCategorias() {
    $("ev-categoria").innerHTML = categorias.map((c) => `<option value="${esc(c.id)}">${esc(c.nome)}</option>`).join("");
  }
  function mostrarCorCategoria() {
    const c = categorias.find((x) => x.id === $("ev-categoria").value);
    $("ev-categoria-cor").style.setProperty("--c", c ? c.cor : "#ccc");
  }
  $("ev-categoria").addEventListener("change", mostrarCorCategoria);

  function mostrarFim() {
    $("ev-fim-bloco").hidden = $("ev-repetir").value !== "semanal";
    $("ev-fim").min = $("ev-data").value || "";
  }
  function atualizarRepeticao() {
    mostrarFim();
    const data = $("ev-data").value;
    $("ev-repetir").querySelector('[value="semanal"]').textContent = data ? `Toda semana, ${todoDia(diaDaSemana(data)).toLowerCase().replace(/^tod[ao] /, "")}` : "Toda semana";
    mostrarConflito();
  }
  $("ev-data").addEventListener("change", atualizarRepeticao);
  $("ev-repetir").addEventListener("change", () => {
    // categoria sugerida muda junto, se a pessoa ainda não escolheu outra
    if (!ocForm && !$("ev-categoria").dataset.mexeu) {
      $("ev-categoria").value = categoriaDe(null, $("ev-repetir").value === "semanal").id;
      mostrarCorCategoria();
    }
    mostrarFim();
    mostrarConflito();
  });
  $("ev-categoria").addEventListener("change", () => ($("ev-categoria").dataset.mexeu = "1"));

  function abrirForm(o, dataInicial) {
    ocForm = o;
    form.reset();
    delete $("ev-categoria").dataset.mexeu;
    IBJ.mostrarErro(erro, "");
    preencherCategorias();
    $("modal-evento-titulo").textContent = o ? "Editar evento" : "Novo evento";
    if (o) {
      $("ev-titulo").value = o.titulo;
      $("ev-data").value = o.data;
      $("ev-hora").value = horaParaCampo(o.hora);
      $("ev-repetir").value = o.semanal ? "semanal" : "nao";
      $("ev-categoria").value = o.cat.id;
      $("ev-local").value = o.local || "";
      $("ev-fim").value = (o.semanal && o.serie.fim) || "";
    } else {
      $("ev-data").value = dataInicial || hojeISO();
      $("ev-hora").value = "19:00";
      $("ev-categoria").value = categoriaDe(null, false).id;
    }
    atualizarRepeticao();
    mostrarCorCategoria();
    bootstrap.Modal.getOrCreateInstance($("modal-evento")).show();
  }
  $("modal-evento").addEventListener("shown.bs.modal", () => { if (!ocForm) $("ev-titulo").focus(); });

  // evento de uma data só num dia que já tem culto que se repete: oferece cancelar o culto nesse dia
  function mostrarConflito() {
    const data = $("ev-data").value;
    const deUmDia = $("ev-repetir").value === "nao";
    const cultos = deUmDia && data
      ? semanais.filter((s) => s.dia === diaDaSemana(data) && (!s.inicio || data >= s.inicio) && (!s.fim || data <= s.fim) && !(ocForm && ocForm.semanal && ocForm.serie.id === s.id))
      : [];
    $("ev-conflito").hidden = !cultos.length;
    $("ev-conflito-lista").innerHTML = cultos.map((c) => {
      const cancelado = !!(c.excecoes && c.excecoes[data] && c.excecoes[data].cancelado);
      return `<div class="form-check">
        <input class="form-check-input" type="checkbox" id="conf-${esc(c.id)}" data-culto="${esc(c.id)}" data-antes="${cancelado ? 1 : 0}"${cancelado ? " checked" : ""}>
        <label class="form-check-label" for="conf-${esc(c.id)}">Cancelar <strong>${esc(c.titulo)}</strong> (${esc(c.hora)}) neste dia</label>
      </div>`;
    }).join("");
  }
  async function aplicarConflitos(data) {
    for (const caixa of $("ev-conflito-lista").querySelectorAll("input[data-culto]")) {
      const antes = caixa.dataset.antes === "1";
      if (caixa.checked === antes) continue;
      const corpo = caixa.checked ? { id: caixa.dataset.culto, excecao: { data, cancelado: true } } : { id: caixa.dataset.culto, removerExcecao: data };
      await IBJ.api("/api/eventos", { metodo: "PUT", corpo });
    }
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    IBJ.mostrarErro(erro, "");
    const d = {
      titulo: $("ev-titulo").value.trim(),
      data: $("ev-data").value,
      hora: $("ev-hora").value ? campoParaHora($("ev-hora").value) : "",
      tipo: $("ev-categoria").value,
      local: $("ev-local").value.trim(),
      semanal: $("ev-repetir").value === "semanal",
      fim: $("ev-repetir").value === "semanal" ? $("ev-fim").value : "",
    };
    if (!d.titulo) { $("ev-titulo").focus(); return IBJ.mostrarErro(erro, "Dê um título ao evento."); }
    if (!d.data) return IBJ.mostrarErro(erro, "Escolha a data.");
    if (!d.hora) return IBJ.mostrarErro(erro, "Escolha o horário.");
    if (d.fim && d.fim < d.data) return IBJ.mostrarErro(erro, "\"Repete até\" precisa ser depois da data do evento.");
    const campos = { titulo: d.titulo, hora: d.hora, tipo: d.tipo, local: d.local };
    const o = ocForm;

    // evento que se repete: primeiro pergunta o alcance da mudança
    let escopo = null;
    if (o && o.semanal) {
      const igual = d.semanal && d.titulo === o.titulo && d.data === o.data && d.hora === o.hora && d.tipo === o.cat.id && d.local === (o.local || "") && d.fim === (o.serie.fim || "");
      if (igual) return trocarModal("modal-evento");
      escopo = await perguntarEscopo("editar", "modal-evento");
      if (!escopo) return;
    }

    const botao = $("evento-botao");
    IBJ.ocupado(botao, true);
    try {
      const api = (metodo, corpo) => IBJ.api("/api/eventos", { metodo, corpo });
      if (!o) {
        await api("POST", d.semanal ? { ...campos, dia: diaDaSemana(d.data), inicio: d.data, fim: d.fim } : { ...campos, data: d.data });
      } else if (!o.semanal) {
        if (d.semanal) {
          // passou a se repetir: vira uma série que começa nesta data
          await api("POST", { ...campos, dia: diaDaSemana(d.data), inicio: d.data, fim: d.fim });
          await api("DELETE", { id: o.ev.id });
        } else {
          await api("PUT", { ...campos, id: o.ev.id, data: d.data });
        }
      } else if (!d.semanal) {
        // deixou de se repetir: sai da série (no alcance escolhido) e fica só nesta data
        await api("DELETE", { id: o.serie.id, escopo, data: o.data });
        await api("POST", { ...campos, data: d.data });
      } else {
        // "Repete até" vale para a série (todos / seguintes); "este evento" só muda o dia escolhido
        await api("PUT", { ...campos, id: o.serie.id, escopo, data: o.data, novaData: d.data, dia: diaDaSemana(d.data), fim: d.fim });
      }
      if (!d.semanal) await aplicarConflitos(d.data);
      await trocarModal("modal-evento");
      IBJ.toast(!o ? "Evento criado." : escopo === "este" ? "Alterado só neste dia." : escopo === "seguintes" ? "Alterado deste dia em diante." : "Alterações salvas.");
      irPara(d.data);
      carregar();
    } catch (falha) {
      if (!$("modal-evento").classList.contains("show")) bootstrap.Modal.getOrCreateInstance($("modal-evento")).show();
      IBJ.mostrarErro(erro, falha.message);
    } finally {
      IBJ.ocupado(botao, false);
    }
  });

  // ---------- categorias ----------
  const formCat = $("form-categorias");
  const erroCat = $("categorias-erro");

  function usosDe(id) {
    return semanais.filter((e) => categoriaDe(e.tipo, true).id === id).length + especiais.filter((e) => categoriaDe(e.tipo, false).id === id).length;
  }

  function linhaCategoria(c) {
    const usos = c.id ? usosDe(c.id) : 0;
    return `<div class="adm-cat-item" data-id="${esc(c.id || "")}">
      <input type="color" value="${esc(c.cor)}" aria-label="Cor de ${esc(c.nome || "nova categoria")}">
      <input type="text" class="form-control" value="${esc(c.nome)}" maxlength="40" placeholder="Nome (ex.: Jovens)" aria-label="Nome da categoria">
      <span class="adm-cat-uso">${usos ? `${usos} evento${usos > 1 ? "s" : ""}` : "sem uso"}</span>
      <button type="button" class="adm-btn-icone adm-btn-icone-perigo" data-cat-apagar title="Apagar categoria" aria-label="Apagar a categoria ${esc(c.nome)}"><i class="fa-regular fa-trash-can"></i></button>
    </div>`;
  }

  $("cal-categorias").addEventListener("click", () => {
    $("lista-categorias").innerHTML = categorias.map(linhaCategoria).join("");
    IBJ.mostrarErro(erroCat, "");
    bootstrap.Modal.getOrCreateInstance($("modal-categorias")).show();
  });

  $("cat-adicionar").addEventListener("click", () => {
    const sugestoes = ["#0d9488", "#7c3aed", "#ea580c", "#0284c7", "#be123c", "#65a30d", "#a16207", "#475569"];
    const usadas = new Set([...$("lista-categorias").querySelectorAll('input[type="color"]')].map((i) => i.value.toLowerCase()));
    const cor = sugestoes.find((c) => !usadas.has(c)) || "#475569";
    $("lista-categorias").insertAdjacentHTML("beforeend", linhaCategoria({ id: "", nome: "", cor }));
    $("lista-categorias").lastElementChild.querySelector('input[type="text"]').focus();
  });

  $("lista-categorias").addEventListener("click", (e) => {
    const b = e.target.closest("[data-cat-apagar]");
    if (!b) return;
    const linha = b.closest(".adm-cat-item");
    const usos = linha.dataset.id ? usosDe(linha.dataset.id) : 0;
    if (usos) {
      const nome = linha.querySelector('input[type="text"]').value.trim() || "Esta categoria";
      return IBJ.mostrarErro(erroCat, `"${nome}" está em ${usos} evento(s). Mude a categoria deles antes de apagar.`);
    }
    linha.remove(); // só vale ao salvar; "Cancelar" desfaz
  });

  formCat.addEventListener("submit", async (e) => {
    e.preventDefault();
    IBJ.mostrarErro(erroCat, "");
    const lista = [...$("lista-categorias").querySelectorAll(".adm-cat-item")].map((l) => ({
      id: l.dataset.id || undefined,
      nome: l.querySelector('input[type="text"]').value.trim(),
      cor: l.querySelector('input[type="color"]').value,
    }));
    if (!lista.length) return IBJ.mostrarErro(erroCat, "Deixe pelo menos uma categoria.");
    const semNome = lista.findIndex((c) => !c.nome);
    if (semNome !== -1) {
      $("lista-categorias").children[semNome].querySelector('input[type="text"]').focus();
      return IBJ.mostrarErro(erroCat, "Toda categoria precisa de um nome.");
    }
    const b = $("cat-salvar");
    IBJ.ocupado(b, true);
    try {
      categorias = await IBJ.api("/api/eventos", { metodo: "PUT", corpo: { categorias: lista } });
      await trocarModal("modal-categorias");
      IBJ.toast("Categorias salvas.");
      render();
    } catch (falha) {
      IBJ.mostrarErro(erroCat, falha.message);
    } finally {
      IBJ.ocupado(b, false);
    }
  });

  IBJ.secoes.agenda = { carregar };
})();
