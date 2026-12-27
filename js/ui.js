/*
 * Mini Golf, ui.js: drawn icons, small DOM helpers, menus and the course map picture.
 */
'use strict';

(() => {
  const MG = window.MG;
  const TAU = Math.PI * 2;

  const IC = {
    pause: '<svg class="i fill" viewBox="0 0 24 24"><rect x="6.5" y="5" width="3.6" height="14" rx="1"/><rect x="13.9" y="5" width="3.6" height="14" rx="1"/></svg>',
    sound: '<svg class="i" viewBox="0 0 24 24"><path d="M4 9.5v5h3.5l4.5 3.8V5.7L7.5 9.5H4z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/></svg>',
    mute: '<svg class="i" viewBox="0 0 24 24"><path d="M4 9.5v5h3.5l4.5 3.8V5.7L7.5 9.5H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/></svg>',
    sliders: '<svg class="i" viewBox="0 0 24 24"><path d="M4 7h9M18 7h2M4 17h3M12 17h8"/><circle cx="15.5" cy="7" r="2.3"/><circle cx="9.5" cy="17" r="2.3"/></svg>',
    people: '<svg class="i" viewBox="0 0 24 24"><circle cx="9" cy="8.5" r="3.2"/><path d="M3 19.5c.7-3.4 3-5.2 6-5.2s5.3 1.8 6 5.2"/><circle cx="17" cy="9.3" r="2.5"/><path d="M16.3 14.4c2.5.1 4.1 1.6 4.7 4.4"/></svg>',
    person: '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.6"/><path d="M5 20c.8-4 3.6-6 7-6s6.2 2 7 6"/></svg>',
    target: '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3"/></svg>',
    chevR: '<svg class="i ch" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
    left: '<svg class="i" viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
    right: '<svg class="i" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
    back: '<svg class="i" viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
    close: '<svg class="i" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    flag: '<svg class="i" viewBox="0 0 24 24"><path d="M6.5 21V3.5"/><path d="M6.5 4h11l-2.6 4 2.6 4h-11"/></svg>',
    phone: '<svg class="i" viewBox="0 0 24 24"><rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 17.8h2"/></svg>',
    laptop: '<svg class="i" viewBox="0 0 24 24"><rect x="5" y="5.5" width="14" height="9.5" rx="1"/><path d="M2.5 18.5h19"/></svg>',
    qr: '<svg class="i" viewBox="0 0 24 24"><rect x="4" y="4" width="6" height="6"/><rect x="14" y="4" width="6" height="6"/><rect x="4" y="14" width="6" height="6"/><path d="M14 14h2.5v2.5H14zM17.5 17.5H20V20h-2.5zM14 19h2M19 14v2"/></svg>',
    hand: '<svg class="i" viewBox="0 0 24 24"><path d="M8 11V5.5a1.5 1.5 0 0 1 3 0V10M11 9.5V4a1.5 1.5 0 0 1 3 0v6M14 9.5V5.5a1.5 1.5 0 0 1 3 0V13c0 4-2.5 7-6.5 7-2.6 0-4-1.2-5.3-3.4L3.4 13a1.4 1.4 0 0 1 2.3-1.6L8 14"/></svg>',
    spiral: '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12.2 12.1c.2-1.1 1.8-1.2 2.3-.2.7 1.4-.6 3.1-2.4 3-2.5-.1-3.6-2.9-2.3-4.9 1.6-2.4 5.6-2.2 6.8.6"/></svg>',
    echo: '<svg class="i" viewBox="0 0 24 24"><circle cx="14.5" cy="12" r="6"/><circle cx="8.5" cy="12" r="6" stroke-dasharray="2.2 2.4"/></svg>',
    lag: '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12.5" r="8"/><path d="M12 8.3v4.4l3 2M9.5 2.5h5"/></svg>',
    rocket: '<svg class="i" viewBox="0 0 24 24"><circle cx="15" cy="12" r="6"/><path d="M2 9h5M3.5 12h4.5M2 15h5"/></svg>',
    shy: '<svg class="i" viewBox="0 0 24 24"><ellipse cx="8.5" cy="16" rx="6" ry="2.8"/><path d="M14.5 10.5l5.5-5M16.5 5.2H20v3.5"/></svg>',
    wander: '<svg class="i" viewBox="0 0 24 24"><ellipse cx="7" cy="17" rx="4.5" ry="2"/><path d="M11 14c3-1 3-5 6-6M14.5 6.5L17.5 8l-1 3"/></svg>',
    hungry: '<svg class="i" viewBox="0 0 24 24"><ellipse cx="12" cy="16.5" rx="7" ry="3"/><path d="M4.5 6.5l3.2 3.6M19.5 6.5l-3.2 3.6M12 3v5"/></svg>',
    decoy: '<svg class="i" viewBox="0 0 24 24"><ellipse cx="6" cy="9" rx="3.6" ry="1.9"/><ellipse cx="18" cy="9" rx="3.6" ry="1.9"/><ellipse cx="12" cy="17" rx="3.6" ry="1.9"/><path d="M10.6 14.2l1.2 1 2-2.2"/></svg>',
    dice: '<svg class="i" viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="2.5"/><circle cx="9" cy="9" r="1.1" fill="currentColor"/><circle cx="15" cy="9" r="1.1" fill="currentColor"/><circle cx="9" cy="15" r="1.1" fill="currentColor"/><circle cx="15" cy="15" r="1.1" fill="currentColor"/><circle cx="12" cy="12" r="1.1" fill="currentColor"/></svg>',
    minus: '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M8 12h8"/></svg>',
    share: '<svg class="i" viewBox="0 0 24 24"><path d="M12 14.5V3.8M8 7.6l4-3.8 4 3.8"/><path d="M5.5 11v8.5h13V11"/></svg>',
    copy: '<svg class="i" viewBox="0 0 24 24"><rect x="8.5" y="8.5" width="11" height="11" rx="1.5"/><path d="M15.5 8.5V6A1.5 1.5 0 0 0 14 4.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5"/></svg>',
    check: '<svg class="i" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    again: '<svg class="i" viewBox="0 0 24 24"><path d="M19 12.5a7 7 0 1 1-2.1-5"/><path d="M19.2 4.2v4.3h-4.3"/></svg>',
    play: '<svg class="i fill" viewBox="0 0 24 24"><path d="M8 5.2v13.6L18.6 12z"/></svg>',
    splash: '<svg class="i" viewBox="0 0 24 24"><ellipse cx="12" cy="16.5" rx="8.5" ry="3"/><ellipse cx="12" cy="16.5" rx="3.8" ry="1.2"/><path d="M12 12V5M8.2 11.6L6.3 7.6M15.8 11.6l1.9-4"/></svg>',
    fall: '<svg class="i" viewBox="0 0 24 24"><path d="M3 9h7M14 9h7M10 9v11M14 9v11"/><circle cx="12" cy="5.4" r="1.6"/><path d="M12 12.5v4.6M10.2 15.4l1.8 1.9 1.8-1.9"/></svg>',
    lava: '<svg class="i" viewBox="0 0 24 24"><ellipse cx="12" cy="17" rx="8.5" ry="3"/><circle cx="10.5" cy="16.4" r="1.3"/><path d="M8.5 11.5c-1-1.4 1-2.6 0-4M12.5 11c-1-1.6 1.1-2.9 0-4.6M16.2 11.5c-1-1.4 1-2.6 0-4"/></svg>',
    contour: '<svg class="i" viewBox="0 0 24 24"><path d="M3 16c3-3 6-3 9-1s6 2 9-1"/><path d="M3 11c3-3 6-3 9-1s6 2 9-1"/><path d="M3 6c3-3 6-3 9-1s6 2 9-1" opacity=".55"/></svg>',
    arrowDown: '<svg class="i" viewBox="0 0 24 24"><path d="M7 9l5 5 5-5"/></svg>',
    road: '<svg class="i" viewBox="0 0 24 24"><path d="M5 20V9.5C5 7 6.8 5.5 9 5.5s4 1.5 4 4v5c0 2.5 1.6 4 3.5 4S20 17 20 14.5V4"/><circle cx="5" cy="20" r="1.2" fill="currentColor"/><path d="M20 4l-3 1.6V2.6z" fill="currentColor"/></svg>',
    infinity: '<svg class="i" viewBox="0 0 24 24"><path d="M6.5 15.5c-2 0-3.5-1.6-3.5-3.5s1.5-3.5 3.5-3.5c3.5 0 7.5 7 11 7 2 0 3.5-1.6 3.5-3.5s-1.5-3.5-3.5-3.5c-3.5 0-7.5 7-11 7"/></svg>',
    practice: '<svg class="i" viewBox="0 0 24 24"><ellipse cx="12" cy="15" rx="8.5" ry="4.5"/><circle cx="12" cy="15" r="1.4"/><path d="M12 15V4.5l4.5 2-4.5 2"/></svg>',
    eye: '<svg class="i" viewBox="0 0 24 24"><path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>',
    undo: '<svg class="i" viewBox="0 0 24 24"><path d="M9 14L4.5 9.5 9 5"/><path d="M5 9.5h9.5a5 5 0 0 1 0 10H11"/></svg>',
    door: '<svg class="i" viewBox="0 0 24 24"><path d="M14 4.5H6.5v15H14"/><path d="M11 12h9.5M17 8.5l3.5 3.5-3.5 3.5"/></svg>',
    crown: '<svg class="i" viewBox="0 0 24 24"><path d="M4 17.5l-1-9 5 4 4-6 4 6 5-4-1 9z"/><path d="M4.5 20.5h15"/></svg>',
    help: '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.4 2.3c-.6.3-.9.8-.9 1.5v.7"/><circle cx="12" cy="17" r=".6" fill="currentColor"/></svg>',
    seat: '<svg class="i" viewBox="0 0 24 24"><rect x="3" y="7" width="7" height="11" rx="1.5"/><rect x="14" y="7" width="7" height="11" rx="1.5"/><path d="M10.5 12.5h3M12 11l1.5 1.5L12 14"/></svg>',
    grid: '<svg class="i" viewBox="0 0 24 24"><rect x="4" y="4" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1"/></svg>',
    zin: '<svg class="i" viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.4 15.4l5.1 5.1M10.5 7.6v5.8M7.6 10.5h5.8"/></svg>',
    zout: '<svg class="i" viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.4 15.4l5.1 5.1M7.6 10.5h5.8"/></svg>',
    whole: '<svg class="i" viewBox="0 0 24 24"><path d="M3.5 8.5v-5h5M15.5 3.5h5v5M20.5 15.5v5h-5M8.5 20.5h-5v-5"/><path d="M11 16.5V7.5l4.5 1.8-4.5 1.8"/></svg>',
    toball: '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4"/></svg>',
    scores: '<svg class="i" viewBox="0 0 24 24"><path d="M3 20.5h18"/><path d="M9.2 20.5V6.5h5.6v14M3.8 20.5v-8.5h5.4M14.8 20.5v-6h5.4v6"/></svg>',
    react: '<svg class="i" viewBox="0 0 24 24"><path d="M5 4.5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7.5L7 20.3v-3.8H5a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2z"/><path d="M8 10.5h.01M12 10.5h.01M16 10.5h.01"/></svg>',
    r_nice: '<svg class="i" viewBox="0 0 24 24"><path d="M7.5 10.5v9.5H4v-9.5z"/><path d="M7.5 10.5l3.8-6.3c1.6 0 2.4 1.1 2.1 2.7l-.6 2.8h5.1c1.3 0 2.2 1.2 1.9 2.4l-1.5 6c-.2.9-1 1.6-2 1.6H7.5"/></svg>',
    r_unlucky: '<svg class="i" viewBox="0 0 24 24"><ellipse cx="8.5" cy="16.5" rx="5.5" ry="2.3"/><circle cx="17.5" cy="8" r="2.8"/><path d="M12.8 15.2c1.8-1.2 2.9-2.8 3.6-4.6" stroke-dasharray="1.6 2.2"/></svg>',
    r_wow: '<svg class="i" viewBox="0 0 24 24"><path d="M12 3v4.5M12 16.5V21M3 12h4.5M16.5 12H21M5.6 5.6l3.2 3.2M15.2 15.2l3.2 3.2M18.4 5.6l-3.2 3.2M8.8 15.2l-3.2 3.2"/></svg>',
    r_haha: '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M7.8 13.2h8.4c-.6 2.4-2.2 3.8-4.2 3.8s-3.6-1.4-4.2-3.8z"/><path d="M8 9.8l2 .9M16 9.8l-2 .9"/></svg>',
    r_hurry: '<svg class="i" viewBox="0 0 24 24"><path d="M6.5 3.5h11M6.5 20.5h11"/><path d="M8 3.5c0 4.6 8 4.3 8 8.5s-8 3.9-8 8.5M16 3.5c0 4.6-8 4.3-8 8.5s8 3.9 8 8.5"/></svg>',
    r_gg: '<svg class="i" viewBox="0 0 24 24"><path d="M8 4h8v4.5a4 4 0 0 1-8 0z"/><path d="M8 5.5H5.2A2.6 2.6 0 0 0 8 9.3M16 5.5h2.8A2.6 2.6 0 0 1 16 9.3"/><path d="M12 12.5v4M8.5 20.5h7M10 16.5h4"/></svg>',
  };
  MG.IC = IC;

  // map thumbnails: flat colours for the newer kinds of ground and walls
  const ZONE_TINT = { gap: '#0d0f16', roof: '#5a5d63', metal: '#7b8087', puddle: '#2a3444', glass: '#a9c4d2', floor: '#7a5234', rug: '#7d2a26',
    regolith: '#9c9a94', dust: '#b8b4aa', wetsand: '#b9a27a', surf: '#cbb994', cloud: '#eef2f8', savanna: '#c4a45c', temple: '#a39c86' };
  const WALL_TINT = { hedge: '#2f5a24', ac: '#b9bdc0', brick: '#8e4a36', bookcase: '#4a2c1c', module: '#e6e8ea', crate: '#9a7448', karst: '#b8b4a6', temple: '#8c8670', serpent: '#7d8a66' };
  const GAP_TINT = { sky: '#a8d0f0', pit: '#1c1f14' };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  MG.esc = esc;

  // tiny DOM builder: html`...` with ${} escaped unless wrapped in raw()
  class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
  MG.raw = s => new Raw(s);
  MG.html = (strings, ...vals) => {
    let out = strings[0];
    for (let i = 0; i < vals.length; i++) {
      const v = vals[i];
      out += (v instanceof Raw ? v.s : Array.isArray(v) ? v.map(x => (x instanceof Raw ? x.s : esc(x))).join('') : esc(v)) + strings[i + 1];
    }
    return new Raw(out);
  };
  MG.el = (html) => { const t = document.createElement('template'); t.innerHTML = String(html).trim(); return t.content.firstElementChild; };

  const ui = () => document.getElementById('ui');
  MG.ui = {
    root: ui,
    // A toast outlives a redraw (the hole UI redraws on every phase change), so the message is not lost.
    clear() { const t = ui().querySelector(':scope > .toast'); ui().innerHTML = ''; if (t) ui().appendChild(t); },
    add(html) { const e = MG.el(html); ui().appendChild(e); return e; },
    toast(text, ms = 2200) {
      const old = ui().querySelector('.toast'); if (old) old.remove();
      const t = MG.el(MG.html`<div class="toast" role="status">${text}</div>`);
      ui().appendChild(t);
      setTimeout(() => t.remove(), ms);
    },
    // A sheet with rows: [{ icon, title, sub, on, danger }]
    menu(title, rows, onClose) {
      const wrap = MG.el(MG.html`<div class="menuwrap" style="position:absolute;inset:0;z-index:30"><div class="dim-bg"></div><div class="menu" role="dialog" aria-label="${title}"><div class="mh"><b>${title}</b><button class="ib x" aria-label="Close">${MG.raw(IC.close)}</button></div></div></div>`);
      const m = wrap.querySelector('.menu');
      const close = () => { wrap.remove(); onClose && onClose(); };
      for (const r of rows) {
        const b = MG.el(MG.html`<button class="rowbtn${r.primary ? ' primary' : ''}">${MG.raw(IC[r.icon] || '')}<span class="t"><b>${r.title}</b>${r.sub ? MG.html`<small>${r.sub}</small>` : ''}</span>${MG.raw(r.chev === false ? '' : IC.chevR)}</button>`);
        b.onclick = () => { if (r.keep) r.on(b); else { wrap.remove(); r.on && r.on(); } };
        m.appendChild(b);
      }
      wrap.querySelector('.dim-bg').onclick = close;
      wrap.querySelector('.x').onclick = close;
      ui().appendChild(wrap);
      MG.audio && MG.audio.ui('open');
      return wrap;
    },
    confirm(title, text, yes, no = 'Cancel') {
      return new Promise(res => {
        const wrap = MG.el(MG.html`<div style="position:absolute;inset:0;z-index:40"><div class="dim-bg"></div><div class="center"><div class="card" role="alertdialog"><h3>${title}</h3><p>${text}</p><div class="acts"><button class="btn no">${no}</button><button class="btn primary yes">${yes}</button></div></div></div></div>`);
        wrap.querySelector('.no').onclick = () => { wrap.remove(); res(false); };
        wrap.querySelector('.yes').onclick = () => { wrap.remove(); res(true); };
        ui().appendChild(wrap);
      });
    },
  };

  MG.fmtM = cm => (cm / 100).toFixed(cm < 1000 ? 1 : 0) + ' m';
  MG.relPar = d => (d === 0 ? 'E' : d > 0 ? '+' + d : String(d));
  MG.scoreName = (strokes, par) => {
    if (strokes === 1) return 'Hole in one';
    const d = strokes - par;
    return d <= -3 ? 'Albatross' : d === -2 ? 'Eagle' : d === -1 ? 'Birdie' : d === 0 ? 'Par' : d === 1 ? 'Bogey' : d === 2 ? 'Double bogey' : d === 3 ? 'Triple bogey' : '+' + d;
  };

  /* ---------- course map: the nine holes of a pack, drawn small ---------- */
  MG.drawMap = function (canvas, pack, opts = {}) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = canvas.clientWidth || 360, H = canvas.clientHeight || 300;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const T = MG.THEMES[pack.theme] || MG.THEMES.parkland;
    // ground
    const land = `rgb(${T.land.join(',')})`;
    ctx.fillStyle = land; ctx.fillRect(0, 0, W, H);
    const R = MG.art.rng(pack.id.length * 97 + 13);
    for (let i = 0, n = opts.lite ? 24 : 140; i < n; i++) {
      const x = R() * W, y = R() * H, r = 18 + R() * 60;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const k = R() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.07)';
      g.addColorStop(0, k); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    const holes = opts.holes || pack.holes.map((_, i) => MG.holeShape(pack.id, i));
    const n = holes.length, lite = !!opts.lite, top = opts.top || 0, pad = lite ? 7 : 12, gap = lite ? 6 : 16, room = lite ? 10 : 20;
    const fit = (L, cw, ch) => Math.min((cw - gap) / (L.bbox.maxx - L.bbox.minx + room), (ch - gap) / (L.bbox.maxy - L.bbox.miny + room));
    let cols = W > H * 1.6 ? Math.min(n, 5) : W > H ? 4 : 3;
    if (lite) {
      // small cards: pick the column count that draws the holes biggest
      let bestS = 0;
      for (let c = 3; c <= Math.min(n, 5); c++) {
        const r = Math.ceil(n / c), cw = (W - pad * 2) / c, ch = (H - top - pad * 2) / r;
        const avg = holes.reduce((a, L) => a + fit(L, cw, ch), 0) / n;
        if (avg > bestS) { bestS = avg; cols = c; }
      }
    }
    const rows = Math.ceil(n / cols), cw = (W - pad * 2) / cols, ch = (H - top - pad * 2) / rows;
    holes.forEach((L, i) => {
      const c = i % cols, r = Math.floor(i / cols);
      const cx = pad + cw * (c + 0.5), cy = top + pad + ch * (r + 0.5);
      const b = L.bbox, s = fit(L, cw, ch);
      ctx.save();
      ctx.translate(cx, cy); ctx.scale(s, s); ctx.translate(-(b.minx + b.maxx) / 2, -(b.miny + b.maxy) / 2);
      const path = new Path2D(); L.boundary.forEach(([x, y], k) => k ? path.lineTo(x, y) : path.moveTo(x, y)); path.closePath();
      ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 6; ctx.shadowOffsetX = 2; ctx.shadowOffsetY = 3;
      if (L.kind === 'mini') {
        ctx.fillStyle = `rgb(${T.carpet.join(',')})`; ctx.fill(path);
        ctx.shadowColor = 'transparent';
        ctx.lineWidth = T.railW * 1.4; ctx.strokeStyle = `rgb(${T.railC.join(',')})`; ctx.stroke(path);
      } else {
        ctx.fillStyle = `rgb(${T.rough.join(',')})`; ctx.fill(path);
        ctx.shadowColor = 'transparent';
        for (const g of L.art.collars) { ctx.fillStyle = `rgb(${T.collar.join(',')})`; fillPoly(ctx, g); }
        for (const g of L.art.greens) { ctx.fillStyle = `rgb(${T.green.join(',')})`; fillPoly(ctx, g); }
      }
      ctx.shadowColor = 'transparent';
      for (const z of L.art.zones) {
        if (!z.poly && !z.band) continue;
        if (z.type === 'water' || z.type === 'flow') ctx.fillStyle = `rgb(${T.water.sh.join(',')})`;
        else if (z.type === 'lava') ctx.fillStyle = '#e2581e';
        else if (z.type === 'tide' && z.look === 'lava') { ctx.fillStyle = '#c8501e'; const bb = z.band; fillPoly(ctx, MG.geo.bandPts({ x0: bb.x0, x1: bb.x1, y: bb.y, w: bb.wmax * 0.6, amp: bb.amp, k: bb.k, seed: bb.seed })); continue; }
        else if (z.type === 'sand' || z.type === 'ash') ctx.fillStyle = `rgb(${T.sand.join(',')})`;
        else if (z.type === 'snow') ctx.fillStyle = '#eef2f7';
        else if (z.type === 'ice') ctx.fillStyle = '#bcdbe6';
        else if (z.type === 'gravel') ctx.fillStyle = '#cdc7b6';
        else if (z.type === 'obsidian') ctx.fillStyle = '#26242c';
        else if (z.type === 'land' && z.look === 'stone') ctx.fillStyle = '#9a988e';
        else if (z.type === 'land') { const k = z.kind || 'green'; ctx.fillStyle = k === 'rock' ? '#9a988e' : `rgb(${(Array.isArray(T[k]) ? T[k] : T.carpet).join(',')})`; }
        else if (z.type === 'gap' && GAP_TINT[T.gap]) ctx.fillStyle = GAP_TINT[T.gap];
        else if (z.type === 'bridge' || z.type === 'plank') ctx.fillStyle = '#8a6440';
        else if (z.type === 'tide') { ctx.fillStyle = `rgb(${T.water.sh.join(',')})`; const bb = z.band; fillPoly(ctx, MG.geo.bandPts({ x0: bb.x0, x1: bb.x1, y: bb.y, w: bb.wmax * 0.6, amp: bb.amp, k: bb.k, seed: bb.seed })); continue; }
        else if (z.type === 'belt') ctx.fillStyle = '#2d2b27';
        else if (ZONE_TINT[z.type]) ctx.fillStyle = ZONE_TINT[z.type];
        else continue;
        ctx.save(); ctx.clip(path); fillPoly(ctx, z.poly); ctx.restore();
      }
      for (const w of L.art.walls) { ctx.fillStyle = WALL_TINT[w.look] || '#8f8a80'; fillPoly(ctx, w.pts); }
      ctx.restore();
      // number flag at the cup
      const sx = cx + (L.cup[0] - (b.minx + b.maxx) / 2) * s, sy = cy + (L.cup[1] - (b.miny + b.maxy) / 2) * s;
      const tx = cx + (L.tee[0] - (b.minx + b.maxx) / 2) * s, ty = cy + (L.tee[1] - (b.miny + b.maxy) / 2) * s;
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(tx, ty, lite ? 1.2 : 1.6, 0, TAU); ctx.fill();
      if (lite) {
        // a card is too small for numbered flags: a small pin at each cup
        ctx.strokeStyle = '#e9ebe4'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx, sy - 9); ctx.stroke();
        ctx.fillStyle = '#f4f5ef'; ctx.beginPath(); ctx.moveTo(sx + 0.5, sy - 9); ctx.lineTo(sx + 6, sy - 7.5); ctx.lineTo(sx + 0.5, sy - 6); ctx.closePath(); ctx.fill();
        return;
      }
      ctx.strokeStyle = '#e9ebe4'; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx, sy - 16); ctx.stroke();
      ctx.fillStyle = opts.done && opts.done[i] != null ? '#ff5b2e' : '#f4f5ef';
      ctx.beginPath(); ctx.moveTo(sx + 0.6, sy - 16); ctx.lineTo(sx + 12, sy - 14); ctx.lineTo(sx + 12, sy - 8); ctx.lineTo(sx + 0.6, sy - 7); ctx.closePath(); ctx.fill();
      ctx.fillStyle = opts.done && opts.done[i] != null ? '#fff' : '#0e1511'; ctx.font = '700 8px BSC, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), sx + 6.3, sy - 11.2);
    });
    function fillPoly(ctx, P) { ctx.beginPath(); P.forEach(([x, y], k) => k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); ctx.fill(); }
  };

  // Small hole outline used in lists (lobby summary, shot of the round)
  MG.drawThumb = function (canvas, L, w, h, extra) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = w * dpr; canvas.height = h * dpr; canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    const ctx = canvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const T = MG.THEMES[MG.packById(L.pack)?.theme || 'parkland'] || MG.THEMES.parkland;
    ctx.fillStyle = `rgb(${T.land.join(',')})`; ctx.fillRect(0, 0, w, h);
    const b = L.bbox, s = Math.min((w - 8) / (b.maxx - b.minx), (h - 8) / (b.maxy - b.miny));
    ctx.save(); ctx.translate(w / 2, h / 2); ctx.scale(s, s); ctx.translate(-(b.minx + b.maxx) / 2, -(b.miny + b.maxy) / 2);
    ctx.beginPath(); L.boundary.forEach(([x, y], k) => k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath();
    ctx.fillStyle = `rgb(${(L.kind === 'mini' ? T.carpet : T.green).join(',')})`; ctx.fill();
    ctx.lineWidth = 6; ctx.strokeStyle = `rgb(${T.railC.join(',')})`; ctx.stroke();
    if (extra) extra(ctx, s);
    ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(L.cup[0], L.cup[1], 6 / Math.max(s, 0.3) * 0.5, 0, TAU); ctx.fill();
    ctx.restore();
  };
})();
