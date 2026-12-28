// Relatórios da área restrita: acessos do site e pedidos de oração, por período.
(function () {
  const form = document.getElementById("form-periodo");
  const de = document.getElementById("rel-de");
  const ate = document.getElementById("rel-ate");
  const aviso = document.getElementById("rel-aviso");
  const acessosTotal = document.getElementById("acessos-total");
  const acessosDias = document.getElementById("acessos-dias");
  const pedidosTotal = document.getElementById("pedidos-total");
  const listaPedidos = document.getElementById("lista-pedidos");
  const periodoTexto = document.getElementById("rel-periodo-texto");
  let pedidos = [];
  let consulta = 0;

  const dataBR = (iso) => iso.split("-").reverse().join("/");
  const dataHora = (ms) => new Date(ms).toLocaleString("pt-BR", { timeZone: "America/Fortaleza", dateStyle: "short", timeStyle: "short" });

  function elemento(tag, texto, classe) {
    const el = document.createElement(tag);
    el.textContent = texto;
    if (classe) el.className = classe;
    return el;
  }

  function avisar(texto) {
    aviso.textContent = texto;
    aviso.hidden = !texto;
  }

  async function carregar() {
    avisar("");
    if (de.value && ate.value && de.value > ate.value) return avisar("A data inicial é posterior à final.");
    const atual = ++consulta;
    const filtro = new URLSearchParams({ de: de.value, ate: ate.value }).toString();
    periodoTexto.textContent = de.value || ate.value
      ? `Período: ${de.value ? dataBR(de.value) : "início"} a ${ate.value ? dataBR(ate.value) : "hoje"}`
      : "Período: tudo";
    // limpa antes: nunca mostrar números de outro período se a busca falhar
    pedidos = [];
    acessosTotal.textContent = pedidosTotal.textContent = "…";
    acessosDias.replaceChildren();
    listaPedidos.replaceChildren(elemento("p", "Carregando…", "adm-vazio"));
    try {
      const [acessos, lista] = await Promise.all([IBJ.api(`/api/acessos?${filtro}`), IBJ.api(`/api/oracao?${filtro}`)]);
      if (atual !== consulta) return;
      acessosTotal.textContent = acessos.total.toLocaleString("pt-BR");
      acessosDias.replaceChildren(...acessos.dias.map((d) => {
        const linha = document.createElement("tr");
        linha.append(elemento("td", dataBR(d.data)), elemento("td", d.total.toLocaleString("pt-BR"), "text-end"));
        return linha;
      }));
      if (!acessos.dias.length) {
        const linha = document.createElement("tr");
        const td = elemento("td", "Sem acessos no período.", "adm-vazio");
        td.colSpan = 2;
        linha.append(td);
        acessosDias.append(linha);
      }
      pedidos = lista;
      renderPedidos();
    } catch (erro) {
      if (atual !== consulta) return;
      acessosTotal.textContent = pedidosTotal.textContent = "–";
      listaPedidos.replaceChildren();
      avisar(erro.message);
    }
  }

  function renderPedidos() {
    pedidosTotal.textContent = pedidos.length.toLocaleString("pt-BR");
    if (!pedidos.length) {
      listaPedidos.replaceChildren(elemento("p", "Nenhum pedido no período.", "adm-vazio"));
      return;
    }
    listaPedidos.replaceChildren(...pedidos.map((p) => {
      const item = document.createElement("article");
      item.className = "adm-pedido";
      const botao = document.createElement("button");
      botao.type = "button";
      botao.className = "adm-btn-icone adm-btn-icone-perigo";
      botao.innerHTML = '<i class="fa-regular fa-trash-can"></i>';
      botao.title = "Excluir";
      botao.setAttribute("aria-label", `Excluir pedido de ${p.nome}`);
      botao.addEventListener("click", () => excluir(p.id, botao));
      const quem = document.createElement("div");
      quem.append(elemento("strong", p.nome), elemento("small", dataHora(p.em)));
      const topo = document.createElement("div");
      topo.className = "adm-pedido-topo";
      topo.append(quem, botao);
      item.append(topo, elemento("p", p.pedido));
      return item;
    }));
  }

  async function excluir(id, botao) {
    const ok = await IBJ.confirmar({ titulo: "Excluir este pedido?", texto: "Não é possível desfazer.", botao: "Excluir" });
    if (!ok) return;
    botao.disabled = true;
    try {
      await IBJ.api("/api/oracao", { metodo: "DELETE", corpo: { id } });
      pedidos = pedidos.filter((p) => p.id !== id);
      renderPedidos();
      IBJ.toast("Pedido excluído.");
    } catch (erro) {
      IBJ.toast(erro.message, "erro");
      botao.disabled = false;
    }
  }

  // aspas escapadas; apóstrofo impede que o Excel execute texto como fórmula
  const celula = (v) => `"${String(v).replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""')}"`;

  document.getElementById("rel-csv").addEventListener("click", () => {
    if (!pedidos.length) return avisar("Não há pedidos no período para baixar.");
    const linhas = [["Data", "Nome", "Pedido"], ...pedidos.map((p) => [dataHora(p.em), p.nome, p.pedido])];
    const csv = "﻿" + linhas.map((l) => l.map(celula).join(";")).join("\r\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    link.download = `pedidos-de-oracao_${de.value || "inicio"}_${ate.value || "hoje"}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  });

  document.getElementById("rel-imprimir").addEventListener("click", () => window.print());
  const atalhos = document.querySelectorAll("[data-atalho]");
  const marcar = (nome) => atalhos.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.atalho === nome)));
  // dia no horário de Natal/RN (UTC-3), há "n" dias
  const diaISO = (n) => new Date(Date.now() - 3 * 3600e3 - n * 86400e3).toISOString().slice(0, 10);

  atalhos.forEach((botao) => botao.addEventListener("click", () => {
    const nome = botao.dataset.atalho;
    const hoje = diaISO(0);
    const inicio = { hoje, 7: diaISO(6), 30: diaISO(29), mes: `${hoje.slice(0, 8)}01`, tudo: "" };
    de.value = inicio[nome];
    ate.value = nome === "tudo" ? "" : hoje;
    marcar(nome);
    carregar();
  }));

  form.addEventListener("submit", (e) => { e.preventDefault(); marcar(""); carregar(); });

  IBJ.secoes.relatorios = { carregar };
})();
