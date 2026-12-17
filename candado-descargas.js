/* ===== Candado visual de Descargas =====
   Bloquea las opciones hasta la hora de apertura y las desbloquea solo.
   Para cambiar la fecha/hora editá la línea APERTURA (formato AAAA-MM-DDTHH:MM:SS-03:00).
   OJO: es un candado visual. Los links siguen existiendo en el código; para protegerlos de verdad
   dejá las carpetas de Drive en "Restringido" hasta la apertura. */
(function () {
  var APERTURA = new Date('2026-12-26T18:00:00-03:00').getTime();
  var grid = document.querySelector('.dl-grid');
  if (!grid) return;
  var cards = [].slice.call(grid.querySelectorAll('.dl-card'));
  var locked = false, bar = null, veils = [];

  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  function lock() {
    locked = true;
    grid.classList.add('mc-locked');
    bar = document.createElement('div');
    bar.className = 'mc-lockbar';
    bar.innerHTML = '<div class="mc-lockbar-t">🔒 Descargas bloqueadas</div><div>Se desbloquean el <b>26/12/2026 a las 18:00 hs</b> (hora de Argentina)</div><div class="mc-lockbar-c">Faltan <b id="mcLockTime"></b></div>';
    grid.parentNode.insertBefore(bar, grid);

    cards.forEach(function (card) {
      [].forEach.call(card.querySelectorAll('.dl-card__btn'), function (btn) {
        btn.dataset.lockHtml = btn.innerHTML;
        if (btn.tagName === 'A') {
          btn.dataset.href = btn.getAttribute('href') || '';
          btn.dataset.target = btn.getAttribute('target') || '';
          btn.removeAttribute('href');
          btn.removeAttribute('target');
        }
        if (btn.tagName === 'BUTTON') {
          btn.dataset.wasDisabled = btn.disabled ? '1' : '0';
          btn.disabled = true;
        }
        btn.setAttribute('aria-disabled', 'true');
        btn.textContent = '🔒 Bloqueado';
      });
      var v = document.createElement('div');
      v.className = 'mc-veil';
      v.innerHTML = '<div class="mc-lock-ic">🔒</div><div class="mc-lock-tx">Bloqueado</div>';
      card.appendChild(v);
      veils.push(v);
    });
  }

  function unlock() {
    locked = false;
    grid.classList.remove('mc-locked');
    cards.forEach(function (card) {
      [].forEach.call(card.querySelectorAll('.dl-card__btn'), function (btn) {
        if (btn.dataset.lockHtml) btn.innerHTML = btn.dataset.lockHtml;
        if (btn.tagName === 'A' && btn.dataset.href) {
          btn.setAttribute('href', btn.dataset.href);
          if (btn.dataset.target) btn.setAttribute('target', btn.dataset.target);
        }
        if (btn.tagName === 'BUTTON') {
          btn.disabled = btn.dataset.wasDisabled === '1';
        }
        btn.removeAttribute('aria-disabled');
      });
    });
    veils.forEach(function (v) { v.remove(); });
    veils = [];
    if (bar) {
      bar.className = 'mc-lockbar mc-open';
      bar.innerHTML = '<div class="mc-lockbar-t">🔓 ¡Descargas desbloqueadas!</div><div>Ya podés descargar el pack. ¡Nos vemos en el apocalipsis!</div>';
      var b = bar;
      setTimeout(function () { b.remove(); }, 12000);
      bar = null;
    }
  }

  function tick() {
    var d = APERTURA - Date.now();
    if (d > 0) {
      if (!locked) lock();
      var s = Math.floor(d / 1000), dd = Math.floor(s / 86400), hh = Math.floor(s % 86400 / 3600), mm = Math.floor(s % 3600 / 60), ss = s % 60, el = document.getElementById('mcLockTime');
      if (el) el.textContent = dd + 'd ' + pad(hh) + 'h ' + pad(mm) + 'm ' + pad(ss) + 's';
    } else if (locked) {
      unlock();
    }
  }

  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[aria-disabled="true"]');
    if (a) e.preventDefault();
  }, true);

  tick();
  setInterval(tick, 1000);
})();
