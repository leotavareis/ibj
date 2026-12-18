// Painel antigo: as contas de ibjardins.com.br/admin, enquanto todos não
// passam para o App IBJ. Só o Super admin. Mostra quem já se cadastrou no app
// e tem o botão para desligar o painel antigo.
(function () {
  const $ = (id) => document.getElementById(id);
  let dados = { usuarios: [], senhaPadrao: "", dono: null, eu: "" };
  let editando = null;
  const modal = new bootstrap.Modal($("modal-usuario"));

  const quando = (ms) => {
    if (!ms) return "Nunca entrou";
    const dias = Math.floor((Date.now() - ms) / 86400e3);
    const hora = new Date(ms).toLocaleTimeString("pt-BR", { timeZone: "America/Fortaleza", hour: "2-digit", minute: "2-digit" });
    if (dias < 1 && new Date(ms).toDateString() === new Date().toDateString()) return `Último acesso hoje, ${hora}`;
    return `Último acesso em ${new Date(ms).toLocaleDateString("pt-BR", { timeZone: "America/Fortaleza" })}`;
  };

  function situacao(u) {
    if (u.bloqueado) return '<span class="adm-etiqueta adm-etiqueta-perigo"><i class="fa-solid fa-ban me-1"></i>Bloqueado</span>';
    if (u.trocarSenha) return '<span class="adm-etiqueta adm-etiqueta-aviso"><i class="fa-regular fa-clock me-1"></i>Aguardando 1º acesso</span>';
    return '<span class="adm-etiqueta adm-etiqueta-ok"><i class="fa-solid fa-check me-1"></i>Ativo</span>';
  }

  function botao(acao, icone, titulo, perigo) {
    return `<button type="button" class="adm-btn-icone${perigo ? " adm-btn-icone-perigo" : ""}" data-acao="${acao}" title="${titulo}" aria-label="${titulo}"><i class="${icone}"></i></button>`;
  }

  function linha(u, { dono = false } = {}) {
    const voce = u.email === dados.eu;
    const papel = dono ? "Administrador principal" : IBJ.nomePapel(u);
    let acoes = "";
    if (!dono) {
      acoes += botao("editar", "fa-regular fa-pen-to-square", "Editar");
      if (!voce) {
        acoes += botao("redefinir", "fa-solid fa-key", "Redefinir senha");
        acoes += u.bloqueado
          ? botao("desbloquear", "fa-solid fa-lock-open", "Desbloquear")
          : botao("bloquear", "fa-solid fa-ban", "Bloquear");
        acoes += botao("excluir", "fa-regular fa-trash-can", "Excluir", true);
      }
    }
    return `<div class="adm-us-item${u.bloqueado ? " adm-us-bloqueado" : ""}" data-email="${IBJ.escapar(u.email)}">
      <span class="adm-avatar">${IBJ.escapar(IBJ.iniciais(u.nome))}</span>
      <div class="adm-us-info">
        <strong>${IBJ.escapar(u.nome)}${voce ? ' <span class="adm-voce">você</span>' : ""}</strong>
        <span class="adm-us-email">${IBJ.escapar(u.email)}</span>
        <small>${dono ? "Definido nas variáveis da Vercel · não pode ser bloqueado nem excluído" : quando(u.ultimoAcesso)}</small>
      </div>
      <div class="adm-us-etiquetas">
        <span class="adm-etiqueta${dono || u.papel === "admin" ? " adm-etiqueta-destaque" : ""}">${papel}</span>
        ${dono ? '<span class="adm-etiqueta adm-etiqueta-ok"><i class="fa-solid fa-shield-halved me-1"></i>Principal</span>' : situacao(u)}
        ${dono ? "" : u.noApp
          ? `<span class="adm-etiqueta adm-etiqueta-ok" title="Perfil no app"><i class="fa-solid fa-mobile-screen me-1"></i>No app: ${IBJ.escapar(NOMES_PERFIL[u.noApp.perfil] || u.noApp.perfil)}</span>`
          : '<span class="adm-etiqueta adm-etiqueta-aviso"><i class="fa-solid fa-mobile-screen me-1"></i>Ainda não se cadastrou no app</span>'}
      </div>
      <div class="adm-us-acoes">${acoes}</div>
    </div>`;
  }

  const NOMES_PERFIL = { superadmin: "Super admin", diretoria: "Diretoria", midia: "Mídia", agenda: "Editor de agenda", participante: "Participante" };

  function renderPainel() {
    const desligado = dados.painelAntigo === "desligado";
    const ativos = dados.usuarios.filter((u) => !u.bloqueado);
    const faltam = ativos.filter((u) => !u.noApp || u.noApp.perfil === "participante");
    $("painel-situacao").textContent = desligado ? "desligado" : "ligado";
    $("painel-situacao").className = `adm-etiqueta ${desligado ? "adm-etiqueta-perigo" : "adm-etiqueta-ok"}`;
    $("painel-explica").textContent = desligado
      ? "Ninguém entra mais em ibjardins.com.br/admin: o endereço leva para a gestão no app (app.ibjardins.com.br/gestao)."
      : faltam.length
        ? `${faltam.length} ${faltam.length === 1 ? "pessoa ainda não tem" : "pessoas ainda não têm"} o acesso no app (precisa se cadastrar e receber o perfil em Pessoas e acessos). Desligue o painel antigo quando todos estiverem no app.`
        : "Todos já têm acesso pelo app. Já dá para desligar o painel antigo.";
    $("painel-alternar").innerHTML = desligado
      ? '<i class="fa-solid fa-power-off me-2"></i>Religar painel antigo'
      : '<i class="fa-solid fa-power-off me-2"></i>Desligar painel antigo';
    $("painel-alternar").className = `btn ${desligado ? "adm-btn-secundario" : "adm-btn-perigo"}`;
  }

  $("painel-alternar").addEventListener("click", async () => {
    const desligar = dados.painelAntigo !== "desligado";
    const ok = await IBJ.confirmar(desligar
      ? { titulo: "Desligar o painel antigo?", texto: "Ninguém mais entra em ibjardins.com.br/admin: quem tentar é levado para a gestão no app. Quem ainda não tem perfil no app fica sem acesso até receber um. Dá para religar depois.", botao: "Desligar" }
      : { titulo: "Religar o painel antigo?", texto: "As contas de ibjardins.com.br/admin voltam a funcionar.", botao: "Religar", perigo: false });
    if (!ok) return;
    const b = $("painel-alternar");
    IBJ.ocupado(b, true, "");
    try {
      await IBJ.api("/api/usuarios", { metodo: "PUT", corpo: { painelAntigo: desligar ? "desligado" : "ligado" } });
      IBJ.toast(desligar ? "Painel antigo desligado." : "Painel antigo religado.");
      if (desligar && !IBJ.noApp) return location.replace("https://app.ibjardins.com.br/gestao/");
      carregar();
    } catch (falha) {
      IBJ.toast(falha.message, "erro");
    } finally {
      IBJ.ocupado(b, false);
    }
  });

  function render() {
    renderPainel();
    const lista = [];
    if (dados.dono) lista.push(linha({ ...dados.dono, papel: "admin" }, { dono: true }));
    dados.usuarios.forEach((u) => lista.push(linha(u)));
    $("lista-usuarios").innerHTML = lista.join("") ||
      '<p class="adm-vazio">Ninguém cadastrado ainda.</p>';
    const total = dados.usuarios.length + (dados.dono ? 1 : 0);
    $("usuarios-total").textContent = `· ${total} ${total === 1 ? "pessoa" : "pessoas"}`;
    if (document.activeElement !== $("senha-padrao")) $("senha-padrao").value = dados.senhaPadrao || "";
    $("usuario-botao").disabled = !dados.senhaPadrao;
    $("usuario-botao").title = dados.senhaPadrao ? "" : "Defina a senha padrão primeiro";
  }

  async function carregar() {
    $("lista-usuarios").innerHTML = '<p class="adm-vazio">Carregando…</p>';
    IBJ.mostrarErro($("usuarios-aviso"), "");
    try {
      dados = await IBJ.api("/api/usuarios");
      render();
      if (!dados.senhaPadrao) {
        IBJ.mostrarErro($("usuarios-aviso"), "Para adicionar pessoas, defina primeiro a senha padrão.");
      }
    } catch (falha) {
      $("lista-usuarios").innerHTML = "";
      IBJ.mostrarErro($("usuarios-aviso"), falha.message);
    }
  }

  // ---------- senha padrão ----------
  $("form-senha-padrao").addEventListener("submit", async (e) => {
    e.preventDefault();
    const senha = $("senha-padrao").value.trim();
    if (senha.length < 8) return IBJ.toast("A senha padrão precisa ter pelo menos 8 caracteres.", "erro");
    const b = $("senha-padrao-botao");
    IBJ.ocupado(b, true, "");
    try {
      await IBJ.api("/api/usuarios", { metodo: "PUT", corpo: { senhaPadrao: senha } });
      IBJ.toast("Senha padrão salva.");
      carregar();
    } catch (falha) {
      IBJ.toast(falha.message, "erro");
    } finally {
      IBJ.ocupado(b, false);
    }
  });

  // ---------- adicionar ----------
  $("form-usuario").addEventListener("submit", async (e) => {
    e.preventDefault();
    const erro = $("usuario-erro");
    IBJ.mostrarErro(erro, "");
    const corpo = {
      nome: $("us-nome").value.trim(),
      email: $("us-email").value.trim(),
      papel: document.querySelector('input[name="us-papel"]:checked').value,
    };
    if (!corpo.nome) return IBJ.mostrarErro(erro, "Informe o nome.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(corpo.email)) return IBJ.mostrarErro(erro, "Informe um e-mail válido.");
    const b = $("usuario-botao");
    IBJ.ocupado(b, true, "Adicionando…");
    try {
      await IBJ.api("/api/usuarios", { metodo: "POST", corpo });
      $("form-usuario").reset();
      await carregar();
      instrucoes(corpo.nome, corpo.email);
    } catch (falha) {
      IBJ.mostrarErro(erro, falha.message);
    } finally {
      IBJ.ocupado(b, false);
      $("usuario-botao").disabled = !dados.senhaPadrao;
    }
  });

  // Mensagem pronta para mandar à pessoa (WhatsApp, e-mail…)
  function instrucoes(nome, email) {
    const texto =
      `Olá, ${nome.split(" ")[0]}! Você agora tem acesso à área restrita do site da Igreja Batista Jardins.\n\n` +
      `Endereço: ${location.origin}/admin/\nE-mail: ${email}\nSenha provisória: ${dados.senhaPadrao}\n\n` +
      `No primeiro acesso, o site vai pedir para você criar a sua própria senha.`;
    IBJ.confirmar({
      titulo: "Pessoa adicionada",
      texto: "Quer copiar uma mensagem com o endereço, o e-mail e a senha provisória para enviar a ela?",
      botao: "Copiar mensagem",
      perigo: false,
      icone: "fa-user-check",
    }).then(async (copiar) => {
      if (!copiar) return;
      try {
        await navigator.clipboard.writeText(texto);
        IBJ.toast("Mensagem copiada. É só colar no WhatsApp ou e-mail.");
      } catch {
        IBJ.toast("Não foi possível copiar automaticamente.", "erro");
      }
    });
  }

  // ---------- ações na lista ----------
  $("lista-usuarios").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-acao]");
    const item = b && b.closest(".adm-us-item");
    if (!item) return;
    const u = dados.usuarios.find((x) => x.email === item.dataset.email);
    if (!u) return;
    const acao = b.dataset.acao;
    if (acao === "editar") return abrirEdicao(u);

    const textos = {
      redefinir: {
        titulo: `Redefinir a senha de ${u.nome}?`,
        texto: "A senha volta a ser a senha padrão e a pessoa terá de criar uma nova no próximo acesso. Ela sai de todos os aparelhos.",
        botao: "Redefinir",
        perigo: false,
        corpo: { redefinirSenha: true },
        ok: "Senha redefinida para a senha padrão.",
      },
      bloquear: {
        titulo: `Bloquear ${u.nome}?`,
        texto: "A pessoa sai na hora de todos os aparelhos e não consegue mais entrar até ser desbloqueada.",
        botao: "Bloquear",
        corpo: { bloqueado: true },
        ok: "Acesso bloqueado.",
      },
      desbloquear: {
        titulo: `Desbloquear ${u.nome}?`,
        texto: "A pessoa volta a conseguir entrar com a senha que já tinha.",
        botao: "Desbloquear",
        perigo: false,
        corpo: { bloqueado: false },
        ok: "Acesso liberado.",
      },
      excluir: {
        titulo: `Excluir ${u.nome}?`,
        texto: "O acesso é removido de vez. Para voltar, será preciso adicionar a pessoa de novo.",
        botao: "Excluir",
        ok: "Usuário excluído.",
      },
    }[acao];
    if (!textos) return;
    if (!(await IBJ.confirmar({ perigo: true, ...textos }))) return;
    b.disabled = true;
    try {
      if (acao === "excluir") await IBJ.api("/api/usuarios", { metodo: "DELETE", corpo: { email: u.email } });
      else await IBJ.api("/api/usuarios", { metodo: "PATCH", corpo: { email: u.email, ...textos.corpo } });
      IBJ.toast(textos.ok);
      carregar();
    } catch (falha) {
      IBJ.toast(falha.message, "erro");
      b.disabled = false;
    }
  });

  // ---------- editar ----------
  function abrirEdicao(u) {
    editando = u;
    IBJ.mostrarErro($("ed-erro"), "");
    $("ed-email").textContent = u.email;
    $("ed-nome").value = u.nome;
    const voce = u.email === dados.eu;
    $("ed-papel-bloco").hidden = voce; // ninguém muda o próprio perfil
    const radio = document.querySelector(`input[name="ed-papel"][value="${u.papel}"]`);
    if (radio) radio.checked = true;
    modal.show();
  }
  $("modal-usuario").addEventListener("shown.bs.modal", () => $("ed-nome").focus());

  $("form-editar-usuario").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!editando) return;
    const nome = $("ed-nome").value.trim();
    if (!nome) return IBJ.mostrarErro($("ed-erro"), "Informe o nome.");
    const corpo = { email: editando.email, nome };
    if (!$("ed-papel-bloco").hidden) corpo.papel = document.querySelector('input[name="ed-papel"]:checked').value;
    const b = $("ed-botao");
    IBJ.ocupado(b, true);
    try {
      await IBJ.api("/api/usuarios", { metodo: "PATCH", corpo });
      modal.hide();
      IBJ.toast("Alterações salvas.");
      if (editando.email === dados.eu) {
        IBJ.usuario.nome = nome;
        $("eu-nome").textContent = $("conta-nome").textContent = nome;
        $("eu-avatar").textContent = $("conta-avatar").textContent = IBJ.iniciais(nome);
      }
      carregar();
    } catch (falha) {
      IBJ.mostrarErro($("ed-erro"), falha.message);
    } finally {
      IBJ.ocupado(b, false);
    }
  });

  IBJ.secoes.usuarios = { carregar };
})();
