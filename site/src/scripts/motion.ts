// Mouvement du site : écran d'ouverture, textes qui montent, photos en lamelles,
// défilement horizontal épinglé, mots qui s'allument, bandeaux qui suivent le défilement,
// aperçu photo au survol des prestations, boutons aimantés, compteurs.
// Sans bibliothèque : un seul rAF qui écrit --p (0 → 1) sur les éléments [data-scrub].

const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
const root = document.documentElement;

// ---------- Écran d'ouverture (une fois par visite) ----------
function initLoader() {
  const el = document.getElementById('loader');
  if (!el) { root.classList.add('is-ready'); return; }
  let seen = false;
  try { seen = sessionStorage.getItem('wf-loader') === '1'; sessionStorage.setItem('wf-loader', '1'); } catch {}
  if (seen || reduce) { el.remove(); root.classList.add('is-ready'); return; }
  const count = el.querySelector<HTMLElement>('[data-count]');
  const t0 = performance.now(); const dur = 1300;
  const tick = (t: number) => {
    const k = Math.min(1, (t - t0) / dur);
    if (count) count.textContent = String(Math.round(k * 100)).padStart(3, '0');
    if (k < 1) requestAnimationFrame(tick);
    else {
      el.classList.add('is-out');
      root.classList.add('is-ready');
      setTimeout(() => el.remove(), 1100);
    }
  };
  requestAnimationFrame(tick);
}

// ---------- Découpe des titres en mots (montée ligne par ligne) ----------
function splitWords(el: HTMLElement) {
  const walk = (node: Node) => {
    Array.from(node.childNodes).forEach((n) => {
      if (n.nodeType === 3) {
        const parts = (n.textContent || '').split(/(\s+)/);
        const frag = document.createDocumentFragment();
        parts.forEach((p) => {
          if (!p) return;
          if (/^\s+$/.test(p)) { frag.appendChild(document.createTextNode(p)); return; }
          const w = document.createElement('span'); w.className = 'w';
          const i = document.createElement('span'); i.className = 'wi'; i.textContent = p;
          w.appendChild(i); frag.appendChild(w);
        });
        n.parentNode!.replaceChild(frag, n);
      } else if (n.nodeType === 1 && !(n as HTMLElement).matches('br')) walk(n);
    });
  };
  walk(el);
  el.querySelectorAll<HTMLElement>('.wi').forEach((w, k) => w.style.setProperty('--i', String(k)));
}

// ---------- Apparitions ----------
function initReveals() {
  document.querySelectorAll<HTMLElement>('[data-split]').forEach(splitWords);
  // Photos en lamelles : on duplique l'image en bandes horizontales décalées
  document.querySelectorAll<HTMLElement>('[data-slices]').forEach((fig) => {
    const img = fig.querySelector('img'); if (!img || reduce) return;
    const n = Number(fig.dataset.slices) || 5;
    const wrap = document.createElement('div'); wrap.className = 'slices'; wrap.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < n; i++) {
      const s = document.createElement('div'); s.className = 'slice';
      s.style.setProperty('--i', String(i)); s.style.setProperty('--n', String(n));
      const c = img.cloneNode() as HTMLImageElement; c.alt = ''; c.loading = 'eager';
      c.removeAttribute('fetchpriority');
      s.appendChild(c); wrap.appendChild(s);
    }
    fig.appendChild(wrap);
  });
  const els = document.querySelectorAll<HTMLElement>('[data-split], [data-rv], [data-slices], [data-count-to], [data-words]');
  if (reduce || !('IntersectionObserver' in window)) { els.forEach((e) => e.classList.add('in')); return; }
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      const t = en.target as HTMLElement;
      // le titre d'accueil attend la fin de l'écran d'ouverture
      const go = () => { t.classList.add('in'); if (t.dataset.countTo) countUp(t); };
      if (t.closest('[data-after-loader]') && !root.classList.contains('is-ready')) {
        const iv = setInterval(() => { if (root.classList.contains('is-ready')) { clearInterval(iv); setTimeout(go, 250); } }, 50);
      } else go();
      io.unobserve(t);
    });
  }, { rootMargin: '0px 0px -10% 0px', threshold: 0.12 });
  els.forEach((e) => io.observe(e));
}

function countUp(el: HTMLElement) {
  const to = Number(el.dataset.countTo); const pad = Number(el.dataset.pad || 0);
  const fmt = (v: number) => String(Math.round(v)).padStart(pad, '0').replace(/\B(?=(\d{3})+(?!\d))/g, "'");
  const t0 = performance.now(); const d = 1400;
  const step = (t: number) => {
    const k = Math.min(1, (t - t0) / d); const e = 1 - Math.pow(1 - k, 4);
    el.textContent = fmt(to * e);
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// ---------- Mots qui s'allument au défilement ----------
function initWords() {
  document.querySelectorAll<HTMLElement>('[data-words]').forEach((el) => {
    splitWords(el);
    const words = el.querySelectorAll('.wi');
    el.style.setProperty('--n', String(words.length));
  });
}

// ---------- Boucle de défilement ----------
type Scrub = { el: HTMLElement; mode: string; last?: string };
function initScrub() {
  const items: Scrub[] = Array.from(document.querySelectorAll<HTMLElement>('[data-scrub]')).map((el) => ({ el, mode: el.dataset.scrub || 'through' }));
  const tracks = Array.from(document.querySelectorAll<HTMLElement>('[data-htrack]'));
  const marquees = Array.from(document.querySelectorAll<HTMLElement>('.mq__track'));
  const header = document.querySelector<HTMLElement>('.site-header');
  const heroEnd = document.querySelector<HTMLElement>('[data-hero]');
  let lastY = window.scrollY; let vel = 0; let dir = 1;

  // hauteur des sections à défilement horizontal = longueur de la piste
  const sizeTracks = () => tracks.forEach((t) => {
    const sec = t.closest<HTMLElement>('[data-hsec]'); if (!sec) return;
    if (window.innerWidth < 901 || reduce) { sec.style.height = ''; return; }
    const extra = Math.max(0, t.scrollWidth - window.innerWidth);
    sec.style.height = `${window.innerHeight + extra}px`;
    sec.dataset.extra = String(extra);
  });
  sizeTracks();
  window.addEventListener('resize', sizeTracks);
  window.addEventListener('load', sizeTracks);

  const anims = marquees.map((m) => m.getAnimations?.()[0]).filter(Boolean) as Animation[];

  const frame = () => {
    const y = window.scrollY; const vh = window.innerHeight;
    const dy = y - lastY; lastY = y;
    if (Math.abs(dy) > 0.5) dir = dy > 0 ? 1 : -1;
    vel += (Math.min(40, Math.abs(dy)) - vel) * 0.12;

    if (!reduce) {
      for (const s of items) {
        const r = s.el.getBoundingClientRect();
        if (r.bottom < -vh || r.top > vh * 2) continue;                          // hors écran : rien à recalculer
        let p: number;
        if (s.mode === 'pin') p = -r.top / Math.max(1, r.height - vh);          // section épinglée
        else if (s.mode === 'top') p = -r.top / Math.max(1, r.height);           // part du haut de page
        else p = (vh - r.top) / (vh + r.height);                                  // traverse l'écran
        const v = Math.max(0, Math.min(1, p)).toFixed(3);
        if (s.last !== v) { s.last = v; s.el.style.setProperty('--p', v); }
      }
      for (const t of tracks) {
        const sec = t.closest<HTMLElement>('[data-hsec]'); if (!sec || !sec.dataset.extra) { t.style.transform = ''; continue; }
        const r = sec.getBoundingClientRect(); const extra = Number(sec.dataset.extra);
        const p = Math.max(0, Math.min(1, -r.top / Math.max(1, r.height - vh)));
        t.style.transform = `translate3d(${-extra * p}px,0,0)`;
        sec.style.setProperty('--p', p.toFixed(4));
      }
      // au doigt (iPhone), le rebond inverse le sens sans arrêt : bandeaux à vitesse fixe
      if (finePointer) anims.forEach((a) => { a.playbackRate = dir * (1 + vel / 6); });
    }
    if (header) {
      const past = heroEnd ? heroEnd.getBoundingClientRect().bottom < 80 : y > 40;
      header.classList.toggle('is-solid', past || !heroEnd);
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

// ---------- Prestations : photo qui suit le pointeur ----------
function initHoverPreview() {
  if (!finePointer || reduce) return;
  document.querySelectorAll<HTMLElement>('[data-preview-list]').forEach((list) => {
    const box = list.querySelector<HTMLElement>('.pv'); if (!box) return;
    const imgs = box.querySelectorAll<HTMLElement>('[data-pv]');
    let x = 0, y = 0, cx = 0, cy = 0, on = false;
    list.querySelectorAll<HTMLElement>('[data-pv-key]').forEach((row) => {
      row.addEventListener('mouseenter', () => {
        on = true; box.classList.add('on');
        imgs.forEach((i) => i.classList.toggle('on', i.dataset.pv === row.dataset.pvKey));
      });
    });
    list.addEventListener('mouseleave', () => { on = false; box.classList.remove('on'); });
    list.addEventListener('mousemove', (e) => { const r = list.getBoundingClientRect(); x = e.clientX - r.left; y = e.clientY - r.top; });
    const loop = () => {
      cx += (x - cx) * 0.14; cy += (y - cy) * 0.14;
      const rot = Math.max(-8, Math.min(8, (x - cx) * 0.06));
      if (on) box.style.transform = `translate3d(${cx}px,${cy}px,0) translate(-50%,-50%) rotate(${rot}deg)`;
      requestAnimationFrame(loop);
    };
    loop();
  });
}

// ---------- Boutons aimantés ----------
function initMagnet() {
  if (!finePointer || reduce) return;
  document.querySelectorAll<HTMLElement>('[data-magnet]').forEach((b) => {
    b.addEventListener('mousemove', (e) => {
      const r = b.getBoundingClientRect();
      const mx = (e.clientX - r.left - r.width / 2) * 0.25, my = (e.clientY - r.top - r.height / 2) * 0.35;
      b.style.transform = `translate(${mx}px, ${my}px)`;
    });
    b.addEventListener('mouseleave', () => { b.style.transform = ''; });
  });
}

// ---------- Texte rempli d'une photo ----------
function initFill() {
  document.querySelectorAll<HTMLElement>('[data-fill]').forEach((el) => {
    const img = el.parentElement?.querySelector('img'); if (!img) return;
    const apply = () => { const u = img.currentSrc || img.src; if (u) { el.style.backgroundImage = `url("${u}")`; el.classList.add('has-img'); } };
    img.loading = 'eager';
    if (img.complete && img.naturalWidth) apply(); else img.addEventListener('load', apply, { once: true });
  });
}

// ---------- Curseur ----------
function initCursor() {
  if (!finePointer || reduce) return;
  const c = document.createElement('div'); c.className = 'cursor'; c.setAttribute('aria-hidden', 'true');
  c.innerHTML = '<span class="cursor__l"></span>';
  document.body.appendChild(c);
  const label = c.querySelector<HTMLElement>('.cursor__l')!;
  let x = -100, y = -100, cx = -100, cy = -100;
  window.addEventListener('mousemove', (e) => { x = e.clientX; y = e.clientY; c.classList.add('on'); }, { passive: true });
  document.addEventListener('mouseleave', () => c.classList.remove('on'));
  document.addEventListener('mouseover', (e) => {
    const t = e.target as HTMLElement;
    const lab = t.closest<HTMLElement>('[data-cursor]');
    const link = t.closest('a, button, summary, label');
    c.classList.toggle('is-label', !!lab);
    c.classList.toggle('is-link', !lab && !!link);
    label.textContent = lab ? lab.dataset.cursor || '' : '';
  });
  root.classList.add('has-cursor');
  const loop = () => {
    cx += (x - cx) * 0.2; cy += (y - cy) * 0.2;
    c.style.transform = `translate3d(${cx}px, ${cy}px, 0)`;
    requestAnimationFrame(loop);
  };
  loop();
}

// ---------- Diaporama du haut de page ----------
function initSlides() {
  document.querySelectorAll<HTMLElement>('[data-slides]').forEach((box) => {
    const sl = Array.from(box.querySelectorAll<HTMLElement>('.sl'));
    const segs = Array.from(box.querySelectorAll<HTMLElement>('.hp-hero__segs i'));
    const n = box.querySelector<HTMLElement>('[data-sl-n]'); const cap = box.querySelector<HTMLElement>('[data-sl-cap]');
    if (sl.length < 2) return;
    let i = 0;
    const show = (k: number) => {
      sl.forEach((x) => x.classList.remove('was')); sl[i].classList.remove('on'); sl[i].classList.add('was'); i = k % sl.length; sl[i].classList.add('on');
      // relance le zoom lent
      sl[i].querySelectorAll('img').forEach((im) => { im.style.animation = 'none'; void im.offsetWidth; im.style.animation = ''; });
      segs.forEach((s, j) => { s.classList.toggle('done', j < i); s.classList.remove('cur'); });
      if (segs[i]) { void segs[i].offsetWidth; segs[i].classList.add('cur'); }
      if (n) n.textContent = String(i + 1).padStart(2, '0');
      if (cap) cap.textContent = sl[i].dataset.cap || '';
    };
    segs[0]?.classList.add('cur');
    if (reduce) return;
    // les images suivantes se chargent après le premier affichage
    sl.slice(1).forEach((s) => s.querySelectorAll('img').forEach((im) => { im.loading = 'eager'; }));
    setInterval(() => { if (!document.hidden) show(i + 1); }, 5500);
  });
}

// ---------- Prestations : la ligne au centre de l'écran pilote la scène ----------
function initServiceStage() {
  document.querySelectorAll<HTMLElement>('[data-sv]').forEach((root) => {
    const rows = Array.from(root.querySelectorAll<HTMLElement>('[data-sv-row]'));
    const imgs = Array.from(root.querySelectorAll<HTMLElement>('[data-sv-img]'));
    const num = root.querySelector<HTMLElement>('[data-sv-num]'); const cur = root.querySelector<HTMLElement>('[data-sv-cur]');
    const bar = root.querySelector<HTMLElement>('[data-sv-bar]');
    let active = -1;
    const set = (k: number) => {
      if (k === active) return; active = k;
      rows.forEach((r, j) => r.classList.toggle('on', j === k));
      imgs.forEach((m, j) => m.classList.toggle('on', j === k));
      const t = String(k + 1).padStart(2, '0');
      if (num) num.textContent = t; if (cur) cur.textContent = t;
      bar?.style.setProperty('--k', String((k + 1) / rows.length));
    };
    const tick = () => {
      const mid = window.innerHeight * 0.5; let best = 0, bd = Infinity;
      rows.forEach((r, j) => { const b = r.getBoundingClientRect(); const d = Math.abs(b.top + b.height / 2 - mid); if (d < bd) { bd = d; best = j; } });
      set(best);
    };
    window.addEventListener('scroll', tick, { passive: true }); window.addEventListener('resize', tick); tick();
    rows.forEach((r, j) => r.addEventListener('mouseenter', () => set(j)));
  });
}

export function initMotion() {
  initSlides();
  initServiceStage();
  initFill();
  initCursor();
  initLoader();
  initWords();
  initReveals();
  initScrub();
  initHoverPreview();
  initMagnet();
}
