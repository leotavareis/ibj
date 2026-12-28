// Pessoas e acessos: quem se cadastrou no App IBJ. Lista, busca, editar, senha
// nova, bloquear, excluir, exportar, o QR Code do cadastro e o perfil de acesso
// de cada um (Super admin, Diretoria, Mídia, Editor de agenda, Participante).
(function () {
  const $ = (id) => document.getElementById(id);
  const esc = (t) => IBJ.escapar(t);
  const VINCULOS = { membro: "Membro", congregado: "Congregado", visitante: "Visitante" };
  const LINK_CADASTRO = "https://app.ibjardins.com.br/cadastro";
  let lista = [];
  let editando = null;
  const modal = new bootstrap.Modal($("modal-membro"));
  const modalPerfil = new bootstrap.Modal($("modal-perfil"));

  // ---------- perfis ----------
  const PERFIS = {
    superadmin: { nome: "Super admin", texto: "Tudo, inclusive a auditoria e dar qualquer perfil", icone: "fa-crown" },
    diretoria: { nome: "Diretoria", texto: "Tudo, menos a auditoria. Dá os perfis Mídia e Editor de agenda", icone: "fa-briefcase" },
    midia: { nome: "Mídia", texto: "Agenda, fotos, vídeos, imagens do site, acessos e pedidos de oração", icone: "fa-photo-film" },
    agenda: { nome: "Editor de agenda", texto: "Só a agenda da igreja", icone: "fa-calendar-days" },
    participante: { nome: "Participante", texto: "Só os próprios dados e a campanha de leitura", icone: "fa-user" },
  };
  // perfis que eu posso dar (e cujos cadastros posso alterar); vem do servidor
  let possoDar = new Set();
  const perfilDe = (m) => (PERFIS[m.perfil] ? m.perfil : "participante");
  const souEu = (m) => IBJ.usuario && IBJ.usuario.origem === "app" && IBJ.usuario.id === m.id;
  const possoAlterar = (m) => souEu(m) || possoDar.has(perfilDe(m));
  const etiquetaPerfil = (p) =>
    p === "participante" ? "" : `<span class="adm-etiqueta adm-perfil-${p}"><i class="fa-solid ${PERFIS[p].icone} me-1"></i>${PERFIS[p].nome}</span>`;

  // ---------- QR Code ----------
  function desenharQR() {
    if (!window.qrcode) return;
    const qr = qrcode(0, "M");
    qr.addData(LINK_CADASTRO);
    qr.make();
    const n = qr.getModuleCount();
    const margem = 4;
    const escala = 24; // imagem grande, boa para imprimir
    const tela = document.createElement("canvas");
    tela.width = tela.height = (n + margem * 2) * escala;
    const ctx = tela.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, tela.width, tela.height);
    ctx.fillStyle = "#3d1517";
    for (let l = 0; l < n; l++) for (let c = 0; c < n; c++) {
      if (qr.isDark(l, c)) ctx.fillRect((c + margem) * escala, (l + margem) * escala, escala, escala);
    }
    $("qr-imagem").innerHTML = "";
    $("qr-imagem").append(tela);
    $("qr-baixar").onclick = () => {
      const a = document.createElement("a");
      a.href = tela.toDataURL("image/png");
      a.download = "qrcode-cadastro-app-ibj.png";
      a.click();
    };
  }
  $("qr-link").href = LINK_CADASTRO;
  $("qr-link").textContent = LINK_CADASTRO.replace("https://", "");
  $("qr-copiar").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(LINK_CADASTRO); IBJ.toast("Link copiado."); }
    catch { IBJ.toast(LINK_CADASTRO, "aviso"); }
  });

  // ---------- lista ----------
  const quando = (ms) => (ms ? new Date(ms).toLocaleDateString("pt-BR", { timeZone: "America/Fortaleza" }) : "");
  function idade(nasc) {
    if (!nasc) return null;
    const [a, m, d] = nasc.split("-").map(Number);
    const h = new Date();
    return h.getFullYear() - a - (h.getMonth() + 1 < m || (h.getMonth() + 1 === m && h.getDate() < d) ? 1 : 0);
  }
  const botao = (acao, icone, titulo, perigo) =>
    `<button type="button" class="adm-btn-icone${perigo ? " adm-btn-icone-perigo" : ""}" data-acao="${acao}" title="${titulo}" aria-label="${titulo}"><i class="${icone}"></i></button>`;

  const CAMPOS_END = ["cep", "logradouro", "numero", "complemento", "bairro", "cidade", "uf"];
  $("mb-cep").addEventListener("input", (e) => {
    const d = e.target.value.replace(/\D/g, "").slice(0, 8);
    e.target.value = d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
  });

  function filtrados() {
    const busca = $("membros-busca").value.trim().toLowerCase();
    const digitos = busca.replace(/\D/g, "");
    const vinculo = $("membros-vinculo").value;
    const perfil = $("membros-perfil").value;
    return lista.filter((m) =>
      (!vinculo || m.vinculo === vinculo) &&
      (!perfil || perfilDe(m) === perfil) &&
      (!busca || m.nome.toLowerCase().includes(busca) || m.email.includes(busca) || (m.endereco && m.endereco.bairro.toLowerCase().includes(busca)) || (digitos.length >= 3 && m.telefone.replace(/\D/g, "").includes(digitos)))
    );
  }

  function render() {
    const cont = { membro: 0, congregado: 0, visitante: 0 };
    lista.forEach((m) => cont[m.vinculo]++);
    $("membros-resumo").textContent = lista.length
      ? `${lista.length} cadastro${lista.length > 1 ? "s" : ""}: ${cont.membro} membro${cont.membro === 1 ? "" : "s"}, ${cont.congregado} congregado${cont.congregado === 1 ? "" : "s"}, ${cont.visitante} visitante${cont.visitante === 1 ? "" : "s"}`
      : "Ninguém se cadastrou ainda.";
    const comAcesso = lista.filter((m) => perfilDe(m) !== "participante").length;
    if (comAcesso) $("membros-resumo").textContent += ` · ${comAcesso} com acesso à gestão`;
    // quem tinha acesso no painel antigo e ainda está como Participante no app
    const pendentes = lista.filter((m) => m.painelAntigo && perfilDe(m) === "participante" && possoDar.has(m.painelAntigo));
    $("membros-dica-painel").hidden = !pendentes.length;
    $("membros-dica-painel").innerHTML = pendentes.length
      ? `<i class="fa-solid fa-circle-info me-1"></i>${pendentes.length === 1 ? "1 pessoa já se cadastrou" : `${pendentes.length} pessoas já se cadastraram`} no app com o mesmo e-mail que usava no painel antigo: ${pendentes.map((m) => `<strong>${esc(m.nome)}</strong>`).join(", ")}. Confira se é a mesma pessoa e toque em <i class="fa-solid fa-user-shield"></i> para dar o perfil.`
      : "";
    const itens = filtrados();
    const podePerfis = IBJ.pode("perfis");
    $("lista-membros").innerHTML = itens.length ? itens.map((m) => {
      const i = idade(m.nascimento);
      const p = perfilDe(m);
      const alterar = possoAlterar(m);
      const eu = souEu(m);
      return `<div class="adm-us-item${m.bloqueado ? " adm-us-bloqueado" : ""}" data-id="${esc(m.id)}">
        <span class="adm-avatar">${esc(IBJ.iniciais(m.nome))}</span>
        <div class="adm-us-info">
          <strong>${esc(m.nome)}</strong>
          <span class="adm-mb-contato">${esc(m.telefone)} · ${esc(m.email)}</span>
          <small>Cadastro em ${quando(m.criadoEm)}${i !== null ? ` · ${i} anos` : ""}${m.endereco ? ` · <i class="fa-solid fa-location-dot"></i> ${esc(m.endereco.bairro)}, ${esc(m.endereco.cidade)}` : ""}</small>
        </div>
        <div class="adm-us-etiquetas">
          <span class="adm-etiqueta${m.vinculo === "membro" ? " adm-etiqueta-destaque" : ""}">${VINCULOS[m.vinculo]}</span>
          ${etiquetaPerfil(p)}
          ${eu ? '<span class="adm-etiqueta">Você</span>' : ""}
          ${m.painelAntigo && p === "participante" ? `<span class="adm-etiqueta adm-etiqueta-aviso" title="Tinha acesso no painel antigo">Painel antigo: ${esc(PERFIS[m.painelAntigo] ? PERFIS[m.painelAntigo].nome : "Editor")}</span>` : ""}
          ${m.bloqueado ? '<span class="adm-etiqueta adm-etiqueta-perigo"><i class="fa-solid fa-ban me-1"></i>Bloqueado</span>' : ""}
        </div>
        <div class="adm-us-acoes">
          ${podePerfis && !eu && alterar ? botao("perfil", "fa-solid fa-user-shield", "Perfil de acesso") : ""}
          ${alterar ? botao("editar", "fa-regular fa-pen-to-square", "Editar") : ""}
          ${alterar && !eu ? botao("senha", "fa-solid fa-key", "Gerar senha nova") : ""}
          ${alterar && !eu ? (m.bloqueado ? botao("desbloquear", "fa-solid fa-lock-open", "Desbloquear") : botao("bloquear", "fa-solid fa-ban", "Bloquear")) : ""}
          ${alterar && !eu ? botao("excluir", "fa-regular fa-trash-can", "Excluir", true) : ""}
          ${alterar ? "" : '<small class="adm-sub" title="Só o Super admin altera este cadastro"><i class="fa-solid fa-lock"></i></small>'}
        </div>
      </div>`;
    }).join("") : `<p class="adm-vazio">${lista.length ? "Ninguém encontrado com esse filtro." : "Os cadastros feitos pelo QR Code aparecem aqui."}</p>`;
  }
  $("membros-busca").addEventListener("input", render);
  $("membros-vinculo").addEventListener("change", render);
  $("membros-perfil").addEventListener("change", render);

  async function carregar() {
    desenharQR();
    $("lista-membros").innerHTML = '<p class="adm-vazio">Carregando…</p>';
    try {
      const [pessoas, perfis] = await Promise.all([
        IBJ.api("/api/app?acao=membros"),
        IBJ.pode("perfis") ? IBJ.api("/api/app?acao=perfis") : Promise.resolve([]),
      ]);
      lista = pessoas;
      possoDar = new Set(perfis.filter((x) => x.posso).map((x) => x.id));
      render();
    } catch (falha) {
      $("lista-membros").innerHTML = "";
      IBJ.toast(falha.message, "erro");
    }
  }

  // ---------- exportar (abre no Excel) ----------
  $("membros-exportar").addEventListener("click", () => {
    const campo = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const linhas = [["Nome", "Telefone", "E-mail", "Vínculo", "Perfil de acesso", "Nascimento", "Rua", "Número", "Complemento", "Bairro", "Cidade", "UF", "CEP", "Cadastro em", "Bloqueado"]];
    filtrados().forEach((m) => {
      const e = m.endereco || {};
      linhas.push([m.nome, m.telefone, m.email, VINCULOS[m.vinculo], PERFIS[perfilDe(m)].nome, m.nascimento ? m.nascimento.split("-").reverse().join("/") : "",
        e.logradouro, e.numero, e.complemento, e.bairro, e.cidade, e.uf, e.cep, quando(m.criadoEm), m.bloqueado ? "sim" : ""]);
    });
    const csv = "﻿" + linhas.map((l) => l.map(campo).join(";")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `membros-app-ibj-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  });

  // ---------- ações ----------
  $("lista-membros").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-acao]");
    const linha = b && b.closest("[data-id]");
    if (!linha) return;
    const m = lista.find((x) => x.id === linha.dataset.id);
    if (!m) return;
    const acao = b.dataset.acao;

    if (acao === "perfil") return abrirPerfil(m);

    if (acao === "editar") {
      editando = m;
      $("mb-nome").value = m.nome;
      $("mb-telefone").value = m.telefone;
      $("mb-email").value = m.email;
      $("mb-vinculo").value = m.vinculo;
      $("mb-nascimento").value = m.nascimento || "";
      CAMPOS_END.forEach((c) => ($(`mb-${c}`).value = (m.endereco && m.endereco[c]) || ""));
      IBJ.mostrarErro($("membro-erro"), "");
      return modal.show();
    }

    const perguntas = {
      senha: { titulo: `Gerar senha nova para ${m.nome}?`, texto: "A senha atual para de funcionar. Você vai ver a senha nova para passar à pessoa.", botao: "Gerar senha", perigo: false, icone: "fa-key" },
      bloquear: { titulo: `Bloquear ${m.nome}?`, texto: "A pessoa sai do app na hora e não consegue entrar até ser desbloqueada.", botao: "Bloquear" },
      desbloquear: null,
      excluir: { titulo: `Excluir o cadastro de ${m.nome}?`, texto: "Os dados são apagados e não dá para desfazer.", botao: "Excluir" },
    };
    if (perguntas[acao] && !(await IBJ.confirmar(perguntas[acao]))) return;
    b.disabled = true;
    try {
      if (acao === "senha") {
        const { senha } = await IBJ.api("/api/app", { metodo: "POST", corpo: { acao: "membro-senha", id: m.id } });
        const copiar = await IBJ.confirmar({
          titulo: `Senha temporária: ${senha}`,
          texto: `Passe esta senha para ${m.nome.split(" ")[0]}. No primeiro acesso, o app pede para criar uma senha nova.`,
          botao: "Copiar senha", perigo: false, icone: "fa-key",
        });
        if (copiar) navigator.clipboard.writeText(senha).then(() => IBJ.toast("Senha copiada."), () => {});
      } else if (acao === "excluir") {
        await IBJ.api("/api/app", { metodo: "POST", corpo: { acao: "membro-excluir", id: m.id } });
        IBJ.toast("Cadastro excluído.");
      } else {
        await IBJ.api("/api/app", { metodo: "POST", corpo: { acao: "membro-bloquear", id: m.id, bloqueado: acao === "bloquear" } });
        IBJ.toast(acao === "bloquear" ? "Acesso bloqueado." : "Acesso liberado.");
      }
      carregar();
    } catch (falha) {
      IBJ.toast(falha.message, "erro");
      b.disabled = false;
    }
  });

  $("form-membro").addEventListener("submit", async (e) => {
    e.preventDefault();
    const erro = $("membro-erro");
    IBJ.mostrarErro(erro, "");
    const botao = $("membro-botao");
    IBJ.ocupado(botao, true);
    try {
      await IBJ.api("/api/app", {
        metodo: "POST",
        corpo: {
          acao: "membro-editar", id: editando.id,
          nome: $("mb-nome").value.trim(), telefone: $("mb-telefone").value, email: $("mb-email").value.trim(),
          vinculo: $("mb-vinculo").value, nascimento: $("mb-nascimento").value,
          endereco: Object.fromEntries(CAMPOS_END.map((c) => [c, $(`mb-${c}`).value.trim()])),
        },
      });
      modal.hide();
      IBJ.toast("Cadastro atualizado.");
      carregar();
    } catch (falha) {
      IBJ.mostrarErro(erro, falha.message);
    } finally {
      IBJ.ocupado(botao, false);
    }
  });

  // ---------- perfil de acesso ----------
  let mudandoPerfil = null;
  function abrirPerfil(m) {
    mudandoPerfil = m;
    const atual = perfilDe(m);
    const sugerido = m.painelAntigo && atual === "participante" && possoDar.has(m.painelAntigo) ? m.painelAntigo : atual;
    $("perfil-quem").innerHTML = `<strong>${esc(m.nome)}</strong> · ${esc(m.email)}${sugerido !== atual ? `<br><i class="fa-solid fa-circle-info me-1"></i>No painel antigo tinha o acesso de ${esc(PERFIS[sugerido].nome)} (já marcado abaixo).` : ""}`;
    $("perfil-opcoes").innerHTML = Object.entries(PERFIS).map(([id, p]) => {
      const pode = possoDar.has(id);
      return `<label class="adm-opcao${pode ? "" : " adm-opcao-bloqueada"}">
        <input type="radio" name="perfil-novo" value="${id}"${id === sugerido ? " checked" : ""}${pode ? "" : " disabled"}>
        <span><strong><i class="fa-solid ${p.icone} me-2"></i>${p.nome}${id === atual ? ' <em class="adm-sub fw-normal">(atual)</em>' : ""}</strong><small>${p.texto}${pode ? "" : " · só o Super admin dá este perfil"}</small></span>
      </label>`;
    }).join("");
    IBJ.mostrarErro($("perfil-erro"), "");
    modalPerfil.show();
  }

  $("form-perfil-acesso").addEventListener("submit", async (e) => {
    e.preventDefault();
    const m = mudandoPerfil;
    const escolhido = (document.querySelector('input[name="perfil-novo"]:checked') || {}).value;
    if (!m || !escolhido) return;
    if (escolhido === perfilDe(m)) return modalPerfil.hide();
    let fechado = false;
    if (escolhido === "superadmin") {
      // uma janela de cada vez: fecha a do perfil antes de perguntar
      modalPerfil.hide();
      fechado = true;
      const ok = await IBJ.confirmar({
        titulo: `Tornar ${m.nome} Super admin?`,
        texto: "Super admin vê e altera tudo, inclusive a auditoria, e pode dar ou tirar qualquer perfil, até o seu.",
        botao: "Tornar Super admin", icone: "fa-crown",
      });
      if (!ok) return;
    }
    const botao = $("perfil-botao");
    IBJ.ocupado(botao, true);
    try {
      await IBJ.api("/api/app", { metodo: "POST", corpo: { acao: "membro-perfil", id: m.id, perfil: escolhido } });
      modalPerfil.hide();
      IBJ.toast(`${m.nome.split(" ")[0]} agora é ${PERFIS[escolhido].nome}.`);
      carregar();
    } catch (falha) {
      if (fechado) IBJ.toast(falha.message, "erro");
      else IBJ.mostrarErro($("perfil-erro"), falha.message);
    } finally {
      IBJ.ocupado(botao, false);
    }
  });

  IBJ.secoes.membros = { carregar };
})();
