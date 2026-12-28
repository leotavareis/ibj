// Auditoria: histórico de tudo que foi alterado na gestão. Só o Super admin vê.
// Filtros por pessoa, tipo de ação e período; detalhe com o antes e o depois;
// conferência da corrente (se algum registro foi mexido) e "Baixar cópia".
(function () {
  const $ = (id) => document.getElementById(id);
  const esc = (t) => IBJ.escapar(t);
  const modal = new bootstrap.Modal($("modal-auditoria"));

  const ACOES = {
    "agenda.criar": "criou um evento na agenda",
    "agenda.editar": "alterou um evento da agenda",
    "agenda.cancelar": "cancelou um evento da agenda",
    "agenda.excluir": "excluiu um evento da agenda",
    "agenda.categorias": "mudou as categorias da agenda",
    "galeria.adicionar": "adicionou uma foto na galeria",
    "galeria.excluir": "excluiu itens da galeria",
    "galeria.destaque": "trocou o destaque da galeria",
    "hero.criar": "adicionou uma imagem na hero",
    "hero.editar": "alterou uma imagem da hero",
    "hero.mover": "mudou a ordem das imagens da hero",
    "hero.excluir": "excluiu uma imagem da hero",
    "hero.principal": "trocou a imagem principal do site",
    "hero.principal-original": "voltou a imagem principal original",
    "popup.criar": "criou o pop-up do site",
    "popup.editar": "alterou o pop-up do site",
    "popup.excluir": "excluiu o pop-up do site",
    "video.enviar": "enviou um vídeo",
    "video.registrar": "registrou um vídeo",
    "video.excluir": "excluiu um vídeo",
    "oracao.excluir": "excluiu um pedido de oração",
    "membro.perfil": "mudou o perfil de acesso",
    "membro.editar": "corrigiu um cadastro",
    "membro.senha": "gerou senha temporária",
    "membro.bloquear": "bloqueou um cadastro",
    "membro.desbloquear": "desbloqueou um cadastro",
    "membro.excluir": "excluiu um cadastro",
    "usuario.criar": "criou usuário no painel antigo",
    "usuario.editar": "alterou usuário do painel antigo",
    "usuario.excluir": "excluiu usuário do painel antigo",
    "usuario.senha-padrao": "trocou a senha padrão do painel antigo",
    "painel.desligar": "desligou o painel antigo",
    "painel.religar": "religou o painel antigo",
    "auditoria.exportar": "baixou a cópia da auditoria",
  };
  const PERFIS = { superadmin: "Super admin", diretoria: "Diretoria", midia: "Mídia", agenda: "Editor de agenda", participante: "Participante", editor: "Editor (painel antigo)" };
  const ICONES = { agenda: "fa-calendar", galeria: "fa-images", hero: "fa-image", video: "fa-film", oracao: "fa-hands-praying", membro: "fa-user", usuario: "fa-users", painel: "fa-power-off", auditoria: "fa-clipboard-list" };

  const quando = (ms) => new Date(ms).toLocaleString("pt-BR", { timeZone: "America/Fortaleza", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const nomeAcao = (a) => ACOES[a] || a;
  const quemTexto = (q) => (q ? `${q.nome || q.email}` : "Sistema");

  let pagina = 1;
  let registros = [];

  function filtros() {
    return new URLSearchParams({
      quem: $("aud-quem").value.trim(),
      tipo: $("aud-tipo").value,
      de: $("aud-de").value,
      ate: $("aud-ate").value,
    });
  }

  function linha(r) {
    const grupo = r.acao.split(".")[0];
    const alvo = r.alvo && (r.alvo.nome || r.alvo.tipo);
    const mudancaPerfil = r.acao === "membro.perfil" && r.antes && r.depois
      ? ` <span class="adm-aud-de-para">${esc(PERFIS[r.antes.perfil] || r.antes.perfil)} <i class="fa-solid fa-arrow-right"></i> ${esc(PERFIS[r.depois.perfil] || r.depois.perfil)}</span>`
      : "";
    return `<button type="button" class="adm-aud-item" data-seq="${r.seq}">
      <span class="adm-aud-icone adm-aud-${esc(grupo)}"><i class="fa-solid ${ICONES[grupo] || "fa-pen"}"></i></span>
      <span class="adm-aud-texto">
        <strong>${esc(quemTexto(r.quem))}</strong> ${esc(nomeAcao(r.acao))}${alvo ? `: <em>${esc(alvo)}</em>` : ""}${mudancaPerfil}
        <small>${quando(r.em)} · ${esc(PERFIS[r.quem && r.quem.perfil] || "")}${r.quem && r.quem.origem === "admin" ? " · pelo painel antigo" : ""} · nº ${r.seq}</small>
      </span>
      <i class="fa-solid fa-chevron-right adm-aud-seta"></i>
    </button>`;
  }

  async function buscar(nova = true) {
    if (nova) {
      pagina = 1;
      registros = [];
      $("lista-auditoria").innerHTML = '<p class="adm-vazio">Carregando…</p>';
    }
    try {
      const params = filtros();
      params.set("pagina", pagina);
      const r = await IBJ.api(`/api/app?acao=auditoria&${params}`);
      registros = registros.concat(r.registros);
      $("auditoria-total").textContent = r.total ? `${r.total} registro${r.total > 1 ? "s" : ""}, do mais recente para o mais antigo` : "";
      $("lista-auditoria").innerHTML = registros.length
        ? registros.map(linha).join("")
        : '<p class="adm-vazio">Nenhum registro com esses filtros. As alterações feitas na gestão aparecem aqui.</p>';
      $("auditoria-mais").hidden = registros.length >= r.total;
    } catch (falha) {
      $("lista-auditoria").innerHTML = "";
      IBJ.toast(falha.message, "erro");
    }
  }

  async function verificar() {
    const selo = $("auditoria-selo");
    selo.className = "adm-cartao mb-3 adm-aud-selo";
    $("auditoria-selo-titulo").textContent = "Conferindo o registro…";
    $("auditoria-selo-texto").textContent = "";
    try {
      const v = await IBJ.api("/api/app?acao=auditoria-verificar");
      selo.classList.add(v.ok ? "adm-aud-selo-ok" : "adm-aud-selo-erro");
      $("auditoria-selo-titulo").textContent = v.ok ? "Registro íntegro" : "Atenção: o registro foi mexido";
      $("auditoria-selo-texto").textContent = v.ok
        ? `${v.total} registro${v.total === 1 ? "" : "s"} conferido${v.total === 1 ? "" : "s"}. Nenhum foi alterado ou apagado.`
        : `Problemas encontrados: ${v.quebras.slice(0, 5).map((q) => `nº ${q.seq} (${q.motivo})`).join("; ")}${v.quebras.length > 5 ? "…" : ""}. Compare com uma cópia baixada antes.`;
    } catch (falha) {
      $("auditoria-selo-titulo").textContent = "Não foi possível conferir agora";
      $("auditoria-selo-texto").textContent = falha.message;
    }
  }

  // ---------- detalhe ----------
  const valorTexto = (v, campo) => {
    if (campo === "perfil" && PERFIS[v]) return esc(PERFIS[v]);
    if (v == null || v === "") return '<span class="adm-sub">(vazio)</span>';
    if (typeof v === "object") return `<code class="adm-aud-json">${esc(JSON.stringify(v, null, 1))}</code>`;
    return esc(v);
  };

  function tabelaAntesDepois(antes, depois) {
    const a = antes || {};
    const d = depois || {};
    const chaves = [...new Set([...Object.keys(a), ...Object.keys(d)])];
    if (!chaves.length) return "";
    return `<div class="adm-aud-comparar">
      <div class="adm-aud-comparar-cabeca"><span>Campo</span><span>Antes</span><span>Depois</span></div>
      ${chaves.map((k) => {
        const mudou = JSON.stringify(a[k]) !== JSON.stringify(d[k]);
        return `<div class="adm-aud-comparar-linha${mudou ? " mudou" : ""}">
          <span class="adm-aud-campo">${esc(k)}</span>
          <span data-rotulo="Antes">${antes ? valorTexto(a[k], k) : '<span class="adm-sub">—</span>'}</span>
          <span data-rotulo="Depois">${depois ? valorTexto(d[k], k) : '<span class="adm-sub">—</span>'}</span>
        </div>`;
      }).join("")}
    </div>`;
  }

  function abrir(r) {
    $("modal-auditoria-titulo").textContent = `Registro nº ${r.seq}`;
    const q = r.quem || {};
    $("auditoria-detalhe").innerHTML = `
      <dl class="adm-aud-dados">
        <dt>Quando</dt><dd>${quando(r.em)}</dd>
        <dt>Quem</dt><dd>${esc(q.nome || "—")} <span class="adm-sub">${esc(q.email || "")}</span></dd>
        <dt>Perfil</dt><dd>${esc(PERFIS[q.perfil] || q.perfil || "—")}${q.origem === "admin" ? " · pelo painel antigo" : ""}</dd>
        <dt>Ação</dt><dd>${esc(nomeAcao(r.acao))} <span class="adm-sub">(${esc(r.acao)})</span></dd>
        ${r.alvo ? `<dt>Sobre</dt><dd>${esc([r.alvo.tipo, r.alvo.nome].filter(Boolean).join(": ") || r.alvo.id || "")}</dd>` : ""}
        <dt>De onde</dt><dd>${esc(r.ip || "—")}</dd>
      </dl>
      ${tabelaAntesDepois(r.antes, r.depois)}
      ${r.detalhe ? `<p class="mt-3 mb-1"><strong>Detalhes</strong></p>${valorTexto(r.detalhe)}` : ""}
      <p class="adm-sub small mt-3 mb-0 adm-aud-hash">Marca deste registro: ${esc(r.hash)}<br>Marca do anterior: ${esc(r.anterior)}</p>`;
    modal.show();
  }

  $("lista-auditoria").addEventListener("click", (e) => {
    const b = e.target.closest("[data-seq]");
    const r = b && registros.find((x) => String(x.seq) === b.dataset.seq);
    if (r) abrir(r);
  });

  // ---------- filtros e botões ----------
  let espera;
  $("auditoria-filtros").addEventListener("input", () => {
    clearTimeout(espera);
    espera = setTimeout(() => buscar(true), 350);
  });
  $("auditoria-filtros").addEventListener("submit", (e) => e.preventDefault());
  $("auditoria-mais").addEventListener("click", () => {
    pagina++;
    buscar(false);
  });
  $("auditoria-verificar").addEventListener("click", verificar);
  $("auditoria-baixar").addEventListener("click", async () => {
    const b = $("auditoria-baixar");
    IBJ.ocupado(b, true, "Preparando…");
    try {
      const r = await fetch("/api/app?acao=auditoria-exportar", { credentials: "include", cache: "no-store" });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).erro || "Não foi possível baixar.");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(await r.blob());
      a.download = `auditoria-ibj-${new Date().toISOString().slice(0, 10)}.jsonl`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      IBJ.toast("Cópia baixada. Guarde fora do servidor (Drive, pen drive…).");
      buscar(true); // o download também entra na auditoria
    } catch (falha) {
      IBJ.toast(falha.message, "erro");
    } finally {
      IBJ.ocupado(b, false);
    }
  });

  IBJ.secoes.auditoria = {
    carregar() {
      verificar();
      buscar(true);
    },
  };
})();
