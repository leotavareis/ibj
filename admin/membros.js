// Membros: quem se cadastrou no App IBJ. Lista, busca, editar, senha nova,
// bloquear, excluir, exportar e o QR Code que leva ao cadastro.
(function () {
  const $ = (id) => document.getElementById(id);
  const esc = (t) => IBJ.escapar(t);
  const VINCULOS = { membro: "Membro", congregado: "Congregado", visitante: "Visitante" };
  const LINK_CADASTRO = "https://app.ibjardins.com.br/cadastro";
  let lista = [];
  let editando = null;
  const modal = new bootstrap.Modal($("modal-membro"));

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
    return lista.filter((m) =>
      (!vinculo || m.vinculo === vinculo) &&
      (!busca || m.nome.toLowerCase().includes(busca) || m.email.includes(busca) || (m.endereco && m.endereco.bairro.toLowerCase().includes(busca)) || (digitos.length >= 3 && m.telefone.replace(/\D/g, "").includes(digitos)))
    );
  }

  function render() {
    const cont = { membro: 0, congregado: 0, visitante: 0 };
    lista.forEach((m) => cont[m.vinculo]++);
    $("membros-resumo").textContent = lista.length
      ? `${lista.length} cadastro${lista.length > 1 ? "s" : ""}: ${cont.membro} membro${cont.membro === 1 ? "" : "s"}, ${cont.congregado} congregado${cont.congregado === 1 ? "" : "s"}, ${cont.visitante} visitante${cont.visitante === 1 ? "" : "s"}`
      : "Ninguém se cadastrou ainda.";
    const itens = filtrados();
    $("lista-membros").innerHTML = itens.length ? itens.map((m) => {
      const i = idade(m.nascimento);
      return `<div class="adm-us-item${m.bloqueado ? " adm-us-bloqueado" : ""}" data-id="${esc(m.id)}">
        <span class="adm-avatar">${esc(IBJ.iniciais(m.nome))}</span>
        <div class="adm-us-info">
          <strong>${esc(m.nome)}</strong>
          <span class="adm-mb-contato">${esc(m.telefone)} · ${esc(m.email)}</span>
          <small>Cadastro em ${quando(m.criadoEm)}${i !== null ? ` · ${i} anos` : ""}${m.endereco ? ` · <i class="fa-solid fa-location-dot"></i> ${esc(m.endereco.bairro)}, ${esc(m.endereco.cidade)}` : ""}</small>
        </div>
        <div class="adm-us-etiquetas">
          <span class="adm-etiqueta${m.vinculo === "membro" ? " adm-etiqueta-destaque" : ""}">${VINCULOS[m.vinculo]}</span>
          ${m.bloqueado ? '<span class="adm-etiqueta adm-etiqueta-perigo"><i class="fa-solid fa-ban me-1"></i>Bloqueado</span>' : ""}
        </div>
        <div class="adm-us-acoes">
          ${botao("editar", "fa-regular fa-pen-to-square", "Editar")}
          ${botao("senha", "fa-solid fa-key", "Gerar senha nova")}
          ${m.bloqueado ? botao("desbloquear", "fa-solid fa-lock-open", "Desbloquear") : botao("bloquear", "fa-solid fa-ban", "Bloquear")}
          ${botao("excluir", "fa-regular fa-trash-can", "Excluir", true)}
        </div>
      </div>`;
    }).join("") : `<p class="adm-vazio">${lista.length ? "Ninguém encontrado com esse filtro." : "Os cadastros feitos pelo QR Code aparecem aqui."}</p>`;
  }
  $("membros-busca").addEventListener("input", render);
  $("membros-vinculo").addEventListener("change", render);

  async function carregar() {
    desenharQR();
    $("lista-membros").innerHTML = '<p class="adm-vazio">Carregando…</p>';
    try {
      lista = await IBJ.api("/api/app?acao=membros");
      render();
    } catch (falha) {
      $("lista-membros").innerHTML = "";
      IBJ.toast(falha.message, "erro");
    }
  }

  // ---------- exportar (abre no Excel) ----------
  $("membros-exportar").addEventListener("click", () => {
    const campo = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const linhas = [["Nome", "Telefone", "E-mail", "Vínculo", "Nascimento", "Rua", "Número", "Complemento", "Bairro", "Cidade", "UF", "CEP", "Cadastro em", "Bloqueado"]];
    filtrados().forEach((m) => {
      const e = m.endereco || {};
      linhas.push([m.nome, m.telefone, m.email, VINCULOS[m.vinculo], m.nascimento ? m.nascimento.split("-").reverse().join("/") : "",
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

  IBJ.secoes.membros = { carregar };
})();
