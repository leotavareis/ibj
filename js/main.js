// Número de WhatsApp da igreja — formato internacional sem símbolos, ex: 5584999999999
const WHATSAPP_IGREJA = "5584981371496";

document.addEventListener("DOMContentLoaded", () => {
  const anoAtual = document.getElementById("anoAtual");
  if (anoAtual) anoAtual.textContent = new Date().getFullYear();

  const formOracao = document.getElementById("formOracao");
  if (formOracao) {
    formOracao.addEventListener("submit", (e) => {
      e.preventDefault();

      const nome = document.getElementById("nomeOracao").value.trim();
      const pedido = document.getElementById("pedidoOracao").value.trim();

      const mensagem = `Olá! Meu nome é ${nome} e gostaria de enviar um pedido de oração:\n\n${pedido}`;
      const mensagemCodificada = encodeURIComponent(mensagem);

      if (!WHATSAPP_IGREJA) {
        alert("O número de WhatsApp da igreja ainda não foi configurado. Fale com a administração do site.");
        return;
      }

      // registra o pedido para o relatório; se falhar, o WhatsApp segue normalmente
      fetch("/api/oracao", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nome, pedido }),
        keepalive: true,
      }).catch(() => {});

      window.open(`https://wa.me/${WHATSAPP_IGREJA}?text=${mensagemCodificada}`, "_blank");
      formOracao.reset();
    });
  }

  initMenuMobile();
  contarAcesso();
  initHeroPixelCanvas();
  initHeroCarrossel();
  initPopup();
  initMapa();
});

// Menu mobile: fecha ao tocar fora, ao escolher um item ou com Esc
function initMenuMobile() {
  const menu = document.getElementById("navMenu");
  const botao = document.querySelector('[data-bs-target="#navMenu"]');
  if (!menu || !botao || typeof bootstrap === "undefined") return;

  const fechar = () => {
    if (menu.classList.contains("show")) {
      bootstrap.Collapse.getOrCreateInstance(menu, { toggle: false }).hide();
    }
  };

  // "pointerup" em vez de "click": o Safari do iPhone não propaga o clique em áreas não clicáveis.
  // Rolar a página com o dedo não dispara "pointerup", então o menu só fecha com toque.
  document.addEventListener("pointerup", (e) => {
    if (!menu.contains(e.target) && !botao.contains(e.target)) fechar();
  });

  menu.addEventListener("click", (e) => {
    if (e.target.closest("a")) fechar();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") fechar();
  });
}

// Conta um acesso por visita (recarregar a página na mesma aba não conta de novo)
function contarAcesso() {
  try {
    if (sessionStorage.getItem("ibjAcesso")) return;
    sessionStorage.setItem("ibjAcesso", "1");
  } catch {}
  fetch("/api/acessos", { method: "POST", keepalive: true }).catch(() => {});
}

// Mapa interativo (Leaflet) da localização da igreja
function initMapa() {
  const el = document.getElementById("ibjMapa");
  if (!el) return;

  const lat = parseFloat(el.dataset.lat);
  const lon = parseFloat(el.dataset.lon);

  if (typeof L === "undefined") {
    el.innerHTML = `<iframe src="https://www.google.com/maps?q=${lat},${lon}&output=embed" width="100%" height="100%" style="border:0" loading="lazy" referrerpolicy="no-referrer-when-downgrade" title="Mapa da Igreja Batista Jardins"></iframe>`;
    return;
  }

  const map = L.map(el, {
    scrollWheelZoom: false,
  }).setView([lat, lon], 16);

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    maxZoom: 19,
  }).addTo(map);

  const icone = L.divIcon({
    className: "ibj-mapa-marcador",
    html: '<i class="fa-solid fa-location-dot"></i>',
    iconSize: [32, 32],
    iconAnchor: [16, 32],
    popupAnchor: [0, -30],
  });

  L.marker([lat, lon], { icon: icone })
    .addTo(map)
    .bindPopup(
      "<strong>Igreja Batista Jardins</strong><br>Rua Sebastião Piau, 90, Cidade Rosas II<br>" +
        '<a href="https://www.google.com/maps/dir/?api=1&destination=' +
        lat + "," + lon +
        '" target="_blank" rel="noopener">Como chegar</a>'
    )
    .openPopup();

  el.addEventListener("click", () => map.scrollWheelZoom.enable());
  el.addEventListener("mouseleave", () => map.scrollWheelZoom.disable());

  new ResizeObserver(() => map.invalidateSize()).observe(el);
}

// Efeito de partículas (pixels) animadas sobre a imagem do hero
function initHeroPixelCanvas() {
  const canvas = document.getElementById("heroPixelCanvas");
  const hero = document.getElementById("topo");
  if (!canvas || !hero) return;

  const ctx = canvas.getContext("2d");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const gap = 6;
  const color = "rgba(255, 255, 255, 0.8)";
  let pixels = [];
  let rafId = null;

  function rand(min, max) {
    return Math.random() * (max - min) + min;
  }

  function createPixel(x, y, w, h) {
    const dx = x - w / 2;
    const dy = y - h / 2;
    return {
      x, y,
      size: 0,
      sizeStep: rand(0.12, 0.28),
      maxSize: rand(0.5, 2),
      speed: rand(0.08, 0.4) * 0.03,
      delay: reducedMotion ? 0 : Math.sqrt(dx * dx + dy * dy) * 0.65,
      counter: 0,
      counterStep: rand(1.8, 3.2) + (w + h) * 0.008,
      isShimmer: false,
      isReverse: false,
    };
  }

  function buildPixels() {
    const { width, height } = hero.getBoundingClientRect();
    const w = Math.floor(width);
    const h = Math.floor(height);
    canvas.width = w;
    canvas.height = h;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;

    pixels = [];
    for (let x = 0; x < w; x += gap) {
      for (let y = 0; y < h; y += gap) {
        pixels.push(createPixel(x, y, w, h));
      }
    }
  }

  function step(p) {
    if (p.counter <= p.delay) {
      p.counter += p.counterStep;
      return;
    }
    if (p.size >= p.maxSize) p.isShimmer = true;

    if (p.isShimmer) {
      if (p.size >= p.maxSize) p.isReverse = true;
      else if (p.size <= 0.5) p.isReverse = false;
      p.size += p.isReverse ? -p.speed : p.speed;
    } else {
      p.size += p.sizeStep;
    }
  }

  function draw() {
    // coberto por outro slide do carrossel: não gasta bateria desenhando
    if (hero.classList.contains("ibj-hero--fora")) {
      rafId = requestAnimationFrame(draw);
      return;
    }
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = color;
    for (const p of pixels) {
      step(p);
      const offset = 1 - p.size * 0.5;
      ctx.fillRect(p.x + offset, p.y + offset, p.size, p.size);
    }
    rafId = requestAnimationFrame(draw);
  }

  buildPixels();
  draw();

  const resizeObserver = new ResizeObserver(() => {
    cancelAnimationFrame(rafId);
    buildPixels();
    draw();
  });
  resizeObserver.observe(hero);
}

// Foto com versão própria para tela em pé (celular), quando houver.
function carregarFotoHero(picture, { imagem, imagemCelular }) {
  const img = picture.querySelector("img");
  if (imagemCelular) {
    const fonte = document.createElement("source");
    fonte.media = "(orientation: portrait)";
    fonte.srcset = imagemCelular;
    picture.prepend(fonte);
  }
  img.src = imagem;
  return img.decode().then(() => true, () => false);
}

// Imagem principal escolhida no painel, no lugar da foto original do site.
async function aplicarPrincipalHero(hero, principal) {
  const lembrar = (sim) => {
    hero.classList.toggle("ibj-hero--propria", sim);
    try {
      if (sim) localStorage.setItem("ibjHeroPropria", "1");
      else localStorage.removeItem("ibjHeroPropria");
    } catch {}
  };
  if (!principal) return lembrar(false);
  const fundo = document.createElement("picture");
  fundo.className = "ibj-hero-fundo";
  const img = document.createElement("img");
  img.alt = "";
  fundo.append(img);
  hero.prepend(fundo);
  if (!(await carregarFotoHero(fundo, principal))) {
    fundo.remove();
    return lembrar(false);
  }
  fundo.classList.add("ativo");
  // a original só sai depois que a nova cobriu tudo
  setTimeout(() => lembrar(true), 700);
}

// Carrossel da hero: a imagem principal com a logo é o slide 0; os outros vêm do
// painel (/api/hero). Sem imagens, ou se a API falhar, a hero fica como sempre foi.
async function initHeroCarrossel() {
  const hero = document.getElementById("topo");
  if (!hero) return;
  let dados = null;
  try {
    const r = await fetch("/api/hero");
    if (r.ok) dados = await r.json();
  } catch {}
  if (!dados || !Array.isArray(dados.slides)) return hero.classList.remove("ibj-hero--propria");
  aplicarPrincipalHero(hero, dados.principal);
  const lista = dados.slides;
  if (!lista.length) return;

  const criar = (tag, classe, texto) => {
    const el = document.createElement(tag);
    if (classe) el.className = classe;
    if (texto) el.textContent = texto;
    return el;
  };

  // A imagem só é baixada quando o slide está para aparecer (ver preparar).
  const slides = lista.map((s) => {
    const el = criar("div", "ibj-slide" + (s.titulo || s.texto || s.botao ? " ibj-slide--texto" : ""));
    const foto = criar("picture");
    const img = criar("img");
    img.alt = "";
    foto.append(img);
    const corpo = criar("div", "container ibj-slide-corpo");
    if (s.titulo) corpo.append(criar("h2", "ibj-slide-titulo", s.titulo));
    if (s.texto) corpo.append(criar("p", "ibj-slide-texto", s.texto));
    if (s.botao && s.link) {
      const a = criar("a", "ibj-slide-botao", s.botao);
      a.href = s.link;
      if (/^https?:/i.test(s.link)) { a.target = "_blank"; a.rel = "noopener"; }
      corpo.append(a);
    }
    el.append(foto, corpo);
    return { el, foto, dados: s, pronto: null };
  });

  function preparar(i) {
    const s = slides[i - 1];
    if (!s) return Promise.resolve(true);
    return (s.pronto ||= carregarFotoHero(s.foto, s.dados));
  }

  const controles = criar("div", "ibj-hero-controles");
  const faixa = criar("div", "container");
  controles.append(faixa);
  const total = slides.length + 1;
  const pontos = Array.from({ length: total }, (_, i) => {
    const b = criar("button", "ibj-hero-ponto");
    b.type = "button";
    b.setAttribute("aria-label", `Mostrar destaque ${i + 1} de ${total}`);
    b.append(criar("span"));
    b.addEventListener("click", () => ir(i));
    return b;
  });
  const pausa = criar("button", "ibj-hero-pausa");
  pausa.type = "button";
  faixa.append(...pontos, pausa);

  let atual = 0;
  let pedido = 0;

  function mostrar(i) {
    atual = i;
    hero.classList.toggle("ibj-hero--fora", i !== 0);
    slides.forEach((s, n) => s.el.classList.toggle("ativo", n === i - 1));
    pontos.forEach((p, n) => (n === i ? p.setAttribute("aria-current", "true") : p.removeAttribute("aria-current")));
    preparar((i + 1) % total);
  }

  // Só troca depois que a imagem carregou; se ela falhar, pula para a próxima.
  async function ir(i, passo = 1) {
    const este = ++pedido;
    for (let n = 0; n < total; n++) {
      const ok = await preparar(i);
      if (este !== pedido) return; // outro clique chegou antes
      if (ok) {
        if (i !== atual) return mostrar(i);
        // todas as outras falharam: recomeça a contagem do mesmo slide
        pontos[i].removeAttribute("aria-current");
        void pontos[i].offsetWidth;
        pontos[i].setAttribute("aria-current", "true");
        return;
      }
      i = (i + passo + total) % total;
    }
  }
  const proximo = () => ir((atual + 1) % total, 1);
  const anterior = () => ir((atual - 1 + total) % total, -1);

  controles.addEventListener("animationend", (e) => {
    if (e.animationName === "ibj-hero-tempo") proximo();
  });

  function pausar(sim) {
    hero.classList.toggle("ibj-hero--pausado", sim);
    pausa.innerHTML = `<i class="fa-solid ${sim ? "fa-play" : "fa-pause"}" aria-hidden="true"></i>`;
    pausa.setAttribute("aria-label", sim ? "Continuar a troca automática" : "Pausar a troca automática");
  }
  pausa.addEventListener("click", () => pausar(!hero.classList.contains("ibj-hero--pausado")));
  pausar(window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  // Espera enquanto a hero está fora da tela.
  new IntersectionObserver(([e]) => hero.classList.toggle("ibj-hero--espera", !e.isIntersecting), { threshold: 0.2 }).observe(hero);

  // Deslizar com o dedo, sem atrapalhar a rolagem da página.
  let toque = null;
  hero.addEventListener("touchstart", (e) => {
    toque = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  }, { passive: true });
  hero.addEventListener("touchend", (e) => {
    if (!toque) return;
    const dx = e.changedTouches[0].clientX - toque.x;
    const dy = e.changedTouches[0].clientY - toque.y;
    toque = null;
    if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    if (dx < 0) proximo();
    else anterior();
  }, { passive: true });

  hero.append(...slides.map((s) => s.el), controles);
  hero.classList.add("ibj-hero--slides");
  mostrar(0);
}

/* ===== MOMENTOS: carrossel coverflow ===== */
(async function () {
  const root = document.getElementById('momentos-carousel');
  if (!root) return;

  // Troca as fotos de reserva do HTML pela lista atual. Se a API falhar ou
  // demorar, o carrossel segue com as fotos que já estão na página.
  try {
    const r = await fetch('/api/fotos', { signal: AbortSignal.timeout(4000) });
    const lista = r.ok ? await r.json() : null;
    if (Array.isArray(lista)) {
      if (!lista.length) { document.getElementById('momentos').hidden = true; return; }
      root.querySelector('.ibj-cf-stage').replaceChildren(...lista.map((item, i) => {
        const card = document.createElement('div');
        card.className = 'ibj-cf-card';
        if (item.destaque) card.setAttribute('data-inicial', '');
        if (item.tipo === 'video') {
          card.classList.add('ibj-cf-video');
          const video = document.createElement('video');
          video.dataset.src = item.url;
          video.muted = true;
          video.loop = true;
          video.playsInline = true;
          video.preload = 'none';
          video.setAttribute('aria-label', 'Vídeo da igreja ' + (i + 1));
          const play = document.createElement('span');
          play.className = 'ibj-cf-play';
          play.innerHTML = '<i class="fa-solid fa-play"></i>';
          card.append(video, play);
        } else {
          const img = document.createElement('img');
          img.dataset.src = item.url;
          img.alt = 'Momento da igreja ' + (i + 1);
          img.decoding = 'async';
          img.draggable = false;
          card.appendChild(img);
        }
        return card;
      }));
    }
  } catch { /* mantém as fotos de reserva */ }

  const frame = root.querySelector('.ibj-cf-frame');
  const cards = Array.from(root.querySelectorAll('.ibj-cf-card'));
  const count = cards.length;
  const rotate = 44, depth = 0.6, falloff = 0.56, fade = 0.1, gap = 0.05;
  const LOAD_RADIUS = 8; // carrega a foto um pouco antes de ela ficar visível
  const ini = Math.max(0, cards.findIndex(c => c.hasAttribute('data-inicial')));
  let pos = ini, target = ini, width = 0, raf = null, drag = null;
  const midias = cards.map(c => c.querySelector('img, video'));
  // vídeos do carrossel, na ordem, para o visualizador em tela cheia
  const videosGaleria = midias.filter(m => m.tagName === 'VIDEO').map(m => m.dataset.src);

  // só baixa a foto (ou o início do vídeo) quando o card está perto do centro
  function carregar(i) {
    const m = midias[i];
    if (!m || m.getAttribute('src') || !m.dataset.src) return;
    if (m.tagName === 'VIDEO') { m.preload = 'metadata'; m.src = m.dataset.src + '#t=0.5'; }
    else m.src = m.dataset.src;
  }

  // o vídeo do centro toca mudo, em loop; os outros ficam parados
  function tocarCentro(i, dist) {
    const m = midias[i];
    if (!m || m.tagName !== 'VIDEO' || !m.getAttribute('src')) return;
    if (dist < 0.5 && !drag) { if (m.paused) m.play().catch(() => {}); }
    else if (!m.paused) m.pause();
  }

  function paint() {
    if (!width) return;
    const pitch = width * (1 + gap);
    cards.forEach((card, i) => {
      let offset = i - pos;
      offset = ((offset % count) + count) % count;
      if (offset > count / 2) offset -= count;
      const dist = Math.abs(offset);
      const ramp = Math.pow(dist, falloff);
      const tilt = Math.min(rotate * ramp, 82) * Math.sign(offset);
      card.style.transform =
        `translateX(calc(-50% + ${offset * pitch}px)) translateZ(${-depth * width * ramp}px) rotateY(${-tilt}deg)`;
      const edge = Math.min(1, Math.max(0, count / 2 - dist));
      card.style.opacity = String(Math.max(0, 1 - fade * dist) * edge);
      card.style.zIndex = String(100 - Math.round(dist));
      card.style.visibility = dist > 6 ? 'hidden' : 'visible';
      if (dist <= LOAD_RADIUS) carregar(i);
      tocarCentro(i, dist);
    });
  }

  function settle(t) {
    if (raf !== null) cancelAnimationFrame(raf);
    target = t;
    const step = () => {
      const rem = target - pos;
      if (Math.abs(rem) < 0.0004) { pos = target; paint(); raf = null; return; }
      pos += rem * 0.16;
      paint();
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }

  const nudge = by => settle(Math.round(target) + by);

  frame.addEventListener('pointerdown', e => {
    if (raf !== null) { cancelAnimationFrame(raf); raf = null; }
    frame.setPointerCapture(e.pointerId);
    target = pos;
    drag = { id: e.pointerId, x: e.clientX, pos, v: 0, t: performance.now() };
  });
  frame.addEventListener('pointermove', e => {
    if (!drag || drag.id !== e.pointerId) return;
    const pitch = width * (1 + gap);
    if (!pitch) return;
    if (Math.abs(e.clientX - drag.x) > 6) drag.moved = true;
    const now = performance.now(), prev = pos;
    pos = drag.pos - (e.clientX - drag.x) / pitch;
    drag.v = ((pos - prev) / Math.max(now - drag.t, 1)) * 1000;
    drag.t = now;
    paint();
  });
  const end = e => {
    if (!drag || drag.id !== e.pointerId) return;
    const carried = Math.max(-2, Math.min(2, drag.v * 0.18));
    const toque = !drag.moved && e.type === 'pointerup';
    drag = null;
    if (toque) {
      const card = document.elementsFromPoint(e.clientX, e.clientY).find(el => el.classList && el.classList.contains('ibj-cf-card'));
      if (card) {
        const idx = cards.indexOf(card);
        const centro = ((Math.round(pos) % count) + count) % count;
        const m = midias[idx];
        if (idx === centro && m.tagName === 'VIDEO') {
          m.pause();
          abrirVideos(videosGaleria, videosGaleria.indexOf(m.dataset.src));
          return;
        }
        if (idx === centro && window.matchMedia('(max-width: 767.98px)').matches) { abrirFoto(m.src); return; }
      }
    }
    settle(Math.round(pos + carried));
  };
  frame.addEventListener('pointerup', end);
  frame.addEventListener('pointercancel', end);
  frame.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); nudge(-1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); nudge(1); }
  });

  function abrirFoto(src) {
    const ov = document.createElement('div');
    ov.className = 'ibj-lightbox';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-label', 'Foto ampliada');
    ov.innerHTML = '<div class="ibj-lb-foto"></div><button type="button" class="ibj-lb-fechar" aria-label="Fechar">&times;</button>';
    ov.querySelector('.ibj-lb-foto').style.backgroundImage = 'url("' + src + '")';
    ov.addEventListener('contextmenu', ev => ev.preventDefault());
    // No Android, o clique do próprio toque que abriu a foto cai em cima dela e a fechava na hora.
    // Só fecha se o toque começou já com a foto aberta (detail 0 = botão acionado pelo teclado).
    let tocou = false;
    ov.addEventListener('pointerdown', () => { tocou = true; });
    ov.addEventListener('click', ev => {
      if (!tocou && ev.detail !== 0) return;
      ov.remove();
      document.body.style.overflow = '';
    });
    document.body.appendChild(ov);
    document.body.style.overflow = 'hidden';
  }

  function measure() { width = cards[0].offsetWidth; paint(); }
  measure();
  new ResizeObserver(measure).observe(frame);
})();

/* ===== AGENDA ===== */
(function () {
  const app = document.getElementById('agenda-app');
  if (!app) return;

  // Categorias (nome e cor). Estas são só a reserva: as de verdade vêm da
  // área restrita (/api/eventos?categorias=1).
  let TIPOS = {
    manha:    { nome: 'EBD', cor: '#f5a623' },
    noite:    { nome: 'Louvor e Adoração', cor: '#4b4ba8' },
    estudo:   { nome: 'Oração', cor: '#38a73a' },
    especial: { nome: 'Evento especial', cor: '#d6336c' }
  };
  const tipoDe = id => TIPOS[id] || TIPOS.especial || Object.values(TIPOS)[0] || { nome: '', cor: '#888' };
  const esc = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  // Cultos da semana (0 = domingo ... 6 = sábado). Estes são só a reserva:
  // a lista de verdade vem da área restrita (/api/eventos?semanais=1).
  let SEMANAIS = {
    0: [{ tipo: 'manha', hora: '9h', titulo: 'EBD - Escola Bíblica Dominical' }, { tipo: 'noite', hora: '18h', titulo: 'Culto de Louvor e Adoração' }],
    3: [{ tipo: 'estudo', hora: '19h30', titulo: 'Culto de Oração' }]
  };

  // Eventos especiais cadastrados pelo administrador na área restrita (/admin).
  // Começa vazio e é preenchido pela API assim que a resposta chegar — se a API
  // falhar por qualquer motivo, a agenda continua funcionando só com os cultos fixos.
  let ESPECIAIS = [];

  const pad = n => String(n).padStart(2, '0');
  const chave = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const eventosDoDia = d => {
    // culto semanal pode ter sido cancelado ou alterado só neste dia
    const lista = [];
    const k = chave(d);
    (SEMANAIS[d.getDay()] || []).forEach(({ excecoes, ...e }) => {
      if ((e.inicio && k < e.inicio) || (e.fim && k > e.fim)) return; // fora do período da repetição
      const exc = excecoes && excecoes[k];
      if (exc && exc.cancelado) return;
      lista.push(exc ? { ...e, tipo: exc.tipo || e.tipo, hora: exc.hora || e.hora, titulo: exc.titulo || e.titulo, local: exc.local || e.local, umDia: true } : e);
    });
    ESPECIAIS.filter(e => e.data === chave(d)).forEach(e => lista.push({ tipo: e.tipo || 'especial', especial: true, hora: e.hora, titulo: e.titulo, local: e.local }));
    return lista;
  };

  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  let mes = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
  let sel = new Date(hoje);

  const grade = document.getElementById('ag-grade');
  const rotuloMes = document.getElementById('ag-mes');
  const painel = document.getElementById('ag-painel');

  function proximo() {
    for (let i = 0; i < 400; i++) {
      const d = new Date(hoje); d.setDate(d.getDate() + i);
      if (eventosDoDia(d).length) return i;
    }
    return null;
  }

  // ===== Adicionar à agenda do celular (Google Calendar no Android, arquivo .ics no iOS) =====
  const pad2 = n => String(n).padStart(2, '0');
  const DIAS_RRULE = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

  function horaParaMinutos(hora) {
    const m = /(\d+)h(\d+)?/.exec(hora || '');
    return m ? { h: parseInt(m[1], 10), m: m[2] ? parseInt(m[2], 10) : 0 } : { h: 9, m: 0 };
  }

  function montarEventoCalendario(e, diaBase) {
    const { h, m } = horaParaMinutos(e.hora);
    const inicio = new Date(diaBase);
    inicio.setHours(h, m, 0, 0);
    const duracaoMin = e.tipo === 'manha' ? 60 : 90;
    const fim = new Date(inicio.getTime() + duracaoMin * 60000);
    const ate = e.fim ? `;UNTIL=${e.fim.replace(/-/g, '')}T235959` : '';
    const rrule = !e.especial && !e.umDia ? `RRULE:FREQ=WEEKLY;BYDAY=${DIAS_RRULE[diaBase.getDay()]}${ate}` : '';
    return { inicio, fim, rrule };
  }

  function formatarDataHoraLocal(d) {
    return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}T${pad2(d.getHours())}${pad2(d.getMinutes())}00`;
  }

  function ehIOS() {
    return /iP(hone|od|ad)/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  const ENDERECO_IGREJA = 'Rua Sebastião Piau, 90, Cidade Rosas II, São Gonçalo do Amarante/RN';

  function baixarICS(e, diaBase) {
    const { inicio, fim, rrule } = montarEventoCalendario(e, diaBase);
    const linhas = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Igreja Batista Jardins//Agenda//PT-BR', 'CALSCALE:GREGORIAN',
      'BEGIN:VEVENT',
      `UID:ibj-${e.tipo}-${chave(diaBase)}-${Date.now()}@igrejabatistajardins`,
      `DTSTAMP:${formatarDataHoraLocal(new Date())}Z`,
      `DTSTART:${formatarDataHoraLocal(inicio)}`,
      `DTEND:${formatarDataHoraLocal(fim)}`,
      rrule,
      `SUMMARY:${e.titulo}`,
      `LOCATION:${e.local || ENDERECO_IGREJA}`,
      'END:VEVENT', 'END:VCALENDAR',
    ].filter(Boolean).join('\r\n');
    const blob = new Blob([linhas], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${e.titulo.replace(/\s+/g, '-')}.ics`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  function abrirGoogleCalendar(e, diaBase) {
    const { inicio, fim, rrule } = montarEventoCalendario(e, diaBase);
    const params = new URLSearchParams({
      action: 'TEMPLATE',
      text: e.titulo,
      dates: `${formatarDataHoraLocal(inicio)}/${formatarDataHoraLocal(fim)}`,
      location: e.local || ENDERECO_IGREJA,
      ctz: 'America/Fortaleza',
    });
    if (rrule) params.set('recur', rrule);
    window.open(`https://www.google.com/calendar/render?${params.toString()}`, '_blank');
  }

  function adicionarAgenda(e, diaBase) {
    if (ehIOS()) baixarICS(e, diaBase);
    else abrirGoogleCalendar(e, diaBase);
  }

  function renderPainel() {
    const evs = eventosDoDia(sel);
    const diaSem = sel.toLocaleDateString('pt-BR', { weekday: 'long' });
    const mesCurto = sel.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
    const ehHoje = chave(sel) === chave(hoje);
    let h = `<div class="ibj-ag-data"><div class="ibj-ag-num"><b>${sel.getDate()}</b><small>${mesCurto}</small></div>
      <div><div class="ibj-ag-rotulo">${ehHoje ? 'Hoje' : 'Dia selecionado'}</div><div class="ibj-ag-titulo-dia">${diaSem}</div></div></div>`;
    if (evs.length) {
      h += evs.map((e, i) => {
        const t = tipoDe(e.tipo);
        return `<div class="ibj-ag-evento" style="--c:${t.cor};animation-delay:${i * 80}ms"><div class="ibj-ag-hora">${esc(e.hora)}</div>
          <div class="ibj-ag-evento-info"><strong>${esc(e.titulo)}</strong><span>${esc(t.nome)}${e.local ? ' · ' + esc(e.local) : ''}</span></div>
          <button type="button" class="ibj-ag-addcal" data-i="${i}" aria-label="Adicionar ${esc(e.titulo)} à agenda do celular"><i class="fa-regular fa-calendar-plus"></i></button></div>`;
      }).join('');
    } else {
      h += '<p class="ibj-ag-vazio">Sem eventos neste dia.<br>Escolha um dia destacado no calendário.</p>';
    }
    const p = proximo();
    if (p !== null) {
      const txt = p === 0 ? 'Tem programação hoje!' : p === 1 ? 'Próximo evento: amanhã' : `Próximo evento em ${p} dias`;
      h += `<div class="ibj-ag-contagem">${txt}</div>`;
    }
    painel.innerHTML = h;
    painel.querySelectorAll('.ibj-ag-addcal').forEach(botao => {
      const evento = evs[Number(botao.dataset.i)];
      botao.addEventListener('click', () => adicionarAgenda(evento, sel));
    });
  }

  function renderGrade() {
    { const t = mes.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }); rotuloMes.textContent = t.charAt(0).toUpperCase() + t.slice(1); }
    grade.innerHTML = '';
    for (let i = 0; i < mes.getDay(); i++) grade.insertAdjacentHTML('beforeend', '<span class="ibj-ag-dia vazio"></span>');
    const total = new Date(mes.getFullYear(), mes.getMonth() + 1, 0).getDate();
    for (let n = 1; n <= total; n++) {
      const d = new Date(mes.getFullYear(), mes.getMonth(), n);
      const evs = eventosDoDia(d);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ibj-ag-dia' + (evs.length ? ' tem' : ' sem') + (chave(d) === chave(hoje) ? ' hoje' : '') + (chave(d) === chave(sel) ? ' sel' : '');
      const dots = [...new Set(evs.map(e => tipoDe(e.tipo).cor))].map(c => `<i class="ibj-dot" style="background:${c}"></i>`).join('');
      b.innerHTML = `${n}<span class="ibj-ag-dots">${dots}</span>`;
      b.setAttribute('aria-label', `${n} de ${rotuloMes.textContent}${evs.length ? ', ' + evs.length + ' evento(s)' : ''}`);
      b.addEventListener('click', () => { sel = d; renderGrade(); renderPainel(); });
      grade.appendChild(b);
    }
  }

  document.getElementById('ag-prev').addEventListener('click', () => { mes = new Date(mes.getFullYear(), mes.getMonth() - 1, 1); renderGrade(); });
  document.getElementById('ag-next').addEventListener('click', () => { mes = new Date(mes.getFullYear(), mes.getMonth() + 1, 1); renderGrade(); });

  // Legenda: só as categorias que aparecem em algum evento (ou todas, se nada carregou ainda).
  const legenda = document.getElementById('ag-legenda');
  function renderLegenda() {
    if (!legenda) return;
    const usados = new Set();
    Object.values(SEMANAIS).flat().forEach(e => {
      usados.add(e.tipo);
      Object.values(e.excecoes || {}).forEach(x => x.tipo && usados.add(x.tipo));
    });
    ESPECIAIS.forEach(e => usados.add(TIPOS[e.tipo || 'especial'] ? (e.tipo || 'especial') : null));
    const ids = Object.keys(TIPOS).filter(id => usados.has(id));
    legenda.innerHTML = (ids.length ? ids : Object.keys(TIPOS))
      .map(id => `<span><i class="ibj-dot" style="background:${TIPOS[id].cor}"></i>${esc(TIPOS[id].nome)}</span>`).join('');
  }

  renderGrade();
  renderPainel();
  renderLegenda();

  // Busca os eventos cadastrados na área restrita e atualiza a agenda.
  const atualizar = () => { renderGrade(); renderPainel(); renderLegenda(); };
  fetch('/api/eventos?categorias=1')
    .then(r => (r.ok ? r.json() : null))
    .then(lista => {
      if (!Array.isArray(lista) || !lista.length) return;
      TIPOS = {};
      lista.forEach(c => { TIPOS[c.id] = { nome: c.nome, cor: /^#[0-9a-f]{6}$/i.test(c.cor) ? c.cor : '#888' }; });
      atualizar();
    })
    .catch(() => {});
  fetch('/api/eventos')
    .then(r => (r.ok ? r.json() : []))
    .then(lista => {
      if (Array.isArray(lista) && lista.length) {
        ESPECIAIS = lista;
        atualizar();
      }
    })
    .catch(() => {});
  fetch('/api/eventos?semanais=1')
    .then(r => (r.ok ? r.json() : null))
    .then(lista => {
      if (!Array.isArray(lista)) return; // falhou: fica com a reserva
      const porDia = {};
      lista.forEach(e => {
        (porDia[e.dia] = porDia[e.dia] || []).push({ tipo: e.tipo, hora: e.hora, titulo: e.titulo, local: e.local, excecoes: e.excecoes, inicio: e.inicio, fim: e.fim });
      });
      SEMANAIS = porDia;
      atualizar();
    })
    .catch(() => {});
})();

/* ===== MOMENTOS: vídeo em tela cheia, no formato dos stories ===== */
let somLigado = true;

function abrirVideos(urls, inicio) {
  const videos = urls.map(url => ({ url }));
  let atual = Math.max(0, inicio);
  const ov = document.createElement('div');
  ov.className = 'ibj-sv';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', 'Vídeos da igreja');
  ov.innerHTML =
    '<video playsinline autoplay></video>' +
    '<div class="ibj-sv-barras">' + videos.map(() => '<span><i></i></span>').join('') + '</div>' +
    '<button type="button" class="ibj-sv-ant" aria-label="Vídeo anterior"></button>' +
    '<button type="button" class="ibj-sv-prox" aria-label="Próximo vídeo"></button>' +
    // setas só de indicação: o toque é tratado pelas áreas invisíveis acima
    '<div class="ibj-sv-setas" aria-hidden="true"><span class="ibj-sv-seta-ant"><i class="fa-solid fa-chevron-left"></i></span><span class="ibj-sv-seta-prox"><i class="fa-solid fa-chevron-right"></i></span></div>' +
    '<button type="button" class="ibj-sv-som" aria-label="Som"></button>' +
    '<button type="button" class="ibj-sv-fechar" aria-label="Fechar">&times;</button>';
  const video = ov.querySelector('video');
  const barras = Array.from(ov.querySelectorAll('.ibj-sv-barras i'));
  const som = ov.querySelector('.ibj-sv-som');

  function atualizarSom() {
    video.muted = !somLigado;
    som.innerHTML = somLigado ? '<i class="fa-solid fa-volume-high"></i>' : '<i class="fa-solid fa-volume-xmark"></i>';
  }
  function mostrar(i) {
    if (i < 0) i = 0;
    if (i >= videos.length) return fechar();
    atual = i;
    barras.forEach((b, j) => (b.style.width = j < i ? '100%' : '0'));
    ov.querySelector('.ibj-sv-seta-ant').classList.toggle('ibj-sv-sem', i === 0);
    ov.querySelector('.ibj-sv-seta-prox').classList.toggle('ibj-sv-sem', i === videos.length - 1);
      video.src = videos[i].url;
    atualizarSom();
    // se o navegador bloquear o som automático, toca mudo
    video.play().catch(() => { somLigado = false; atualizarSom(); video.play().catch(() => {}); });
  }
  function fechar() {
    video.pause();
    video.removeAttribute('src');
    ov.remove();
    document.body.style.overflow = '';
    document.removeEventListener('keydown', teclas);
  }
  function teclas(e) {
    if (e.key === 'Escape') fechar();
    else if (e.key === 'ArrowRight') mostrar(atual + 1);
    else if (e.key === 'ArrowLeft') mostrar(atual - 1);
  }

  video.addEventListener('timeupdate', () => {
    if (video.duration) barras[atual].style.width = (video.currentTime / video.duration * 100) + '%';
  });
  video.addEventListener('ended', () => mostrar(atual + 1));
  ov.querySelector('.ibj-sv-prox').addEventListener('click', () => mostrar(atual + 1));
  ov.querySelector('.ibj-sv-ant').addEventListener('click', () => mostrar(atual - 1));
  ov.querySelector('.ibj-sv-fechar').addEventListener('click', fechar);
  som.addEventListener('click', () => { somLigado = !somLigado; atualizarSom(); });
  document.addEventListener('keydown', teclas);

  document.body.appendChild(ov);
  document.body.style.overflow = 'hidden';
  ov.querySelector('.ibj-sv-fechar').focus();
  mostrar(atual);
}

// ===== PWA: service worker + convite para instalar no celular =====
(function () {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/sw.js').catch(function () {});
    });
  }

  var caixa = document.getElementById('ibj-instalar');
  if (!caixa) return;
  var btn = document.getElementById('ibj-instalar-btn');
  var dica = document.getElementById('ibj-instalar-dica');
  var CHAVE = 'ibj-instalar-fechado-em';
  var DIAS_ESPERA = 14;

  var jaInstalado = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  var fechadoEm = Number(localStorage.getItem(CHAVE) || 0);
  var recente = Date.now() - fechadoEm < DIAS_ESPERA * 864e5;
  if (jaInstalado || recente) return;

  function mostrar() { setTimeout(function () { caixa.hidden = false; }, 4000); }
  function fechar() { caixa.hidden = true; localStorage.setItem(CHAVE, String(Date.now())); }
  document.getElementById('ibj-instalar-fechar').addEventListener('click', fechar);

  // Android / Chrome / Edge: o navegador oferece a instalação direto.
  var pedido = null;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    pedido = e;
    mostrar();
  });
  btn.addEventListener('click', function () {
    if (!pedido) return;
    pedido.prompt();
    pedido.userChoice.finally(function () { pedido = null; caixa.hidden = true; });
  });
  window.addEventListener('appinstalled', function () { caixa.hidden = true; });

  // iPhone (Safari): não há botão automático, então ensinamos o caminho.
  var ehIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (ehIOS) {
    dica.innerHTML = 'Toque em <i class="fa-solid fa-arrow-up-from-bracket"></i> Compartilhar e depois em <strong>Adicionar à Tela de Início</strong>.';
    btn.hidden = true;
    mostrar();
  }
})();


// Pop-up do site: aviso criado no painel (Galeria > Pop-up do site). Aparece uma vez
// por visita; quem fecha não o vê de novo até ele ser alterado. Se a API falhar
// ou não houver pop-up, a página fica como sempre foi.
async function initPopup() {
  let popup = null;
  try {
    const r = await fetch("/api/popup", { cache: "no-store" });
    if (r.ok) popup = (await r.json()).popup;
  } catch {}
  if (!popup) return;
  const chave = "ibj-popup-" + popup.id + "-" + popup.atualizadoEm;
  try { if (sessionStorage.getItem(chave)) return; } catch {}

  const criar = (tag, classe, texto) => {
    const el = document.createElement(tag);
    if (classe) el.className = classe;
    if (texto) el.textContent = texto;
    return el;
  };
  const fundo = criar("div", "ibj-popup");
  const caixa = criar("div", "ibj-popup-caixa");
  caixa.setAttribute("role", "dialog");
  caixa.setAttribute("aria-modal", "true");
  caixa.tabIndex = -1;
  if (popup.titulo) caixa.setAttribute("aria-label", popup.titulo);
  else caixa.setAttribute("aria-label", "Aviso da igreja");
  const fechar = criar("button", "ibj-popup-fechar", "\u00d7");
  fechar.type = "button";
  fechar.setAttribute("aria-label", "Fechar");
  caixa.append(fechar);
  if (popup.imagem) {
    const img = criar("img", "ibj-popup-imagem");
    img.alt = popup.titulo || "";
    img.decoding = "async";
    caixa.append(img);
    img.src = popup.imagem;
  }
  if (popup.titulo || popup.texto || popup.botao) {
    const corpo = criar("div", "ibj-popup-corpo");
    if (popup.titulo) corpo.append(criar("h2", "ibj-popup-titulo", popup.titulo));
    if (popup.texto) corpo.append(criar("p", "ibj-popup-texto", popup.texto));
    if (popup.botao && popup.link) {
      const a = criar("a", "ibj-popup-botao", popup.botao);
      a.href = popup.link;
      if (/^https?:/i.test(popup.link)) { a.target = "_blank"; a.rel = "noopener"; }
      corpo.append(a);
    }
    caixa.append(corpo);
  }
  fundo.append(caixa);

  const anterior = document.activeElement;
  function fechando() {
    try { sessionStorage.setItem(chave, "1"); } catch {}
    document.removeEventListener("keydown", tecla);
    document.documentElement.classList.remove("ibj-popup-aberto");
    fundo.classList.remove("ibj-popup--visivel");
    setTimeout(() => fundo.remove(), 200);
    if (anterior && anterior.focus) anterior.focus({ preventScroll: true });
  }
  function tecla(e) {
    if (e.key === "Escape") return fechando();
    if (e.key !== "Tab") return;
    const itens = [...caixa.querySelectorAll("button, a[href]")];
    const primeiro = itens[0], ultimo = itens[itens.length - 1];
    if (e.shiftKey && document.activeElement === primeiro) { e.preventDefault(); ultimo.focus(); }
    else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primeiro.focus(); }
  }
  fechar.addEventListener("click", fechando);
  fundo.addEventListener("click", (e) => { if (e.target === fundo) fechando(); });

  // espera a imagem (no máximo 3 s) para o pop-up não abrir "pulando"
  const img = caixa.querySelector("img");
  if (img && !img.complete) await new Promise((ok) => { img.onload = img.onerror = ok; setTimeout(ok, 3000); });
  setTimeout(() => {
    document.body.append(fundo);
    document.documentElement.classList.add("ibj-popup-aberto");
    document.addEventListener("keydown", tecla);
    requestAnimationFrame(() => { fundo.classList.add("ibj-popup--visivel"); fechar.focus({ preventScroll: true }); });
  }, 800);
}
