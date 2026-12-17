// Agenda: cultos semanais e eventos especiais. Criar, editar e excluir.
(function () {
  const $ = (id) => document.getElementById(id);
  const DIAS = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];
  // Categorias (nome e cor) vêm de /api/eventos?categorias=1; estas são só a reserva.
  let categorias = [
    { id: "manha", nome: "EBD", cor: "#f5a623" },
    { id: "noite", nome: "Louvor e Adoração", cor: "#4b4ba8" },
    { id: "estudo", nome: "Oração", cor: "#38a73a" },
    { id: "especial", nome: "Evento especial", cor: "#d6336c" },
  ];
  // categoria de um evento; sem categoria (ou apagada) cai na padrão de cada lista
  function categoriaDe(ev, semanal) {
    const achar = (id) => categorias.find((c) => c.id === id);
    return achar(ev.tipo) || achar(semanal ? "noite" : "especial") || categorias[0] || { id: "", nome: "", cor: "#888888" };
  }

  let semanais = [];
  let especiais = [];
  let editando = null; // { id, semanal } ou null para novo

  const modal = new bootstrap.Modal($("modal-evento"));
  const form = $("form-evento");
  const erro = $("evento-erro");

  // hoje no horário de Natal/RN
  const hojeISO = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);

  function dataLonga(iso) {
    const [a, m, d] = iso.split("-").map(Number);
    return new Date(a, m - 1, d).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  }

  function caixaData(iso, cor) {
    const [a, m, d] = iso.split("-").map(Number);
    const mes = new Date(a, m - 1, d).toLocaleDateString("pt-BR", { month: "short" }).replace(".", "");
    return `<div class="adm-ev-data" style="--c:${cor}"><b>${d}</b><small>${mes}</small></div>`;
  }

  function item(ev, semanal) {
    const cat = categoriaDe(ev, semanal);
    const esquerda = semanal
      ? `<div class="adm-ev-data adm-ev-hora" style="--c:${cat.cor}"><b>${IBJ.escapar(ev.hora)}</b></div>`
      : caixaData(ev.data, cat.cor);
    const detalhe = semanal
      ? `<span class="adm-ponto" style="--c:${cat.cor}"></span>${IBJ.escapar(cat.nome)}`
      : `${IBJ.escapar(dataLonga(ev.data))} · ${IBJ.escapar(ev.hora)} · <span class="adm-ponto" style="--c:${cat.cor}"></span>${IBJ.escapar(cat.nome)}`;
    return `<div class="adm-ev-item" data-id="${IBJ.escapar(ev.id)}" data-semanal="${semanal ? 1 : 0}">
      ${esquerda}
      <div class="adm-ev-info">
        <strong>${IBJ.escapar(ev.titulo)}</strong>
        <span>${detalhe}${ev.local ? ` · <i class="fa-solid fa-location-dot"></i> ${IBJ.escapar(ev.local)}` : ""}</span>
      </div>
      <div class="adm-ev-acoes">
        ${semanal ? `<button type="button" class="adm-btn-icone" data-acao="dia" title="Mudar só em um dia" aria-label="Mudar ${IBJ.escapar(ev.titulo)} só em um dia"><i class="fa-regular fa-calendar-xmark"></i></button>` : ""}
        <button type="button" class="adm-btn-icone" data-acao="editar" title="Editar" aria-label="Editar ${IBJ.escapar(ev.titulo)}"><i class="fa-regular fa-pen-to-square"></i></button>
        <button type="button" class="adm-btn-icone adm-btn-icone-perigo" data-acao="excluir" title="Excluir" aria-label="Excluir ${IBJ.escapar(ev.titulo)}"><i class="fa-regular fa-trash-can"></i></button>
      </div>
    </div>${semanal ? listaExcecoes(ev) : ""}`;
  }

  // "24/12 (qua) — não acontece", só de hoje em diante
  function listaExcecoes(ev) {
    const hoje = hojeISO();
    const datas = Object.keys(ev.excecoes || {}).filter((d) => d >= hoje).sort();
    if (!datas.length) return "";
    return `<ul class="adm-excecoes" aria-label="Mudanças de um dia em ${IBJ.escapar(ev.titulo)}">${datas.map((d) => {
      const x = ev.excecoes[d];
      const [a, m, dia] = d.split("-").map(Number);
      const rotulo = new Date(a, m - 1, dia).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", weekday: "short" }).replace(".", "");
      const texto = x.cancelado
        ? "não acontece"
        : `${IBJ.escapar(x.hora)} · ${IBJ.escapar(x.titulo)}${x.local ? ` · ${IBJ.escapar(x.local)}` : ""}`;
      return `<li class="${x.cancelado ? "cancelado" : ""}">
        <i class="fa-solid ${x.cancelado ? "fa-ban" : "fa-pen"}"></i>
        <span><b>${rotulo}</b> — ${texto}</span>
        <button type="button" class="adm-btn-icone" data-desfazer="${d}" data-culto="${IBJ.escapar(ev.id)}" title="Desfazer" aria-label="Desfazer a mudança de ${rotulo}"><i class="fa-solid fa-xmark"></i></button>
      </li>`;
    }).join("")}</ul>`;
  }

  function render() {
    // semanais agrupados por dia
    if (!semanais.length) {
      $("lista-semanais").innerHTML = '<p class="adm-vazio">Nenhum culto semanal. O calendário do site vai mostrar só os eventos especiais.</p>';
    } else {
      const grupos = [];
      for (let d = 0; d < 7; d++) {
        const doDia = semanais.filter((e) => e.dia === d);
        if (doDia.length) grupos.push(`<h3 class="adm-lista-grupo">${DIAS[d]}</h3>${doDia.map((e) => item(e, true)).join("")}`);
      }
      $("lista-semanais").innerHTML = grupos.join("");
    }

    const hoje = hojeISO();
    const proximos = especiais.filter((e) => e.data >= hoje);
    const passados = especiais.filter((e) => e.data < hoje).reverse();
    $("lista-eventos").innerHTML = proximos.length
      ? proximos.map((e) => item(e, false)).join("")
      : '<p class="adm-vazio">Nenhum evento especial programado.</p>';
    $("eventos-passados-bloco").hidden = !passados.length;
    $("lista-passados").innerHTML = passados.map((e) => item(e, false)).join("");
    $("ver-passados").querySelector("span").textContent =
      `${$("lista-passados").hidden ? "Mostrar" : "Esconder"} eventos que já passaram (${passados.length})`;
    renderCalendario();
  }

  async function carregar() {
    $("lista-semanais").innerHTML = $("lista-eventos").innerHTML = '<p class="adm-vazio">Carregando…</p>';
    try {
      let cats;
      [semanais, especiais, cats] = await Promise.all([
        IBJ.api("/api/eventos?semanais=1"),
        IBJ.api("/api/eventos"),
        IBJ.api("/api/eventos?categorias=1"),
      ]);
      if (Array.isArray(cats) && cats.length) categorias = cats;
      render();
      renderCategorias();
    } catch (falha) {
      $("lista-semanais").innerHTML = $("lista-eventos").innerHTML = "";
      IBJ.toast(falha.message || "Não foi possível carregar a agenda.", "erro");
    }
  }

  $("ver-passados").addEventListener("click", () => {
    const lista = $("lista-passados");
    lista.hidden = !lista.hidden;
    $("ver-passados").setAttribute("aria-expanded", String(!lista.hidden));
    $("ver-passados").querySelector("i").className = `fa-solid ${lista.hidden ? "fa-chevron-down" : "fa-chevron-up"} me-1`;
    render();
  });

  // ---------- janela de novo/editar ----------
  const tipoMarcado = () => form.querySelector('input[name="ev-tipo"]:checked').value;
  function ajustarTipo() {
    const tipo = tipoMarcado();
    form.querySelectorAll("[data-so]").forEach((el) => (el.hidden = el.dataset.so !== tipo));
  }
  form.querySelectorAll('input[name="ev-tipo"]').forEach((r) => r.addEventListener("change", ajustarTipo));
  // novo evento: ao trocar entre semanal/especial, sugere a categoria padrão de cada um
  form.querySelectorAll('input[name="ev-tipo"]').forEach((r) => r.addEventListener("change", () => {
    if (!editando) $("ev-categoria").value = categoriaDe({}, tipoMarcado() === "semanal").id;
    mostrarCorCategoria();
  }));

  function preencherSelectCategorias() {
    $("ev-categoria").innerHTML = categorias
      .map((c) => `<option value="${IBJ.escapar(c.id)}">${IBJ.escapar(c.nome)}</option>`)
      .join("");
  }
  function mostrarCorCategoria() {
    const c = categorias.find((x) => x.id === $("ev-categoria").value);
    $("ev-categoria-cor").style.setProperty("--c", c ? c.cor : "#ccc");
  }
  $("ev-categoria").addEventListener("change", mostrarCorCategoria);

  function abrir(ev, semanal) {
    editando = ev ? { id: ev.id, semanal } : null;
    form.reset();
    IBJ.mostrarErro(erro, "");
    form.querySelector(`input[name="ev-tipo"][value="${semanal ? "semanal" : "especial"}"]`).checked = true;
    // ao editar, não dá para trocar entre especial e semanal
    $("ev-tipo-bloco").hidden = !!ev;
    $("modal-evento-titulo").textContent = ev
      ? semanal ? "Editar culto semanal" : "Editar evento especial"
      : semanal ? "Novo culto semanal" : "Novo evento especial";
    preencherSelectCategorias();
    if (ev) {
      $("ev-hora").value = ev.hora;
      $("ev-titulo").value = ev.titulo;
      $("ev-local").value = ev.local || "";
      if (semanal) $("ev-dia").value = String(ev.dia);
      else $("ev-data").value = ev.data;
      $("ev-categoria").value = categoriaDe(ev, semanal).id;
    } else {
      $("ev-categoria").value = categoriaDe({}, semanal).id;
    }
    ajustarTipo();
    mostrarCorCategoria();
    mostrarConflito();
    modal.show();
  }

  // ---------- evento especial num dia que já tem culto semanal ----------
  const diaDaSemana = (iso) => new Date(`${iso}T12:00:00Z`).getUTCDay();

  function mostrarConflito() {
    const data = $("ev-data").value;
    const cultos = tipoMarcado() === "especial" && data ? semanais.filter((c) => c.dia === diaDaSemana(data)) : [];
    $("ev-conflito").hidden = !cultos.length;
    $("ev-conflito-lista").innerHTML = cultos.map((c) => {
      const cancelado = !!(c.excecoes && c.excecoes[data] && c.excecoes[data].cancelado);
      const idCampo = `conf-${IBJ.escapar(c.id)}`;
      return `<div class="form-check">
        <input class="form-check-input" type="checkbox" id="${idCampo}" data-culto="${IBJ.escapar(c.id)}" data-antes="${cancelado ? 1 : 0}"${cancelado ? " checked" : ""}>
        <label class="form-check-label" for="${idCampo}">Cancelar <strong>${IBJ.escapar(c.titulo)}</strong> (${IBJ.escapar(c.hora)}) neste dia</label>
      </div>`;
    }).join("");
  }
  $("ev-data").addEventListener("change", mostrarConflito);
  form.querySelectorAll('input[name="ev-tipo"]').forEach((r) => r.addEventListener("change", mostrarConflito));

  // grava só o que mudou nas caixinhas
  async function aplicarConflitos(data) {
    for (const caixa of $("ev-conflito-lista").querySelectorAll("input[data-culto]")) {
      const antes = caixa.dataset.antes === "1";
      if (caixa.checked === antes) continue;
      const corpo = caixa.checked
        ? { id: caixa.dataset.culto, excecao: { data, cancelado: true } }
        : { id: caixa.dataset.culto, removerExcecao: data };
      await IBJ.api("/api/eventos", { metodo: "PUT", corpo });
    }
  }

  // ---------- culto semanal: mudar só em um dia ----------
  const modalExc = new bootstrap.Modal($("modal-excecao"));
  const formExc = $("form-excecao");
  let cultoExc = null;
  const tipoExc = () => formExc.querySelector('input[name="exc-tipo"]:checked').value;
  const ajustarExc = () => ($("exc-campos").hidden = tipoExc() !== "alterado");
  formExc.querySelectorAll('input[name="exc-tipo"]').forEach((r) => r.addEventListener("change", ajustarExc));

  // próxima data (a partir de hoje) que cai no dia do culto
  function proximaData(dia) {
    const d = new Date(`${hojeISO()}T12:00:00Z`);
    while (d.getUTCDay() !== dia) d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
  }

  // data e tipo opcionais: vindo do calendário, já abre no dia e em "acontece diferente"
  function abrirExcecao(culto, data, tipo) {
    cultoExc = culto;
    formExc.reset();
    IBJ.mostrarErro($("exc-erro"), "");
    const exc = data && culto.excecoes && culto.excecoes[data];
    $("exc-culto").textContent = `${culto.titulo} · ${DIAS[culto.dia]}, ${culto.hora}`;
    $("exc-data").value = data || proximaData(culto.dia);
    $("exc-data").min = data && data < hojeISO() ? data : hojeISO();
    $("exc-data-dica").textContent = `Escolha uma ${DIAS[culto.dia].toLowerCase()}.`;
    $("exc-hora").value = (exc && exc.hora) || culto.hora;
    $("exc-titulo").value = (exc && exc.titulo) || culto.titulo;
    $("exc-local").value = (exc && !exc.cancelado ? exc.local : culto.local) || "";
    if (tipo) formExc.querySelector(`input[name="exc-tipo"][value="${tipo}"]`).checked = true;
    ajustarExc();
    modalExc.show();
  }

  // ---------- calendário: ver e mudar um dia de cada vez ----------
  let mesCal = null; // primeiro dia do mês mostrado
  let diaSel = null; // AAAA-MM-DD
  const pad = (n) => String(n).padStart(2, "0");
  const isoDe = (a, m, d) => `${a}-${pad(m + 1)}-${pad(d)}`;
  const dataBR = (iso) => iso.split("-").reverse().slice(0, 2).join("/");

  // Tudo o que existe num dia, inclusive cultos cancelados só nele.
  function doDia(iso) {
    const dia = diaDaSemana(iso);
    const lista = semanais
      .filter((c) => c.dia === dia)
      .map((c) => {
        const exc = c.excecoes && c.excecoes[iso];
        return {
          semanal: true,
          culto: c,
          cancelado: !!(exc && exc.cancelado),
          alterado: !!(exc && !exc.cancelado),
          hora: exc && !exc.cancelado ? exc.hora : c.hora,
          titulo: exc && !exc.cancelado ? exc.titulo : c.titulo,
          local: exc && !exc.cancelado ? exc.local : c.local,
          cor: categoriaDe(c, true).cor,
        };
      });
    especiais.filter((e) => e.data === iso).forEach((e) =>
      lista.push({ semanal: false, ev: e, hora: e.hora, titulo: e.titulo, local: e.local, cor: categoriaDe(e, false).cor })
    );
    const min = (h) => { const m = /(\d+)\s*[h:]\s*(\d+)?/.exec(h || ""); return m ? Number(m[1]) * 60 + Number(m[2] || 0) : 0; };
    return lista.sort((a, b) => min(a.hora) - min(b.hora));
  }

  function renderCalendario() {
    if (!mesCal) {
      const h = hojeISO();
      mesCal = { a: Number(h.slice(0, 4)), m: Number(h.slice(5, 7)) - 1 };
      diaSel = h;
    }
    const { a, m } = mesCal;
    const t = new Date(a, m, 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
    $("cal-titulo").textContent = t.charAt(0).toUpperCase() + t.slice(1);
    const hoje = hojeISO();
    const primeiro = new Date(a, m, 1).getDay();
    const total = new Date(a, m + 1, 0).getDate();
    let html = "<span></span>".repeat(primeiro);
    for (let d = 1; d <= total; d++) {
      const iso = isoDe(a, m, d);
      const itens = doDia(iso);
      const ativos = itens.filter((x) => !x.cancelado);
      const mudou = itens.some((x) => x.cancelado || x.alterado);
      const classes = [ativos.length && "tem", iso === hoje && "hoje", iso === diaSel && "sel", mudou && "mudou"].filter(Boolean).join(" ");
      const pontos = ativos.slice(0, 4).map((x) => `<i style="--c:${x.cor}"></i>`).join("");
      html += `<button type="button" class="${classes}" data-dia="${iso}" aria-pressed="${iso === diaSel}" aria-label="${d}, ${ativos.length} evento(s)${mudou ? ", com mudança" : ""}">${d}<span class="adm-cal-pontos">${pontos}</span></button>`;
    }
    $("cal-grade").innerHTML = html;
    renderDia();
  }

  function renderDia() {
    $("cal-dia-titulo").textContent = dataLonga(diaSel);
    const itens = doDia(diaSel);
    if (!itens.length) {
      $("cal-dia-lista").innerHTML = '<p class="adm-vazio">Nada programado neste dia.</p>';
      return;
    }
    $("cal-dia-lista").innerHTML = itens.map((x) => {
      const id = IBJ.escapar(x.semanal ? x.culto.id : x.ev.id);
      let nota;
      let acoes;
      if (!x.semanal) {
        nota = `Evento especial · ${IBJ.escapar(categoriaDe(x.ev, false).nome)}${x.local ? ` · ${IBJ.escapar(x.local)}` : ""}`;
        acoes = `<button type="button" class="btn adm-btn-secundario" data-dia-acao="editar-especial"><i class="fa-regular fa-pen-to-square me-1"></i>Editar</button>
          <button type="button" class="btn adm-btn-perigo-leve" data-dia-acao="excluir-especial"><i class="fa-regular fa-trash-can me-1"></i>Excluir</button>`;
      } else if (x.cancelado) {
        nota = `<span class="adm-dia-nota aviso"><i class="fa-solid fa-ban me-1"></i>Não acontece neste dia</span>`;
        acoes = `<button type="button" class="btn adm-btn-secundario" data-dia-acao="restaurar"><i class="fa-solid fa-rotate-left me-1"></i>Voltar a acontecer</button>`;
      } else {
        nota = x.alterado
          ? `<span class="adm-dia-nota aviso"><i class="fa-solid fa-pen me-1"></i>Mudado só neste dia (normal: ${IBJ.escapar(x.culto.hora)} · ${IBJ.escapar(x.culto.titulo)})</span>`
          : `<span class="adm-dia-nota">Culto semanal · ${[0, 6].includes(x.culto.dia) ? "todo" : "toda"} ${DIAS[x.culto.dia].toLowerCase()}${x.local ? ` · ${IBJ.escapar(x.local)}` : ""}</span>`;
        acoes = `<button type="button" class="btn adm-btn-perigo-leve" data-dia-acao="tirar"><i class="fa-solid fa-ban me-1"></i>Tirar deste dia</button>
          <button type="button" class="btn adm-btn-secundario" data-dia-acao="mudar"><i class="fa-regular fa-pen-to-square me-1"></i>Mudar só neste dia</button>
          ${x.alterado ? '<button type="button" class="btn adm-btn-secundario" data-dia-acao="restaurar"><i class="fa-solid fa-rotate-left me-1"></i>Desfazer mudança</button>' : ""}`;
      }
      return `<div class="adm-dia-item${x.cancelado ? " cancelado" : ""}" style="--c:${x.cor}" data-id="${id}" data-semanal="${x.semanal ? 1 : 0}">
        <div class="adm-dia-cabeca">
          <span class="adm-dia-hora">${IBJ.escapar(x.hora)}</span>
          <div><span class="adm-dia-titulo">${IBJ.escapar(x.titulo)}</span>${x.semanal ? nota : `<span class="adm-dia-nota">${nota}</span>`}</div>
        </div>
        <div class="adm-dia-acoes">${acoes}</div>
      </div>`;
    }).join("");
  }

  $("cal-grade").addEventListener("click", (e) => {
    const b = e.target.closest("[data-dia]");
    if (!b) return;
    diaSel = b.dataset.dia;
    renderCalendario();
  });
  const mudarMes = (n) => {
    const d = new Date(mesCal.a, mesCal.m + n, 1);
    mesCal = { a: d.getFullYear(), m: d.getMonth() };
    renderCalendario();
  };
  $("cal-ant").addEventListener("click", () => mudarMes(-1));
  $("cal-prox").addEventListener("click", () => mudarMes(1));

  $("cal-novo").addEventListener("click", () => {
    abrir(null, false);
    $("ev-data").value = diaSel;
    mostrarConflito();
  });

  $("cal-dia-lista").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-dia-acao]");
    const linha = b && b.closest(".adm-dia-item");
    if (!linha) return;
    const acao = b.dataset.diaAcao;
    const semanal = linha.dataset.semanal === "1";
    const ev = (semanal ? semanais : especiais).find((x) => x.id === linha.dataset.id);
    if (!ev) return;
    const data = diaSel;

    if (acao === "editar-especial") return abrir(ev, false);
    if (acao === "mudar") return abrirExcecao(ev, data, "alterado");

    let corpo;
    let pergunta;
    let ok;
    if (acao === "excluir-especial") {
      corpo = null;
      pergunta = { titulo: "Excluir este evento?", texto: `"${ev.titulo}" sai da agenda do site.`, botao: "Excluir" };
      ok = "Evento excluído.";
    } else if (acao === "tirar") {
      corpo = { id: ev.id, excecao: { data, cancelado: true } };
      pergunta = {
        titulo: `Tirar "${ev.titulo}" do dia ${dataBR(data)}?`,
        texto: `Só neste dia. Nas outras semanas o culto continua normal.`,
        botao: "Tirar deste dia",
      };
      ok = `Pronto: "${ev.titulo}" não aparece em ${dataBR(data)}.`;
    } else if (acao === "restaurar") {
      corpo = { id: ev.id, removerExcecao: data };
      ok = "O culto volta ao normal neste dia.";
    } else return;

    if (pergunta && !(await IBJ.confirmar(pergunta))) return;
    b.disabled = true;
    try {
      if (corpo) await IBJ.api("/api/eventos", { metodo: "PUT", corpo });
      else await IBJ.api("/api/eventos", { metodo: "DELETE", corpo: { id: ev.id } });
      IBJ.toast(ok);
      carregar();
    } catch (falha) {
      IBJ.toast(falha.message, "erro");
      b.disabled = false;
    }
  });

  formExc.addEventListener("submit", async (e) => {
    e.preventDefault();
    const erroExc = $("exc-erro");
    IBJ.mostrarErro(erroExc, "");
    const data = $("exc-data").value;
    if (!data) return IBJ.mostrarErro(erroExc, "Escolha a data.");
    if (diaDaSemana(data) !== cultoExc.dia) {
      return IBJ.mostrarErro(erroExc, `Essa data não é ${DIAS[cultoExc.dia].toLowerCase()}. Este culto só acontece nesse dia da semana.`);
    }
    const excecao = tipoExc() === "cancelado"
      ? { data, cancelado: true }
      : { data, hora: $("exc-hora").value.trim(), titulo: $("exc-titulo").value.trim(), local: $("exc-local").value.trim() };
    if (!excecao.cancelado && (!excecao.hora || !excecao.titulo)) return IBJ.mostrarErro(erroExc, "Informe o horário e o título.");
    const b = $("exc-botao");
    IBJ.ocupado(b, true);
    try {
      await IBJ.api("/api/eventos", { metodo: "PUT", corpo: { id: cultoExc.id, excecao } });
      modalExc.hide();
      IBJ.toast(excecao.cancelado ? "Pronto: o culto não aparece nesse dia." : "Pronto: o culto muda só nesse dia.");
      carregar();
    } catch (falha) {
      IBJ.mostrarErro(erroExc, falha.message);
    } finally {
      IBJ.ocupado(b, false);
    }
  });

  $("modal-evento").addEventListener("shown.bs.modal", () => (tipoMarcado() === "semanal" ? $("ev-dia") : $("ev-data")).focus());

  document.querySelectorAll("[data-novo-evento]").forEach((b) =>
    b.addEventListener("click", () => abrir(null, b.dataset.novoEvento === "semanal"))
  );

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    IBJ.mostrarErro(erro, "");
    const semanal = tipoMarcado() === "semanal";
    const corpo = {
      hora: $("ev-hora").value.trim(),
      titulo: $("ev-titulo").value.trim(),
      local: $("ev-local").value.trim(),
      tipo: $("ev-categoria").value,
    };
    if (semanal) {
      corpo.dia = Number($("ev-dia").value);
    } else {
      corpo.data = $("ev-data").value;
      if (!corpo.data) return IBJ.mostrarErro(erro, "Escolha a data.");
    }
    if (!corpo.hora) return IBJ.mostrarErro(erro, "Informe o horário (ex.: 19h ou 19h30).");
    if (!corpo.titulo) return IBJ.mostrarErro(erro, "Informe o título.");

    const botao = $("evento-botao");
    IBJ.ocupado(botao, true);
    try {
      if (editando) await IBJ.api("/api/eventos", { metodo: "PUT", corpo: { ...corpo, id: editando.id } });
      else await IBJ.api("/api/eventos", { metodo: "POST", corpo });
      if (!semanal) await aplicarConflitos(corpo.data);
      modal.hide();
      IBJ.toast(editando ? "Alterações salvas." : semanal ? "Culto adicionado." : "Evento adicionado.");
      carregar();
    } catch (falha) {
      IBJ.mostrarErro(erro, falha.message);
    } finally {
      IBJ.ocupado(botao, false);
    }
  });

  // ---------- editar / excluir na lista ----------
  $("agenda").addEventListener("click", async (e) => {
    const desfazer = e.target.closest("[data-desfazer]");
    if (desfazer) {
      desfazer.disabled = true;
      try {
        await IBJ.api("/api/eventos", { metodo: "PUT", corpo: { id: desfazer.dataset.culto, removerExcecao: desfazer.dataset.desfazer } });
        IBJ.toast("Mudança desfeita: o culto volta ao normal nesse dia.");
        carregar();
      } catch (falha) {
        IBJ.toast(falha.message, "erro");
        desfazer.disabled = false;
      }
      return;
    }
    const botao = e.target.closest("[data-acao]");
    const linha = botao && botao.closest(".adm-ev-item");
    if (!linha) return;
    const semanal = linha.dataset.semanal === "1";
    const ev = (semanal ? semanais : especiais).find((x) => x.id === linha.dataset.id);
    if (!ev) return;

    if (botao.dataset.acao === "editar") return abrir(ev, semanal);
    if (botao.dataset.acao === "dia") return abrirExcecao(ev);

    const ok = await IBJ.confirmar({
      titulo: semanal ? "Excluir este culto semanal?" : "Excluir este evento?",
      texto: semanal
        ? `"${ev.titulo}" deixa de aparecer em todas as semanas do calendário.`
        : `"${ev.titulo}" sai da agenda do site.`,
      botao: "Excluir",
    });
    if (!ok) return;
    botao.disabled = true;
    try {
      await IBJ.api("/api/eventos", { metodo: "DELETE", corpo: { id: ev.id } });
      IBJ.toast(semanal ? "Culto excluído." : "Evento excluído.");
      carregar();
    } catch (falha) {
      IBJ.toast(falha.message, "erro");
      botao.disabled = false;
    }
  });

  // ---------- categorias do calendário ----------
  const formCat = $("form-categorias");
  const erroCat = $("categorias-erro");

  function usosDe(id) {
    return semanais.filter((e) => categoriaDe(e, true).id === id).length +
      especiais.filter((e) => categoriaDe(e, false).id === id).length;
  }

  function linhaCategoria(c) {
    const usos = c.id ? usosDe(c.id) : 0;
    return `<div class="adm-cat-item" data-id="${IBJ.escapar(c.id || "")}">
      <input type="color" value="${IBJ.escapar(c.cor)}" aria-label="Cor de ${IBJ.escapar(c.nome || "nova categoria")}">
      <input type="text" class="form-control" value="${IBJ.escapar(c.nome)}" maxlength="40" placeholder="Nome (ex.: Jovens)" aria-label="Nome da categoria">
      <span class="adm-cat-uso">${usos ? `${usos} evento${usos > 1 ? "s" : ""}` : "sem uso"}</span>
      <button type="button" class="adm-btn-icone adm-btn-icone-perigo" data-cat-apagar title="Apagar categoria" aria-label="Apagar a categoria ${IBJ.escapar(c.nome)}"><i class="fa-regular fa-trash-can"></i></button>
    </div>`;
  }

  function renderCategorias() {
    $("lista-categorias").innerHTML = categorias.map(linhaCategoria).join("");
    IBJ.mostrarErro(erroCat, "");
  }

  $("cat-adicionar").addEventListener("click", () => {
    // sugere uma cor que ainda não está em uso
    const sugestoes = ["#0d9488", "#7c3aed", "#ea580c", "#0284c7", "#be123c", "#65a30d", "#a16207", "#475569"];
    const usadas = new Set([...$("lista-categorias").querySelectorAll('input[type="color"]')].map((i) => i.value.toLowerCase()));
    const cor = sugestoes.find((c) => !usadas.has(c)) || "#475569";
    $("lista-categorias").insertAdjacentHTML("beforeend", linhaCategoria({ id: "", nome: "", cor }));
    $("lista-categorias").lastElementChild.querySelector('input[type="text"]').focus();
  });

  $("lista-categorias").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-cat-apagar]");
    if (!b) return;
    const linha = b.closest(".adm-cat-item");
    const id = linha.dataset.id;
    const nome = linha.querySelector('input[type="text"]').value.trim() || "esta categoria";
    const usos = id ? usosDe(id) : 0;
    if (usos) {
      IBJ.mostrarErro(erroCat, `"${nome}" está em ${usos} evento(s). Mude a categoria deles antes de apagar.`);
      return;
    }
    if (id && !(await IBJ.confirmar({ titulo: `Apagar "${nome}"?`, texto: "Ela some do calendário depois que você salvar.", botao: "Apagar" }))) return;
    linha.remove();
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
      IBJ.toast("Categorias salvas.");
      render();
      renderCategorias();
    } catch (falha) {
      IBJ.mostrarErro(erroCat, falha.message);
    } finally {
      IBJ.ocupado(b, false);
    }
  });

  IBJ.secoes.agenda = { carregar };
})();
