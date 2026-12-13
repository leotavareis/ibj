// Agenda: cultos semanais e eventos especiais. Criar, editar e excluir.
(function () {
  const $ = (id) => document.getElementById(id);
  const DIAS = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];
  const CATEGORIAS = {
    manha: { nome: "EBD", cor: "#f5a623" },
    noite: { nome: "Louvor e Adoração", cor: "#4b4ba8" },
    estudo: { nome: "Oração", cor: "#38a73a" },
  };
  const COR_ESPECIAL = "#d6336c";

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

  function caixaData(iso) {
    const [a, m, d] = iso.split("-").map(Number);
    const mes = new Date(a, m - 1, d).toLocaleDateString("pt-BR", { month: "short" }).replace(".", "");
    return `<div class="adm-ev-data" style="--c:${COR_ESPECIAL}"><b>${d}</b><small>${mes}</small></div>`;
  }

  function item(ev, semanal) {
    const cat = semanal ? CATEGORIAS[ev.tipo] || CATEGORIAS.noite : null;
    const esquerda = semanal
      ? `<div class="adm-ev-data adm-ev-hora" style="--c:${cat.cor}"><b>${IBJ.escapar(ev.hora)}</b></div>`
      : caixaData(ev.data);
    const detalhe = semanal
      ? `<span class="adm-ponto" style="--c:${cat.cor}"></span>${cat.nome}`
      : `${IBJ.escapar(dataLonga(ev.data))} · ${IBJ.escapar(ev.hora)}`;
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
  }

  async function carregar() {
    $("lista-semanais").innerHTML = $("lista-eventos").innerHTML = '<p class="adm-vazio">Carregando…</p>';
    try {
      [semanais, especiais] = await Promise.all([IBJ.api("/api/eventos?semanais=1"), IBJ.api("/api/eventos")]);
      render();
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
    if (ev) {
      $("ev-hora").value = ev.hora;
      $("ev-titulo").value = ev.titulo;
      $("ev-local").value = ev.local || "";
      if (semanal) {
        $("ev-dia").value = String(ev.dia);
        $("ev-categoria").value = ev.tipo;
      } else {
        $("ev-data").value = ev.data;
      }
    } else if (semanal) {
      $("ev-categoria").value = "noite";
    }
    ajustarTipo();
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

  function abrirExcecao(culto) {
    cultoExc = culto;
    formExc.reset();
    IBJ.mostrarErro($("exc-erro"), "");
    $("exc-culto").textContent = `${culto.titulo} · ${DIAS[culto.dia]}, ${culto.hora}`;
    $("exc-data").value = proximaData(culto.dia);
    $("exc-data").min = hojeISO();
    $("exc-data-dica").textContent = `Escolha uma ${DIAS[culto.dia].toLowerCase()}.`;
    $("exc-hora").value = culto.hora;
    $("exc-titulo").value = culto.titulo;
    $("exc-local").value = culto.local || "";
    ajustarExc();
    modalExc.show();
  }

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
    };
    if (semanal) {
      corpo.dia = Number($("ev-dia").value);
      corpo.tipo = $("ev-categoria").value;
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

  IBJ.secoes.agenda = { carregar };
})();
