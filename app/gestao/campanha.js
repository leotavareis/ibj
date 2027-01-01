// Gestão > Campanha de Leitura: resumo, participantes, extrato e exportação.
// Na tela os nomes aparecem inteiros; no PDF e no PNG, só as iniciais.
(function () {
  const $ = (id) => document.getElementById(id);
  const esc = (t) => IBJ.escapar(t);
  const numero = (n) => Number(n || 0).toLocaleString("pt-BR");
  const dataBR = (iso) => (iso ? iso.split("-").reverse().slice(0, 2).join("/") : "—");
  let dados = null;
  let livros = null;

  // quem já leu alguma coisa; os demais só entram na contagem
  const lendo = () => dados.pessoas.filter((p) => p.lidos);
  const indicadores = () => {
    const l = lendo();
    return [
      ["Cadastrados", dados.pessoas.length],
      ["Já começaram", l.length],
      ["Em dia", l.filter((p) => !p.atrasados).length],
      ["Com atraso", l.filter((p) => p.atrasados).length],
      ["Capítulos lidos", l.reduce((t, p) => t + p.lidos, 0)],
    ];
  };

  function desenhar() {
    $("pl-resumo").innerHTML = indicadores().map(([t, v]) =>
      `<div class="adm-cartao pl-numero"><div class="adm-numero">${numero(v)}</div><span>${t}</span></div>`).join("");
    const l = lendo();
    $("pl-lista").innerHTML = l.length ? l.map((p, i) => `<li>
        <button type="button" class="pl-pessoa" data-id="${esc(p.id)}" aria-expanded="false">
          <b class="pl-posicao">${i + 1}º</b>
          <span class="pl-nome"><strong>${esc(p.nome)}</strong>
            <small>${numero(p.lidos)} cap. · ${p.semanasCompletas} sem. completa${p.semanasCompletas === 1 ? "" : "s"} · ${p.atrasados ? `${numero(p.atrasados)} atrasado${p.atrasados > 1 ? "s" : ""}` : "em dia"} · última ${dataBR(p.ultimaLeitura)}</small></span>
          <span class="pl-pontos">${numero(p.pontos)}<small>pontos</small></span>
        </button>
        <div class="pl-extrato" hidden></div>
      </li>`).join("") : `<li class="adm-vazio">Ninguém marcou leitura ainda.</li>`;
  }

  async function carregar() {
    IBJ.mostrarErro($("pl-aviso"), "");
    if (!dados) $("pl-lista").innerHTML = `<li class="adm-vazio">Carregando…</li>`;
    try {
      dados = await IBJ.api("/api/leitura?acao=painel");
      desenhar();
    } catch (erro) {
      if (!dados) $("pl-lista").innerHTML = "";
      IBJ.mostrarErro($("pl-aviso"), erro.message);
    }
  }

  const nomeCap = (id, cap) => {
    const l = livros.find((x) => x.id === id);
    return l.capitulos === 1 ? l.nome : `${l.nome} ${cap}`;
  };

  $("pl-lista").addEventListener("click", async (e) => {
    const b = e.target.closest(".pl-pessoa");
    if (!b) return;
    const caixa = b.nextElementSibling;
    caixa.hidden = !caixa.hidden;
    b.setAttribute("aria-expanded", String(!caixa.hidden));
    if (caixa.hidden) return;
    caixa.innerHTML = `<p class="adm-vazio">Carregando o extrato…</p>`;
    try {
      const [p, l] = await Promise.all([
        IBJ.api(`/api/leitura?acao=painel&id=${encodeURIComponent(b.dataset.id)}`),
        livros || fetch("/app/leitura/livros.json").then((r) => r.json()),
      ]);
      livros = l;
      caixa.innerHTML = `<ul>${p.extrato.map((x) => `<li>
          <span>${x.tipo === "semana" ? `Semana ${x.semana} completa em dia` : `${esc(nomeCap(x.livro, x.capitulo))} · ${x.tipo === "em-dia" ? "em dia" : "atrasado"}`}
          <small>${dataBR(x.dia)}</small></span><b>+${x.pontos}</b></li>`).join("")}</ul>`;
    } catch (erro) {
      caixa.innerHTML = `<p class="adm-vazio">${esc(erro.message)}</p>`;
    }
  });
  $("pl-atualizar").addEventListener("click", carregar);

  // ---------- exportar (só iniciais) ----------
  const titulo = () => `Campanha de Leitura Bíblica 2027 · ${dados.hoje.split("-").reverse().join("/")}`;
  const linhas = () => lendo().map((p, i) => [`${i + 1}º`, IBJ.iniciais(p.nome), numero(p.pontos), numero(p.lidos), numero(p.atrasados), numero(p.semanasCompletas)]);
  const COLUNAS = ["Posição", "Iniciais", "Pontos", "Capítulos", "Atrasados", "Semanas"];

  $("pl-pdf").addEventListener("click", () => {
    if (!dados) return;
    const folha = document.createElement("div");
    folha.id = "pl-impressao";
    folha.innerHTML = `<h1>${esc(titulo())}</h1>
      <p>${indicadores().map(([t, v]) => `${t}: <strong>${numero(v)}</strong>`).join(" · ")}</p>
      <table><thead><tr>${COLUNAS.map((c) => `<th>${c}</th>`).join("")}</tr></thead>
      <tbody>${linhas().map((l) => `<tr>${l.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
    $("pl-impressao")?.remove();
    document.body.append(folha);
    document.body.classList.add("imprimindo-painel");
    window.addEventListener("afterprint", () => {
      document.body.classList.remove("imprimindo-painel");
      folha.remove();
    }, { once: true });
    window.print(); // "Salvar como PDF" na janela de impressão
  });

  $("pl-png").addEventListener("click", () => {
    if (!dados) return;
    const L = 1080;
    const x = [48, 220, 420, 580, 740, 900]; // início de cada coluna
    const corpo = linhas();
    const tela = document.createElement("canvas");
    tela.width = L;
    tela.height = 330 + Math.max(1, corpo.length) * 52;
    const c = tela.getContext("2d");
    const escrever = (t, px, py, fonte, cor = "#1f2a24") => {
      c.font = `${fonte} Nunito, Arial, sans-serif`;
      c.fillStyle = cor;
      c.fillText(t, px, py);
    };
    c.fillStyle = "#fff";
    c.fillRect(0, 0, L, tela.height);
    escrever(titulo(), 48, 72, "800 34px");
    indicadores().forEach(([t, v], i) => {
      escrever(numero(v), 48 + i * 200, 150, "800 40px", "#0c7d36");
      escrever(t, 48 + i * 200, 180, "600 20px", "#5f6b64");
    });
    COLUNAS.forEach((t, i) => escrever(t, x[i], 248, "800 22px"));
    c.fillRect(48, 264, L - 96, 2);
    corpo.forEach((l, k) => l.forEach((t, i) => escrever(t, x[i], 308 + k * 52, "600 26px")));
    if (!corpo.length) escrever("Ninguém marcou leitura ainda.", 48, 308, "600 26px");
    tela.toBlob((blob) => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `campanha-de-leitura_${dados.hoje}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
  });

  IBJ.secoes["painel-leitura"] = { carregar };
})();
