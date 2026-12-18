/* =========================================================
   CICATRIZ ROJA — app.js
   Links y conexiones: config.js (se carga antes que este archivo)
   ========================================================= */

const CR = window.CR_CONFIG || {};
const INVITE_URL = CR.INVITE_URL || 'https://discord.gg/phx9CWcKx';
const APPS_SCRIPT_URL = CR.APPS_SCRIPT_URL || '';

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* En celular o con ahorro de datos la intro dura ~7 s; en escritorio, 15 s */
const compactMode = window.matchMedia('(max-width: 760px)').matches ||
  Boolean(navigator.connection && navigator.connection.saveData === true);
const INTRO_SPEED = compactMode ? 0.45 : 1;
const INTRO_DURATION = Math.round(15000 * INTRO_SPEED);

/* ---------- Invitación: link ---------- */
(function setupInvite() {
  document.querySelectorAll('[data-invite-link]').forEach(function (a) {
    a.href = INVITE_URL;
    a.target = '_blank';
    a.rel = 'noopener';
  });
})();

/* ---------- Fondo animado: el SVG se incrusta en la página ---------- */
(function setupAnimatedBackground() {
  const road = document.querySelector('.bg-road');
  if (!road || typeof fetch !== 'function') return;
  fetch('assets/bg-city.svg?v=5')
    .then(function (res) {
      if (!res.ok) throw new Error('fondo');
      return res.text();
    })
    .then(function (svg) {
      if (road.querySelector('svg')) return;
      road.insertAdjacentHTML('beforeend', svg);
      road.classList.add('is-live');
    })
    .catch(function () { /* queda la imagen de fondo como respaldo */ });
})();

/* ---------- Toast + copiar invitación ---------- */
const toast = document.getElementById('toast');
let toastTimer = 0;

function showToast(message) {
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { toast.classList.remove('is-visible'); }, 2800);
}

async function writeClipboard(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (e) { /* probamos el método viejo */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:-1000px;left:-1000px;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch (e) {
    return false;
  }
}

document.querySelectorAll('[data-copy-invite]').forEach(function (btn) {
  btn.addEventListener('click', async function () {
    const ok = await writeClipboard(INVITE_URL);
    if (!ok) {
      showToast('No se pudo copiar. El link es: ' + INVITE_URL);
      return;
    }
    showToast('Invitación copiada. Pegala en Discord.');
    const label = btn.querySelector('.btn__label');
    const original = label ? label.textContent : btn.textContent;
    if (label) label.textContent = '¡Copiada!'; else btn.textContent = '¡Copiada!';
    btn.classList.add('is-copied');
    setTimeout(function () {
      if (label) label.textContent = original; else btn.textContent = original;
      btn.classList.remove('is-copied');
    }, 1900);
  });
});

/* ---------- Pedido con tiempo máximo (no se cuelga si Google tarda) ---------- */
async function fetchConTiempo(url, opciones, ms) {
  const opts = Object.assign({}, opciones || {});
  if (typeof AbortController === 'undefined') return fetch(url, opts);
  const ctrl = new AbortController();
  const timer = setTimeout(function () { ctrl.abort(); }, ms || 10000);
  opts.signal = ctrl.signal;
  try {
    return await fetch(url, opts);
  } finally {
    clearTimeout(timer);
  }
}

/* ---------- Sonido opcional de la intro (apagado por defecto) ---------- */
const sonido = { ctx: null, activo: false };
try { sonido.activo = localStorage.getItem('cr_sound') === '1'; } catch (e) { /* sin storage */ }

function obtenerCtxAudio() {
  if (sonido.ctx) return sonido.ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try { sonido.ctx = new AC(); } catch (e) { sonido.ctx = null; }
  return sonido.ctx;
}

function blip(freq, dur, vol, tipo, delay) {
  if (!sonido.activo) return;
  const ctx = sonido.ctx;
  if (!ctx || ctx.state !== 'running') return;
  try {
    const t = ctx.currentTime + (delay || 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = tipo || 'sine';
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(vol || 0.05, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  } catch (e) { /* sin audio */ }
}

const introSoundBtn = document.getElementById('introSound');

function pintarBotonSonido() {
  if (!introSoundBtn) return;
  introSoundBtn.setAttribute('aria-pressed', sonido.activo ? 'true' : 'false');
  introSoundBtn.classList.toggle('is-on', sonido.activo);
  introSoundBtn.textContent = sonido.activo ? 'Sonido: sí' : 'Sonido: no';
}

if (introSoundBtn) {
  pintarBotonSonido();
  introSoundBtn.addEventListener('click', function () {
    sonido.activo = !sonido.activo;
    try { localStorage.setItem('cr_sound', sonido.activo ? '1' : '0'); } catch (e) { /* sin storage */ }
    if (sonido.activo) {
      const ctx = obtenerCtxAudio();
      if (ctx && ctx.state === 'suspended') ctx.resume().catch(function () { /* sin audio */ });
      blip(520, 0.09, 0.05, 'triangle');
    }
    pintarBotonSonido();
  });
}

/* ---------- Intro de 15 segundos ---------- */
const intro = document.getElementById('intro');
const introBar = document.getElementById('introBar');
const introTime = document.getElementById('introTime');
const introTotalEl = document.querySelector('.intro__total');
const bootText = document.getElementById('bootText');
const skipBtn = document.getElementById('skipIntro');
const introLoadLabel = document.getElementById('introLoadLabel');
const introLoadStatus = document.getElementById('introLoadStatus');
const introLoadPct = document.getElementById('introLoadPct');
const introLoadBar = document.getElementById('introLoadBar');

const INTRO_CLASSES = [
  'is-hidden', 'is-out', 'is-boot', 'is-cut', 'is-title-a', 'is-title-b',
  'is-tag', 'is-crack', 'is-loading', 'is-load-done'
];
const BOOT_MESSAGE = 'Estableciendo conexión segura...';
const INTRO_TOTAL_SECONDS = Math.round(INTRO_DURATION / 1000);

let introActive = false;
let introTimers = [];
let introRaf = 0;
let introStart = 0;
let hideTimer = 0;
let revealsEnabled = false;

function introLater(fn, ms) {
  const id = setTimeout(fn, ms);
  introTimers.push(id);
  return id;
}

/* Programa un momento de la intro respetando la duración (15 s o la versión corta) */
function cue(ms, fn) {
  return introLater(fn, Math.round(ms * INTRO_SPEED));
}

function typeBoot() {
  if (!bootText) return;
  bootText.textContent = '';
  let i = 0;
  function tick() {
    bootText.textContent = BOOT_MESSAGE.slice(0, i);
    i += 1;
    if (i <= BOOT_MESSAGE.length) introTimers.push(setTimeout(tick, 32));
  }
  tick();
}

function updateIntroClock(now) {
  if (!introActive) return;
  const elapsed = Math.min(now - introStart, INTRO_DURATION);
  const p = elapsed / INTRO_DURATION;
  introBar.style.width = (p * 100).toFixed(2) + '%';
  introTime.textContent = '00:' + String(Math.min(INTRO_TOTAL_SECONDS, Math.floor(elapsed / 1000))).padStart(2, '0');
  if (elapsed < INTRO_DURATION) introRaf = requestAnimationFrame(updateIntroClock);
}

/* ---------- Carga estilo Minecraft ---------- */
const LOAD_START_MS = 5500;
const LOAD_DURATION_MS = 7500;
const LOAD_KNOTS = [
  [0, 0], [0.04, 7], [0.11, 8], [0.15, 21], [0.23, 23], [0.27, 37],
  [0.35, 38], [0.39, 46], [0.47, 52], [0.56, 53], [0.60, 64],
  [0.67, 66], [0.71, 79], [0.80, 80], [0.84, 85], [0.90, 86],
  [0.94, 97], [0.98, 99], [1, 100]
];
const LOAD_STATUSES = [
  { from: 0, text: 'Generando terreno' },
  { from: 34, text: 'Levantando ruinas' },
  { from: 63, text: 'Iluminando cuevas' },
  { from: 86, text: 'Invocando supervivientes' }
];
let introLoadRaf = 0;
let introLoadStart = 0;
let introLoadIndex = 0;
let introLoadStarted = false;

function loadPercentAt(t) {
  if (t <= 0) return 0;
  if (t >= 1) return 100;
  for (let i = 1; i < LOAD_KNOTS.length; i += 1) {
    const a = LOAD_KNOTS[i - 1];
    const b = LOAD_KNOTS[i];
    if (t <= b[0]) {
      const k = (t - a[0]) / ((b[0] - a[0]) || 1);
      return a[1] + (b[1] - a[1]) * k;
    }
  }
  return 100;
}

function resetLoading() {
  cancelAnimationFrame(introLoadRaf);
  introLoadStarted = false;
  introLoadIndex = 0;
  if (introLoadLabel) introLoadLabel.textContent = 'Cargando Cicatriz Roja';
  if (introLoadStatus) introLoadStatus.textContent = LOAD_STATUSES[0].text;
  if (introLoadPct) introLoadPct.textContent = '0%';
  if (introLoadBar) introLoadBar.style.width = '0%';
}

function updateLoading(now) {
  if (!introLoadStarted) return;
  const dur = LOAD_DURATION_MS * INTRO_SPEED;
  const t = Math.min((now - introLoadStart) / dur, 1);
  const value = loadPercentAt(t);
  const shown = Math.min(100, Math.floor(value));
  if (introLoadPct) introLoadPct.textContent = shown + '%';
  if (introLoadBar) introLoadBar.style.width = value.toFixed(1) + '%';
  let idx = 0;
  for (let i = 0; i < LOAD_STATUSES.length; i += 1) {
    if (shown >= LOAD_STATUSES[i].from) idx = i;
  }
  if (idx !== introLoadIndex) {
    introLoadIndex = idx;
    if (introLoadStatus) introLoadStatus.textContent = LOAD_STATUSES[idx].text;
    blip(520 + idx * 70, 0.05, 0.025, 'triangle');
  }
  if (t < 1) introLoadRaf = requestAnimationFrame(updateLoading);
}

function startLoading() {
  if (!intro) return;
  resetLoading();
  intro.classList.add('is-loading');
  introLoadStarted = true;
  introLoadStart = performance.now();
  introLoadRaf = requestAnimationFrame(updateLoading);
  blip(262, 0.14, 0.035, 'square');
}

function finishLoading() {
  introLoadStarted = false;
  cancelAnimationFrame(introLoadRaf);
  if (introLoadPct) introLoadPct.textContent = '100%';
  if (introLoadBar) introLoadBar.style.width = '100%';
  if (introLoadLabel) introLoadLabel.textContent = 'Mundo cargado';
  if (introLoadStatus) introLoadStatus.textContent = 'Listo para entrar';
  intro.classList.add('is-load-done');
  blip(523.25, 0.2, 0.045, 'triangle');
  blip(659.25, 0.2, 0.045, 'triangle', 0.09);
  blip(783.99, 0.34, 0.05, 'triangle', 0.18);
}

function startIntro() {
  introTimers.forEach(clearTimeout);
  introTimers = [];
  clearTimeout(hideTimer);
  cancelAnimationFrame(introRaf);

  intro.classList.remove.apply(intro.classList, INTRO_CLASSES);
  resetLoading();
  if (bootText) bootText.textContent = '';
  introBar.style.width = '0%';
  introTime.textContent = '00:00';
  if (introTotalEl) introTotalEl.textContent = '/ 00:' + String(INTRO_TOTAL_SECONDS).padStart(2, '0');
  document.body.classList.add('is-locked');
  window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  void intro.offsetWidth;

  if (sonido.activo) {
    const ctx = obtenerCtxAudio();
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(function () { /* sin audio */ });
  }

  introActive = true;
  introStart = performance.now();
  introRaf = requestAnimationFrame(updateIntroClock);

  /* Secuencia cronológica de la intro */
  cue(40,    function () { intro.classList.add('is-boot'); });
  cue(320,   typeBoot);
  cue(1950,  function () { intro.classList.add('is-cut'); blip(90, 0.22, 0.07, 'triangle'); });
  cue(2280,  function () { intro.classList.add('is-title-a'); blip(196, 0.2, 0.045, 'sine'); });
  cue(2720,  function () { intro.classList.add('is-title-b'); blip(261.63, 0.24, 0.05, 'sine'); });
  cue(3850,  function () { intro.classList.add('is-tag'); blip(329.63, 0.16, 0.035, 'sine'); });
  cue(4550,  function () { intro.classList.add('is-crack'); blip(82, 0.26, 0.07, 'square'); blip(174, 0.14, 0.04, 'triangle'); });
  cue(LOAD_START_MS, startLoading);
  cue(LOAD_START_MS + LOAD_DURATION_MS, finishLoading);
  cue(14050, function () { intro.classList.add('is-out'); blip(98, 0.5, 0.05, 'sine'); });
  cue(15000, finishIntro);
}

function finishIntro() {
  introTimers.forEach(clearTimeout);
  introTimers = [];
  clearTimeout(hideTimer);
  cancelAnimationFrame(introRaf);
  introLoadStarted = false;
  cancelAnimationFrame(introLoadRaf);
  introActive = false;
  intro.classList.add('is-out');
  try { sessionStorage.setItem('cr_intro_seen', '1'); } catch (e) { /* sin storage */ }
  hideTimer = setTimeout(function () {
    intro.classList.add('is-hidden');
    document.body.classList.remove('is-locked');
    enableReveals();
  }, 950);
}

function skipIntro() {
  if (!introActive) return;
  finishIntro();
}

/* ---------- Revelado al hacer scroll ---------- */
function enableReveals() {
  if (revealsEnabled) return;
  revealsEnabled = true;
  const items = Array.prototype.slice.call(document.querySelectorAll('.reveal'));
  if (reduceMotion || !('IntersectionObserver' in window)) {
    items.forEach(function (el) { el.classList.add('is-visible'); });
    return;
  }
  const observer = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.05, rootMargin: '0px 0px -3% 0px' });
  items.forEach(function (el) { observer.observe(el); });
}

/* ---------- Navegación (teclado, foco y clic afuera) ---------- */
const nav = document.getElementById('nav');
const navLinks = document.getElementById('navLinks');
const navBurger = document.getElementById('navBurger');

function onScrollNav() {
  if (nav) nav.classList.toggle('is-scrolled', window.scrollY > 30);
}
window.addEventListener('scroll', onScrollNav, { passive: true });
onScrollNav();

function setNav(open, returnFocus) {
  if (!nav || !navLinks || !navBurger) return;
  navLinks.classList.toggle('is-open', open);
  navBurger.classList.toggle('is-open', open);
  navBurger.setAttribute('aria-expanded', open ? 'true' : 'false');
  navBurger.setAttribute('aria-label', open ? 'Cerrar menú' : 'Abrir menú');
  if (open) {
    const first = navLinks.querySelector('a');
    if (first) first.focus();
  } else if (returnFocus) {
    navBurger.focus();
  }
}

if (nav && navLinks && navBurger) {
  navBurger.addEventListener('click', function () {
    setNav(!navLinks.classList.contains('is-open'), false);
  });
  navLinks.querySelectorAll('a').forEach(function (a) {
    a.addEventListener('click', function () { setNav(false, false); });
  });
  document.addEventListener('pointerdown', function (e) {
    if (!navLinks.classList.contains('is-open')) return;
    if (nav.contains(e.target)) return;
    setNav(false, false);
  });
}

/* ---------- Corazones de Minecraft en la tarjeta grande ---------- */
document.querySelectorAll('.signal').forEach(function (el) {
  el.classList.add('hearts');
  el.innerHTML = '';
  const heartSvg = '<svg viewBox="0 0 9 9" aria-hidden="true"><rect x="2" y="1" width="2" height="1"/><rect x="5" y="1" width="2" height="1"/><rect x="1" y="2" width="7" height="3"/><rect x="2" y="5" width="5" height="1"/><rect x="3" y="6" width="3" height="1"/><rect x="4" y="7" width="1" height="1"/><rect class="heart__shine" x="2" y="2" width="1" height="1"/><rect class="heart__shine" x="3" y="3" width="1" height="1"/></svg>';
  for (let row = 0; row < 2; row += 1) {
    const r = document.createElement('div');
    r.className = 'hearts__row';
    for (let i = 0; i < 10; i += 1) {
      const h = document.createElement('span');
      h.className = 'heart';
      const idx = row * 10 + i;
      h.style.setProperty('--i', idx);
      if (row === 0 || i < 7) {
        h.classList.add('is-red');
      } else if (i === 7) {
        h.classList.add('is-half');
      } else {
        h.classList.add('is-empty');
      }
      h.innerHTML = heartSvg;
      r.appendChild(h);
    }
    el.appendChild(r);
  }
});

/* ---------- Resplandor rojo que sigue al puntero ---------- */
const canHover = window.matchMedia('(hover: hover)').matches;
const glow = document.getElementById('cursorGlow');
if (glow && canHover && !reduceMotion) {
  let gx = window.innerWidth * 0.5;
  let gy = window.innerHeight * 0.3;
  let tgx = gx;
  let tgy = gy;
  window.addEventListener('pointermove', function (e) {
    tgx = e.clientX;
    tgy = e.clientY;
    glow.classList.add('is-active');
  }, { passive: true });
  (function glowLoop() {
    gx += (tgx - gx) * 0.085;
    gy += (tgy - gy) * 0.085;
    glow.style.transform = 'translate3d(' + gx.toFixed(1) + 'px,' + gy.toFixed(1) + 'px,0)';
    requestAnimationFrame(glowLoop);
  })();
}

/* ---------- Líneas animadas de fondo (canvas) ---------- */
(function backgroundLines() {
  const canvas = document.getElementById('bgLines');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  let W = 0;
  let H = 0;
  let DPR = 1;
  let lines = [];
  let last = performance.now();
  let rafId = 0;
  const ANGLE = -Math.PI * 0.36; // ≈ -65°

  function makeLine(angleJitter) {
    const red = Math.random() < 0.15;
    const maxDim = Math.max(W, H, 600);
    const len = 140 + Math.random() * maxDim * 0.85;
    const angle = ANGLE + (Math.random() - 0.5) * angleJitter;
    return {
      x: Math.random() * (W + len * 0.5),
      y: Math.random() * (H + len * 0.95),
      len: len,
      dx: Math.cos(angle),
      dy: Math.sin(angle),
      speed: (red ? 0.3 : 0.13) + Math.random() * (red ? 0.5 : 0.34),
      width: red ? 1.1 + Math.random() * 2 : 0.6 + Math.random() * 0.9,
      alpha: red ? 0.2 + Math.random() * 0.4 : 0.05 + Math.random() * 0.15,
      red: red
    };
  }

  function makeLines() {
    lines = [];
    if (!W || !H) return;
    const maxCount = compactMode ? 26 : 56;
    const areaDiv = compactMode ? 52000 : 30000;
    const count = Math.round(Math.min(maxCount, Math.max(compactMode ? 14 : 24, (W * H) / areaDiv)));
    for (let i = 0; i < count; i += 1) lines.push(makeLine(0.3));
  }

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, compactMode ? 1.25 : 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    makeLines();
    if (reduceMotion) drawFrame(0, true);
  }

  function respawn(l) {
    const fresh = makeLine(0.3);
    l.len = fresh.len;
    l.dx = fresh.dx;
    l.dy = fresh.dy;
    l.speed = fresh.speed;
    l.width = fresh.width;
    l.alpha = fresh.alpha;
    l.red = fresh.red;
    l.x = fresh.x;
    l.y = fresh.y + l.len * 0.15;
  }

  function drawFrame(scale, staticDraw) {
    ctx.clearRect(0, 0, W, H);
    ctx.lineCap = 'round';
    for (let i = 0; i < lines.length; i += 1) {
      const l = lines[i];
      if (!staticDraw) {
        l.x += l.dx * l.speed * scale;
        l.y += l.dy * l.speed * scale;
        const tailX = l.x - l.dx * l.len;
        const tailY = l.y - l.dy * l.len;
        if (tailX > W + 20 || tailY < -20) respawn(l);
      }
      ctx.beginPath();
      ctx.moveTo(l.x, l.y);
      ctx.lineTo(l.x - l.dx * l.len, l.y - l.dy * l.len);
      ctx.lineWidth = l.width;
      if (l.red) {
        ctx.strokeStyle = 'rgba(255,31,51,' + l.alpha.toFixed(3) + ')';
        ctx.shadowColor = 'rgba(255,31,51,.85)';
        ctx.shadowBlur = 14;
      } else {
        ctx.strokeStyle = 'rgba(244,242,238,' + l.alpha.toFixed(3) + ')';
        ctx.shadowBlur = 0;
      }
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
  }

  function loop(now) {
    const scale = Math.min(2.2, (now - last) / 16.667 || 1);
    last = now;
    drawFrame(scale, false);
    rafId = requestAnimationFrame(loop);
  }

  function startCanvas() {
    if (reduceMotion || rafId) return;
    last = performance.now();
    rafId = requestAnimationFrame(loop);
  }

  function stopCanvas() {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
  }

  window.addEventListener('resize', resize, { passive: true });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) stopCanvas(); else startCanvas();
  });
  resize();
  startCanvas();
})();

/* ---------- Botones de la intro y arranque ---------- */
function forzarIntro15s() {
  if (!intro) return;
  try { sessionStorage.removeItem('cr_intro_seen'); } catch (e) { /* sin storage */ }
  startIntro();
}

document.querySelectorAll('[data-ver-intro]').forEach(function (el) {
  el.addEventListener('click', function (e) {
    const href = (el.getAttribute('href') || '').trim();
    if (!href) return;
    if (intro && (href === '#intro' || href.indexOf('#intro') === 0 || href.indexOf('index.html') === 0)) {
      e.preventDefault();
      forzarIntro15s();
    }
  });
});

(function prepararParametroIntro() {
  if (!intro) return;
  const params = new URLSearchParams(window.location.search);
  if (params.get('intro') === '1' || window.location.hash === '#intro') {
    try { sessionStorage.removeItem('cr_intro_seen'); } catch (e) { /* sin storage */ }
  }
})();

if (skipBtn) skipBtn.addEventListener('click', skipIntro);

document.addEventListener('keydown', function (e) {
  if (e.key !== 'Escape') return;
  if (navLinks && navLinks.classList.contains('is-open')) {
    setNav(false, true);
    return;
  }
  skipIntro();
});

/* Activa las animaciones de entrada recién cuando app.js está listo */
document.documentElement.classList.add('js-anim');

if (intro) {
  let introSeen = false;
  try { introSeen = sessionStorage.getItem('cr_intro_seen') === '1'; } catch (e) { introSeen = false; }

  if (introSeen) {
    intro.classList.add('is-hidden');
    document.body.classList.remove('is-locked');
    enableReveals();
  } else {
    startIntro();
  }
} else {
  /* Páginas internas (Reglas, Estadísticas): sin intro, revelado directo */
  document.body.classList.remove('is-locked');
  enableReveals();
}

/* =========================================================
   INSCRIPCIÓN (index.html)
   Guarda la ficha en el navegador y la manda a la planilla.
   ========================================================= */
(function setupInscripcion() {
  const form = document.getElementById('formInscripcion');
  if (!form) return;

  const ROLES_PERMITIDOS = ['Superviviente', 'Agricultor', 'Explorador', 'Farmer', 'Ama de casa'];

  const statusEl = document.getElementById('insFormStatus');
  const doneBox = document.getElementById('signupDone');
  const doneNick = document.getElementById('signupDoneNick');
  const doneMeta = document.getElementById('signupDoneMeta');
  const doneStatus = document.getElementById('signupDoneStatus');
  const retryBtn = document.getElementById('signupRetry');
  const nickInput = document.getElementById('insNick');
  const rolInput = document.getElementById('insRol');
  const discordInput = document.getElementById('insDiscord');
  const honey = document.getElementById('insWebsite');

  let enviando = false;

  function normalizarRol(valor) {
    const limpio = String(valor || '').trim();
    return ROLES_PERMITIDOS.indexOf(limpio) !== -1 ? limpio : 'Superviviente';
  }

  function leerPerfil() {
    try {
      const raw = localStorage.getItem('cr_perfil');
      if (raw) {
        const p = JSON.parse(raw);
        if (p && p.nick) return p;
      }
    } catch (e) { /* sin storage */ }
    let nick = '';
    try { nick = localStorage.getItem('survive_nick_registrado') || ''; } catch (e) { /* sin storage */ }
    return nick ? { nick: nick, rol: 'Superviviente', discord: '', clan: '' } : null;
  }

  function mostrarEstado(el, texto, tipo) {
    if (!el) return;
    el.textContent = texto || '';
    el.className = 'signup-status' + (tipo ? ' is-' + tipo : '');
  }

  function setError(input, msg) {
    if (!input) return;
    const field = input.closest('.field');
    const err = field ? field.querySelector('.field__error') : null;
    if (msg) {
      input.setAttribute('aria-invalid', 'true');
      if (field) field.classList.add('is-invalid');
      if (err) { err.textContent = msg; err.hidden = false; }
    } else {
      input.removeAttribute('aria-invalid');
      if (field) field.classList.remove('is-invalid');
      if (err) { err.textContent = ''; err.hidden = true; }
    }
  }

  function mostrarFicha(perfil, mensaje, tipo) {
    if (!perfil || !doneBox) return;
    form.hidden = true;
    doneBox.hidden = false;
    if (doneNick) doneNick.textContent = perfil.nick;
    const partes = [normalizarRol(perfil.rol)];
    if (perfil.discord) partes.push('Discord: ' + perfil.discord);
    if (perfil.clan) partes.push('Clan: ' + perfil.clan);
    if (doneMeta) doneMeta.textContent = partes.join(' · ');
    if (retryBtn) retryBtn.hidden = true;
    mostrarEstado(doneStatus, mensaje || '', tipo);
  }

  async function enviarFicha(perfil) {
    if (!APPS_SCRIPT_URL) {
      mostrarEstado(doneStatus, '⚠️ Guardamos tu ficha en este dispositivo, pero falta configurar la planilla para enviarla al ranking.', 'warn');
      if (retryBtn) retryBtn.hidden = false;
      return;
    }
    if (enviando) return;

    const ahora = Date.now();
    let ultimo = 0;
    try { ultimo = Number(localStorage.getItem('cr_inscripcion_ts') || 0); } catch (e) { ultimo = 0; }
    if (ahora - ultimo < 15000) {
      mostrarEstado(doneStatus, 'Esperá unos segundos antes de reenviar la ficha.', 'warn');
      if (retryBtn) retryBtn.hidden = false;
      return;
    }

    enviando = true;
    if (retryBtn) retryBtn.hidden = true;
    mostrarEstado(doneStatus, 'Enviando tu ficha al ranking…', '');

    let ok = false;
    let motivo = '';
    const endpoint = String(CR.FORM_ENDPOINT || '').trim();

    /* Respaldo opcional en Formspree */
    const respaldoFormspree = (endpoint && !endpoint.includes('TU_ID_AQUI'))
      ? fetchConTiempo(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify({
            tipo: 'inscripcion_sobreviviente',
            nick: perfil.nick,
            rol: perfil.rol,
            discord: perfil.discord || '',
            clan: perfil.clan || ''
          })
        }, 10000).then(function (res) { return res.ok; }).catch(function () { return false; })
      : Promise.resolve(false);

    try {
      const res = await fetchConTiempo(APPS_SCRIPT_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          tipo: 'inscripcion_sobreviviente',
          nick: perfil.nick,
          rol: perfil.rol,
          discord: perfil.discord || '',
          clan: perfil.clan || ''
        })
      }, 12000);
      const data = await res.json().catch(function () { return null; });
      ok = Boolean(res.ok && data && data.ok !== false);
      if (!ok && data && data.motivo) motivo = String(data.motivo);
    } catch (e) {
      ok = false;
    }
    await respaldoFormspree;

    enviando = false;
    if (ok) {
      try { localStorage.setItem('cr_inscripcion_ts', String(ahora)); } catch (e) { /* sin storage */ }
      perfil.sincronizado = true;
      try { localStorage.setItem('cr_perfil', JSON.stringify(perfil)); } catch (e) { /* sin storage */ }
      mostrarEstado(doneStatus, '✅ Ficha registrada y sincronizada con el ranking.', 'ok');
    } else if (motivo === 'ip_duplicada') {
      mostrarEstado(doneStatus, '⚠️ Ya hay un sobreviviente registrado desde esta conexión. Si es un error, pedile al staff que libere tu IP en Discord.', 'warn');
      if (retryBtn) retryBtn.hidden = true;
    } else {
      mostrarEstado(doneStatus, '⚠️ Guardamos tu ficha en este dispositivo, pero el ranking no la recibió. Probá de nuevo en un rato.', 'warn');
      if (retryBtn) retryBtn.hidden = false;
    }
  }

  function confirmarInscripcion(datos) {
    const modal = document.getElementById('signupConfirm');
    if (!modal) return Promise.resolve(true);
    const list = document.getElementById('signupConfirmList');
    if (list) {
      list.innerHTML = '';
      const filas = [
        ['Nick', datos.nick],
        ['Rol', datos.rol],
        ['Discord', datos.discord || '—']
      ];
      filas.forEach(function (fila) {
        const li = document.createElement('li');
        li.innerHTML = '<b>' + fila[0] + ':</b> ' + escapeHtml(fila[1]);
        list.appendChild(li);
      });
    }
    modal.hidden = false;
    document.body.classList.add('is-locked');
    return new Promise(function (resolve) {
      const okBtn = document.getElementById('signupConfirmOk');
      const cancelBtn = document.getElementById('signupConfirmCancel');
      function cleanup() {
        modal.hidden = true;
        document.body.classList.remove('is-locked');
        if (okBtn) okBtn.removeEventListener('click', onOk);
        if (cancelBtn) cancelBtn.removeEventListener('click', onCancel);
        modal.removeEventListener('click', onBackdrop);
        document.removeEventListener('keydown', onKey);
      }
      function onOk() { cleanup(); resolve(true); }
      function onCancel() { cleanup(); resolve(false); }
      function onBackdrop(e) { if (e.target === modal) { cleanup(); resolve(false); } }
      function onKey(e) { if (e.key === 'Escape') { cleanup(); resolve(false); } }
      if (okBtn) okBtn.addEventListener('click', onOk);
      if (cancelBtn) cancelBtn.addEventListener('click', onCancel);
      modal.addEventListener('click', onBackdrop);
      document.addEventListener('keydown', onKey);
      if (okBtn) okBtn.focus();
    });
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    if (honey && honey.value.trim() !== '') return; // trampa para bots

    let valido = true;
    const nick = (nickInput.value || '').trim();
    const rolRaw = (rolInput.value || '').trim();
    const rol = normalizarRol(rolRaw);
    const discord = (discordInput.value || '').trim().replace(/^@+/, '');

    if (!/^[A-Za-z0-9_]{3,16}$/.test(nick)) {
      setError(nickInput, 'Usá entre 3 y 16 caracteres: letras, números o guion bajo.');
      valido = false;
    } else setError(nickInput, '');

    if (ROLES_PERMITIDOS.indexOf(rolRaw) === -1) {
      setError(rolInput, 'Elegí un rol válido de la lista.');
      valido = false;
    } else setError(rolInput, '');

    if (discord && (discord.length > 40 || /\s/.test(discord))) {
      setError(discordInput, 'Escribí tu usuario de Discord sin espacios (máximo 40).');
      valido = false;
    } else setError(discordInput, '');

    if (!valido) {
      mostrarEstado(statusEl, 'Revisá los campos marcados.', 'err');
      const firstInvalid = form.querySelector('[aria-invalid="true"]');
      if (firstInvalid) firstInvalid.focus();
      return;
    }

    const confirmado = await confirmarInscripcion({ nick: nick, rol: rol, discord: discord });
    if (!confirmado) {
      mostrarEstado(statusEl, 'Registro cancelado. Revisá tus datos y volvé a intentar.', '');
      return;
    }

    const perfil = { nick: nick, rol: rol, discord: discord, clan: '', ts: Date.now() };
    try {
      localStorage.setItem('survive_nick_registrado', nick);
      localStorage.setItem('cr_perfil', JSON.stringify(perfil));
    } catch (e) { /* sin storage */ }

    mostrarEstado(statusEl, '', '');
    mostrarFicha(perfil, '', '');
    await enviarFicha(perfil);
  });

  [nickInput, rolInput, discordInput].forEach(function (input) {
    if (!input) return;
    input.addEventListener('input', function () { setError(input, ''); });
    input.addEventListener('change', function () { setError(input, ''); });
  });

  if (retryBtn) {
    retryBtn.addEventListener('click', function () {
      const perfil = leerPerfil();
      if (perfil) enviarFicha(perfil);
    });
  }

  const guardado = leerPerfil();
  if (guardado && guardado.nick) {
    const rolGuardado = normalizarRol(guardado.rol);
    if (nickInput) nickInput.value = guardado.nick;
    if (rolInput) rolInput.value = rolGuardado;
    if (discordInput) discordInput.value = guardado.discord || '';
    mostrarFicha(Object.assign({}, guardado, { rol: rolGuardado }), '', '');
    if (guardado.sincronizado) {
      mostrarEstado(doneStatus, '✅ Ficha registrada y sincronizada con el ranking.', 'ok');
    } else {
      mostrarEstado(doneStatus, 'Tu ficha está guardada en este dispositivo. Tocá «Reenviar» para sincronizarla con el ranking.', 'warn');
      if (retryBtn) retryBtn.hidden = !APPS_SCRIPT_URL;
    }
  }
})();

/* =========================================================
   CUENTA REGRESIVA AL PRÓXIMO EVENTO (opcional, config.js)
   ========================================================= */
(function setupEvento() {
  const box = document.getElementById('eventStrip');
  if (!box) return;
  const ev = CR.NEXT_EVENT;
  if (!ev || !ev.name || !ev.date) return;
  const target = new Date(ev.date).getTime();
  if (isNaN(target)) return;

  const nameEl = document.getElementById('eventName');
  const countEl = document.getElementById('eventCount');
  const cd = {
    d: box.querySelector('[data-cd="d"]'),
    h: box.querySelector('[data-cd="h"]'),
    m: box.querySelector('[data-cd="m"]'),
    s: box.querySelector('[data-cd="s"]')
  };
  if (!countEl || !cd.d) return;
  box.hidden = false;
  if (nameEl) nameEl.textContent = ev.name;

  let timer = 0;
  function pad(n) { return String(n).padStart(2, '0'); }
  function tick() {
    const diff = target - Date.now();
    if (diff <= 0) {
      countEl.innerHTML = '<p class="event-strip__now">El evento ya arrancó. Pasá por el Discord.</p>';
      if (timer) clearInterval(timer);
      return;
    }
    const seg = Math.floor(diff / 1000);
    cd.d.textContent = pad(Math.floor(seg / 86400));
    cd.h.textContent = pad(Math.floor((seg % 86400) / 3600));
    cd.m.textContent = pad(Math.floor((seg % 3600) / 60));
    cd.s.textContent = pad(seg % 60);
  }
  tick();
  timer = setInterval(tick, 1000);
})();
