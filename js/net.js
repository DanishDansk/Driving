/* Mini Golf, net.js: rooms for playing with friends, through a free Supabase project.
 *
 * The server keeps the room, the course clock and every putt (where from, aim, power and
 * the moment it was struck). Each device replays its friends' putts with the same physics,
 * so friends show up as see-through ghost balls rolling exactly where they rolled.
 * Only names, colours, putts and scores are shared.
 */
'use strict';
(() => {
  const MG = window.MG;
  const { html, raw, IC, esc } = MG;
  const CFG = window.MG_CONFIG || {};
  const COLORS = () => MG.COLORS;
  const LS = () => MG.LS;

  /* ---------------------------------------------------------------- the server */
  function isSecretKey(k) {
    k = String(k || '');
    if (/^sb_secret_/.test(k)) return true;
    if (/^eyJ/.test(k)) {
      try { return JSON.parse(atob(k.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'service_role'; } catch (e) { return false; }
    }
    return false;
  }

  const SAY = {
    'not allowed': 'The room did not accept that. It may have closed.',
    'slow down': 'Too many tries in a short time. Wait a few minutes, then try again.',
    'bad settings': 'Those settings did not fit. Try again.',
    'name needed': 'Type a name first.',
  };
  function friendly(e) {
    const m = String((e && (e.message || e.error_description || e.msg)) || e || '');
    for (const k in SAY) if (m.includes(k)) return Object.assign(new Error(SAY[k]), { code: k });
    if (/anonymous/i.test(m)) return Object.assign(new Error('Guest sign-in is switched off on the game server. The setup guide shows how to switch it on.'), { code: 'anon' });
    if (/fetch|network|Failed to|Load failed|NetworkError|timeout/i.test(m)) return Object.assign(new Error('Cannot reach the game server. Check the connection and try again.'), { code: 'net' });
    if (/JWT|jwt|401|invalid claim/i.test(m)) return Object.assign(new Error('Your session ran out. Try again.'), { code: 'auth' });
    return Object.assign(new Error('The game server had a problem. Try again in a moment.'), { code: 'server', detail: m });
  }

  const net = MG.net = {
    configured() {
      const url = String(CFG.url || '');
      const ok = /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(url);   // the second is Supabase on your own computer
      return !!(window.supabase && window.supabase.createClient && ok &&
        CFG.key && !/YOUR/.test(CFG.key) && !isSecretKey(CFG.key));
    },
    // config.js holds a secret key by mistake: refuse to use it, and say so
    secretKey() { return isSecretKey(CFG.key); },
    _c: null, _s: null,
    client() {
      if (!this._c) {
        this._c = window.supabase.createClient(String(CFG.url).replace(/\/$/, ''), CFG.key, {
          auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'mg2-auth' },
        });
      }
      return this._c;
    },
    session() {
      if (!this._s) {
        this._s = (async () => {
          const c = this.client();
          const { data } = await c.auth.getSession();
          if (data && data.session) return data.session;
          const r = await c.auth.signInAnonymously();
          if (r.error) throw r.error;
          return r.data.session;
        })().catch(e => { this._s = null; throw friendly(e); });
      }
      return this._s;
    },
    async rpc(fn, args, again) {
      await this.session();
      let r;
      try { r = await this.client().rpc(fn, args); } catch (e) { throw friendly(e); }
      if (r.error) {
        const f = friendly(r.error);
        if (f.code === 'auth' && !again) {   // stale session: start a fresh one once
          try { await this.client().auth.signOut({ scope: 'local' }); } catch (e) { /* ignore */ }
          this._s = null;
          return this.rpc(fn, args, true);
        }
        throw f;
      }
      return r.data;
    },
  };

  /* ---------------------------------------------------------------- helpers */
  const ROOM_KEY = 'room';
  const names = list => list.length <= 1 ? (list[0] || '') : list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1];
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const holeName = (c, i) => {
    const ref = c.holes[i];
    if (!ref) return 'Hole ' + (i + 1);
    if (ref.gen != null) { try { return MG.gen.hole(ref).name; } catch (e) { return 'Hole ' + (i + 1); } }
    const P = MG.packById(ref.pack);
    return (P && P.holes[ref.index] && P.holes[ref.index].name) || 'Hole ' + (i + 1);
  };
  const colourOf = i => COLORS()[i] || COLORS()[1];

  // Quick reactions: drawn icons, no typed chat. The server allows one every 3 seconds.
  const REACTS = [
    { k: 'nice', label: 'Nice putt', icon: 'r_nice' },
    { k: 'unlucky', label: 'Unlucky', icon: 'r_unlucky' },
    { k: 'wow', label: 'Wow', icon: 'r_wow' },
    { k: 'haha', label: 'Ha ha', icon: 'r_haha' },
    { k: 'hurry', label: 'Hurry up', icon: 'r_hurry' },
    { k: 'gg', label: 'Good game', icon: 'r_gg' },
  ];
  const REACT_GAP = 3400, BUBBLE_MS = 2000, STALL_S = 60;   // a little over the server's 3 s, for network jitter

  function busyCard(app, text) {
    const el = app.ui.add(html`<div class="busy" style="position:absolute;inset:0;z-index:50"><div class="dim-bg"></div><div class="center"><div class="card"><div class="kicker">One moment</div><h3>${text}</h3><div class="loadbar"><i></i></div></div></div></div>`);
    return { remove: () => el.remove() };
  }

  function swatches(sel, taken) {
    let out = '';
    for (let i = 1; i < 8; i++) {
      const t = taken && taken.has(i);
      out += `<button data-c="${i}" class="${i === sel ? 'on' : ''}${t ? ' taken' : ''}" style="background:${colourOf(i)}" aria-label="${MG.COLOR_NAMES[i]}${t ? ', taken' : ''}" ${t ? 'disabled' : ''}></button>`;
    }
    return out;
  }

  // The round as the server stores it: holes, pars and the rules, nothing else.
  async function buildCfg(app, c0) {
    const c = Object.assign({}, c0, { room: true });
    c.holes = app._dealHoles(c);
    const pars = [];
    for (const ref of c.holes) {
      pars.push(app.holeFor(ref).par);
      if (ref.gen != null) await sleep(0);   // let the screen breathe while new holes are made
    }
    const P = MG.packById(c.pack);
    const title = c.kind === 'pack' ? (P ? P.name : 'Round') : c.kind === 'endless' ? 'Endless' : 'Random ' + c.holes.length;
    const g = c.goofy || {};
    const mode = c.mode === 'goofy' && g.holes !== 'off' ? 'goofy' : 'normal';
    return {
      kind: c.kind, pack: c.pack, packs: c.packs, holes: c.holes, pars, seed: c.seed, title, mode,
      stimp: c.stimp, limit: c.limit, water: c.water, gimme: c.gimme, aimGuide: c.aimGuide, timing: c.timing,
      shotClock: c.shotClock, pace: c.pace, diff: c.diff, length: c.length, slopes: c.slopes, kinds: c.kinds, mechanics: c.mechanics,
      goofy: { holes: mode === 'goofy' ? g.holes : 'off', who: g.who, allowed: g.allowed, bonus: g.bonus },
    };
  }

  function cfgLine(c) {
    const ft = (MG.SPEEDS.find(s => s.cm === c.stimp) || { ft: 8 }).ft;
    const bits = [c.mode === 'goofy' ? 'Goofy' : 'Normal', ft + ' ft greens', c.limit ? 'pick up at par +' + c.limit : 'no stroke limit', c.pace === 'free' ? 'free pace' : 'play together'];
    if (c.shotClock) bits.push(c.shotClock + ' s shot clock');
    return bits.join(', ');
  }

  /* ---------------------------------------------------------------- a room */
  class Room {
    static saved() {
      const s = LS().get(ROOM_KEY, null);
      return s && s.code && Date.now() - s.at < 20 * 3600e3 ? s : null;
    }

    // Ask for a name before anything that needs one.
    static nameFirst(app, title, then) {
      app.screen = 'name';
      app.ui.clear();
      const root = app.ui.add(html`<div class="screen"><div class="tbar"><button class="ib back" aria-label="Back">${raw(IC.back)}</button><h2>${title}</h2></div>
        <div class="scroll"><div class="wrap">
          <div class="kicker grp">Your name</div>
          <input class="field nm wide" maxlength="16" autocomplete="nickname" placeholder="What friends will see" value="${app.settings.name || ''}">
          <div class="kicker grp">Your colour</div>
          <p class="note" style="margin-top:4px">Your own ball is always white on your screen. Friends see it in this colour.</p>
          <div class="swatches">${raw(swatches(app.settings.color || 1))}</div>
          <div class="err" role="alert"></div>
        </div></div>
        <div class="botbar"><button class="btn primary go">${raw(IC.check)}Continue</button></div></div>`);
      let col = app.settings.color || 1;
      root.querySelectorAll('.swatches button').forEach(b => b.onclick = () => { col = +b.dataset.c; root.querySelectorAll('.swatches button').forEach(x => x.classList.toggle('on', x === b)); app.audio.ui('select'); });
      root.querySelector('.back').onclick = () => app.home();
      const nm = root.querySelector('.nm');
      const go = () => {
        const n = MG.cleanName(nm.value);
        if (!n) { root.querySelector('.err').textContent = 'Type a name first.'; nm.focus(); return; }
        app.settings.name = n; app.settings.color = col; app.saveSettings();
        then();
      };
      nm.onkeydown = e => { if (e.key === 'Enter') go(); };
      root.querySelector('.go').onclick = go;
    }

    static async create(app, P) {
      if (!net.configured()) return app.friendsMenu(P);
      if (!MG.cleanName(app.settings.name)) return Room.nameFirst(app, 'Start a room', () => Room.create(app, P));
      if (app.mode === 'custom') {
        return app.customScreen({ kind: 'pack', pack: P.id }, c => (c ? Room._open(app, c) : app.home()));
      }
      return Room._open(app, app._config({ kind: 'pack', pack: P.id, mode: app.mode }));
    }

    static async _open(app, c) {
      const busy = busyCard(app, 'Opening a room');
      try {
        const cfg = await buildCfg(app, c);
        const code = await net.rpc('mg_create_room', { p_name: MG.cleanName(app.settings.name), p_color: app.settings.color || 1, p_cfg: cfg });
        const R = new Room(app, code);
        R.attach();
        await R.poll(true);
      } catch (e) {
        busy.remove();
        app.home();
        app.ui.toast(e.message, 4000);
      }
    }

    static resume(app, code) {
      const busy = busyCard(app, 'Back to room ' + code);
      const R = new Room(app, code);
      R.attach();
      R.poll(true).finally(() => busy.remove());
    }

    static joinScreen(app, code0) {
      if (!net.configured()) return app.friendsMenu(app.packs()[0]);
      if (code0 && history.replaceState) history.replaceState(null, '', location.pathname);
      const saved = Room.saved();
      if (code0 && saved && saved.code === code0) return Room.resume(app, code0);
      app.screen = 'join';
      let col = app.settings.color || 1, seatMode = false;
      const draw = () => {
        app.ui.clear();
        const root = app.ui.add(html`<div class="screen"><div class="tbar"><button class="ib back" aria-label="Back">${raw(IC.back)}</button><h2>${seatMode ? 'Move your seat here' : 'Join a room'}</h2></div>
          <div class="scroll"><div class="wrap">
            <div class="kicker grp">Room code</div>
            <input class="field code" maxlength="4" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false" inputmode="text" placeholder="K7Q2" value="${code0 || ''}" aria-label="Room code">
            ${seatMode ? html`<div class="kicker grp">Seat code</div>
              <input class="field code seat" maxlength="8" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="8 letters" aria-label="Seat code">
              <p class="note">Your seat code is in the menu on the device you played on, under the room code. Your name, colour and scores come with it.</p>` : html`
            <div class="kicker grp">Your name</div>
            <input class="field nm wide" maxlength="16" autocomplete="nickname" placeholder="What friends will see" value="${app.settings.name || ''}">
            <div class="kicker grp">Your colour</div>
            <div class="swatches">${raw(swatches(col))}</div>`}
            <div class="err" role="alert"></div>
            <button class="lnk seatlnk">${raw(IC.seat)}${seatMode ? 'Join as a new player instead' : 'Played on another device? Use your seat code'}</button>
          </div></div>
          <div class="botbar"><button class="btn primary go">${raw(seatMode ? IC.seat : IC.people)}${seatMode ? 'Move my seat' : 'Join the room'}</button></div></div>`);
        const err = t => { root.querySelector('.err').textContent = t; };
        const codeIn = root.querySelector('.code');
        codeIn.oninput = () => { codeIn.value = codeIn.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); };
        root.querySelectorAll('.swatches button').forEach(b => b.onclick = () => { col = +b.dataset.c; root.querySelectorAll('.swatches button').forEach(x => x.classList.toggle('on', x === b)); app.audio.ui('select'); });
        root.querySelector('.back').onclick = () => app.home();
        root.querySelector('.seatlnk').onclick = () => { code0 = codeIn.value; seatMode = !seatMode; draw(); };
        const goBtn = root.querySelector('.go');
        const go = async () => {
          const code = codeIn.value.trim().toUpperCase();
          if (code.length < 4) return err('The room code has four letters and numbers.');
          goBtn.disabled = true;
          try {
            let ans;
            if (seatMode) {
              const key = root.querySelector('.seat').value.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
              if (key.length < 6) { goBtn.disabled = false; return err('Type the whole seat code.'); }
              ans = await net.rpc('mg_reclaim', { p_code: code, p_key: key });
              if (ans !== 'ok') ans = ans === 'slow down' ? ans : 'bad seat';
            } else {
              const n = MG.cleanName(root.querySelector('.nm').value);
              if (!n) { goBtn.disabled = false; return err('Type your name first.'); }
              app.settings.name = n; app.settings.color = col; app.saveSettings();
              ans = await net.rpc('mg_join', { p_code: code, p_name: n, p_color: col });
            }
            const say = { 'no room': 'No room with that code. Check it with the host.', full: 'That room is full. Rooms take eight players.', 'name taken': 'Someone in that room already has this name. Try another.', 'slow down': SAY['slow down'], 'bad seat': 'That seat code did not work for this room.' };
            if (ans !== 'ok') { goBtn.disabled = false; app.audio.ui('back'); return err(say[ans] || SAY['not allowed']); }
            const R = new Room(app, code);
            R.attach();
            await R.poll(true);
          } catch (e) {
            goBtn.disabled = false;
            err(e.message);
          }
        };
        goBtn.onclick = go;
        root.querySelectorAll('input').forEach(i => i.onkeydown = e => { if (e.key === 'Enter') go(); });
        if (!code0) setTimeout(() => codeIn.focus(), 50);
      };
      draw();
    }

    constructor(app, code) {
      this.app = app;
      this.code = code;
      this.v = null;
      this.since = 0;
      this.roundId = null;
      this.putts = {};               // pid -> hole -> putts in order
      this.replays = new Map();      // putt id -> replayed path
      this.sent = {};                // hole -> putts I have sent
      this.curseSent = {};
      this.waiting = null;           // hole I finished and wait on (play together)
      this.queue = Promise.resolve();
      this.nextPoll = 0;
      this.fails = 0;
      this.heard = {};               // scores already announced
      this.reacted = {};             // pid -> time of the last reaction shown
      this.bubbles = [];             // reaction bubbles on screen
      this.lastReact = 0;
      this.viewAt = 0;               // when the last view arrived (performance.now)
    }

    attach() {
      const app = this.app;
      if (app.room && app.room !== this) app.room.detach();
      app.room = this; app.net = this;
      LS().set(ROOM_KEY, { code: this.code, at: Date.now() });
    }
    detach() {
      const app = this.app;
      this.dead = true;
      if (app.room === this) app.room = null;
      if (app.net === this) app.net = null;
      const w = document.querySelector('.netwarn'); if (w) w.remove();
      const L = document.getElementById('rx'); if (L) L.innerHTML = '';
      this.bubbles = [];
    }

    me() { return this.v && this.v.players.find(p => p.me); }

    /* ---------- talking to the server ---------- */
    tick(now) {
      if (this.dead) return;
      if (this.bubbles.length) this._placeBubbles(now);
      if (this.polling || now < this.nextPoll) return;
      this.poll();
    }
    _interval() {
      if (this.fails) return Math.min(8000, 1200 * (1 + this.fails));
      if (document.hidden) return 4000;
      return !this.v || this.v.phase === 'lobby' ? 1500 : 900;
    }
    async poll(first) {
      if (this.polling || this.dead) return;
      this.polling = true;
      const t0 = performance.now();
      let more = false;
      try {
        const v = await net.rpc('mg_view', { p_code: this.code, p_since: this.since });
        if (this.dead) return;
        this.fails = 0; this._warn(false);
        more = v && v.putts && v.putts.length >= 400;
        this._apply(v, t0, performance.now());
      } catch (e) {
        this.fails += 1;
        if (first) { this.detach(); this.app.home(); this.app.ui.toast(e.message, 4000); return; }
        if (this.fails >= 3) this._warn(true);
      } finally {
        this.polling = false;
        this.nextPoll = performance.now() + (more ? 0 : this._interval());
      }
    }
    // Writes go out one at a time, in order. A putt is only worth sending for a few seconds (the server checks
    // its time), but a finished hole must get through or the room would wait for us, so that one keeps trying.
    _q(fn, args, then, keepTrying) {
      this.queue = this.queue.then(async () => {
        for (let i = 0; ; i++) {
          try { const a = await net.rpc(fn, typeof args === 'function' ? args() : args); if (then) then(a, null); return; }
          catch (e) {
            if (e.code === 'net' && (i < 3 || keepTrying) && !this.dead) { await sleep(Math.min(10000, 1500 * (i + 1))); continue; }
            console.warn('room', fn, e.message);
            if (then) then(null, e);
            return;
          }
        }
      });
      return this.queue;
    }
    _warn(on) {
      let w = document.querySelector('.netwarn');
      if (on && !w) document.body.appendChild(MG.el(html`<div class="netwarn" role="status">Reconnecting to the room</div>`));
      if (!on && w) w.remove();
    }

    _apply(v, t0, t1) {
      if (v.out) return this._gone();
      const prev = this.v;
      this.v = v;
      this.viewAt = t1;
      this._incoming(v);
      if (v.phase === 'play' && v.round !== this.roundId) {
        this.roundId = v.round; this.putts = {}; this.replays.clear(); this.sent = {}; this.curseSent = {};
        this.waiting = null; this.heard = {}; this.final = null; this.synced = false; this.started = false; this.outdated = false;
      }
      for (const p of v.putts) {
        if (p.id > this.since) this.since = p.id;
        const P = (this.putts[p.pid] ||= {}), H = (P[p.hole] ||= []);
        H[p.n - 1] = p;
      }
      if (v.clock != null) this._sync(v.clock, t0, t1);
      if (v.phase === 'lobby') {
        if (this.roundId || !this.inLobby) { this.roundId = null; this.inLobby = true; this._toLobby(); }
        else this.lobbyUI();
        return;
      }
      this.inLobby = false;
      if (!this.started) { this.started = true; return this._startRound(); }
      if (this.outdated) return;
      this._announce(prev);
      this._playTick();
    }

    _gone() {
      const app = this.app, code = this.code;
      this.detach();
      LS().del(ROOM_KEY);
      if (app.session) { app.session.leave(); app.session = null; }
      app.round = null;
      app.home();
      app.ui.toast('You are no longer in room ' + code + '. It may have closed.', 4000);
    }

    // The course clock comes from the server, so moving parts line up on every device.
    _sync(clock, t0, t1) {
      const app = this.app, rtt = t1 - t0;
      const est = clock + rtt / 2000;
      const local = (t1 - app.clockBase) / 1000 + app.clockOffset;
      const err = est - local;
      this.bestRtt = Math.min((this.bestRtt || 1e9) * 1.03, rtt);
      if (!this.synced) { app.clockOffset += err; this.synced = true; return; }
      if (rtt > this.bestRtt * 1.6 + 40) return;      // a slow answer says little about the time
      app.clockOffset += Math.abs(err) > 1 ? err : err * 0.25;
    }

    /* ---------- the lobby ---------- */
    _toLobby() {
      const app = this.app;
      if (app.session) { app.session.leave(); app.session = null; }
      app.round = null;
      this.waiting = null; this.started = false;
      this.lobbyUI(true);
    }
    lobby() { this.lobbyUI(true); }

    lobbyUI(force) {
      const app = this.app, v = this.v;
      if (!v || v.phase !== 'lobby') return;
      const sig = JSON.stringify([v.players.map(p => [p.pid, p.name, p.color, p.host, p.away > 30]), v.cfg, v.host, v.hostAway > 100]);
      const open = document.querySelector('#ui .lobby');
      if (!force && open && sig === this.lobbySig) return;
      if (!force && open && document.activeElement && open.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
      if (!force && !open && app.screen !== 'lobby') return;   // on another screen (settings): leave it be
      this.lobbySig = sig;
      app.screen = 'lobby';
      app.audio.setScreen && app.audio.setScreen('menu');
      const me = this.me(), c = v.cfg, host = v.players.find(p => p.host);
      const taken = new Set(v.players.filter(p => !p.me).map(p => p.color));
      const url = location.origin + location.pathname + '?room=' + v.code;
      let qr = '';
      try { const q = window.qrcode(0, 'M'); q.addData(url); q.make(); qr = q.createSvgTag({ cellSize: 3, margin: 1, scalable: true }); } catch (e) { qr = ''; }
      const P = c.kind === 'pack' ? MG.packById(c.pack) : null;
      const par = c.pars.reduce((s, x) => s + x, 0);
      app.ui.clear();
      const root = app.ui.add(html`<div class="screen lobby"><div class="tbar"><button class="ib back" aria-label="Leave the room">${raw(IC.back)}</button><h2>Room</h2><span class="r">${v.players.length} of 8 players</span></div>
        <div class="scroll"><div class="wrap">
          <div class="roomcard"><div class="qr" aria-label="QR code for the room link">${raw(qr)}</div>
            <div class="roomcode"><div class="kicker">Room code</div><b>${v.code}</b><p>Friends scan this, or open Mini Golf, tap Play with friends and type the code.</p>
            <button class="lnk share">${raw(IC.share)}Share the link</button></div></div>
          <div class="khead"><span class="kicker">Players</span><span class="kicker">${v.host ? 'You start the round' : 'The host starts'}</span></div>
          <div class="mebox"><div class="plrow"><i class="dot" style="background:${colourOf(me.color)}"></i><span class="t"><input class="field nm inl" maxlength="16" value="${me.name}" aria-label="Your name"><small>You${v.host ? ', host' : ''}</small></span>${raw(v.host ? IC.crown : '')}</div>
            <div class="swrow"><span>Your colour, as friends see it</span><div class="swatches">${raw(swatches(me.color, taken))}</div></div></div>
          ${raw(v.players.filter(p => !p.me).map(p => `<div class="plrow"><i class="dot" style="background:${colourOf(p.color)}"></i><span class="t"><b>${esc(p.name)}</b><small>${p.host ? 'Host' : p.away > 30 ? 'Away' : 'In the room'}</small></span>${p.host ? IC.crown : ''}${v.host ? `<button class="ib x kick" data-pid="${esc(p.pid)}" aria-label="Remove ${esc(p.name)}">${IC.close}</button>` : ''}</div>`).join(''))}
          ${!v.host && host && v.hostAway > 100 ? html`<button class="rowbtn take" style="margin-top:10px">${raw(IC.crown)}<span class="t"><b>Take over as host</b><small>${host.name} has been away for a while</small></span>${raw(IC.chevR)}</button>` : ''}
          <div class="kicker grp">The round</div>
          <button class="summ ${v.host ? '' : 'ro'}" ${v.host ? '' : 'disabled'}>${raw(P ? '<canvas width="92" height="70" aria-hidden="true"></canvas>' : `<span class="sic">${c.kind === 'endless' ? IC.infinity : IC.dice}</span>`)}
            <span class="t"><span class="kicker">${c.holes.length} holes, par ${par}</span><b>${c.title}</b><small>${cfgLine(c)}</small></span>${raw(v.host ? IC.chevR : '')}</button>
          ${v.host ? html`<p class="note">Tap the round to change the course, the holes or the rules.</p>` : ''}
        </div></div>
        <div class="botbar">${v.host ? html`<button class="btn primary start">${raw(IC.play)}Start the round</button>` : html`<div class="waitnote">Waiting for ${host ? host.name : 'the host'} to start</div>`}</div></div>`);
      if (P) { const cv = root.querySelector('.summ canvas'); requestAnimationFrame(() => { try { MG.drawMap(cv, P, { small: true }); } catch (e) { /* the summary still reads fine */ } }); }
      root.querySelector('.back').onclick = () => this.leave(true);
      root.querySelector('.share').onclick = async () => {
        app.audio.ui('press');
        const data = { title: 'Mini Golf', text: 'Play mini golf with me. Room ' + v.code, url };
        try { if (navigator.share) { await navigator.share(data); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
        try { await navigator.clipboard.writeText(url); app.ui.toast('Link copied'); } catch (e) { app.ui.toast(url, 5000); }
      };
      const nm = root.querySelector('.nm');
      nm.onchange = () => {
        const n = MG.cleanName(nm.value);
        if (!n) { nm.value = me.name; return; }
        app.settings.name = n; app.saveSettings();
        this._q('mg_me', { p_code: this.code, p_name: n, p_color: me.color }, a => { if (a === 'name taken') { app.ui.toast('Someone in the room already has that name'); } this.nextPoll = 0; });
      };
      nm.onkeydown = e => { if (e.key === 'Enter') nm.blur(); };
      root.querySelectorAll('.swatches button').forEach(b => b.onclick = () => {
        const col = +b.dataset.c;
        app.settings.color = col; app.saveSettings(); app.audio.ui('select');
        me.color = col; this.lobbyUI(true);
        this._q('mg_me', { p_code: this.code, p_name: me.name, p_color: col }, a => { if (a && a !== 'ok') app.ui.toast('That colour was just taken'); this.nextPoll = 0; });
      });
      root.querySelectorAll('.kick').forEach(b => b.onclick = async () => {
        const p = v.players.find(x => x.pid === b.dataset.pid);
        if (!p || !(await app.ui.confirm('Remove ' + p.name + '?', 'They can join again with the code.', 'Remove'))) return;
        this._q('mg_kick', { p_code: this.code, p_pid: p.pid }, () => { this.nextPoll = 0; });
      });
      const take = root.querySelector('.take');
      if (take) take.onclick = () => this._q('mg_takeover', { p_code: this.code }, a => { app.ui.toast(a === 'ok' ? 'You are the host now' : 'The host is back'); this.nextPoll = 0; });
      if (v.host) {
        root.querySelector('.summ').onclick = () => this._editRound();
        root.querySelector('.start').onclick = () => {
          app.audio.unlock(); app.audio.ui('press');
          const b = root.querySelector('.start'); b.disabled = true;
          this._q('mg_start', { p_code: this.code }, (a, e) => { if (e) { b.disabled = false; app.ui.toast(e.message); } this.nextPoll = 0; });
        };
      }
    }

    _editRound() {
      const app = this.app, v = this.v;
      app.screen = 'custom';
      app.customScreen(Object.assign({}, v.cfg, { holesN: v.cfg.holes.length, seedTyped: false }), async c => {
        if (!c) { app.screen = 'lobby'; return this.lobbyUI(true); }
        const busy = busyCard(app, c.kind === 'endless' ? 'Making new holes' : 'Dealing the holes');
        try {
          const cfg = await buildCfg(app, c);
          await net.rpc('mg_config', { p_code: this.code, p_cfg: cfg });
          this.v.cfg = Object.assign({}, this.v.cfg, cfg);
        } catch (e) { app.ui.toast(e.message, 3500); }
        busy.remove();
        app.screen = 'lobby';
        this.nextPoll = 0;
        this.lobbyUI(true);
      });
    }

    /* ---------- the round ---------- */
    _startRound() {
      const app = this.app, v = this.v, me = this.me();
      // a room on courses this copy of the game doesn't have yet (the host updated first)
      const known = ref => ref && (ref.gen != null || (MG.packById(ref.pack) && MG.packById(ref.pack).holes[ref.index]));
      if (!(v.cfg && v.cfg.holes || []).every(known)) { this.outdated = true; return this._outdatedUI(); }
      const c = Object.assign({}, v.cfg, { room: true, mulligans: 0 });
      app.round = { c, title: c.title || 'Round', idx: Math.min(me.hole, c.holes.length), scores: [], curses: [], mulligans: 0, stats: { longest: 0, putts: 0 }, solo: false, room: true };
      for (const [k, cu] of Object.entries(me.curses || {})) app.round.curses[+k] = cu || null;
      this._syncScores();
      app.audio.setScreen && app.audio.setScreen('play');
      this._enterHole();
    }

    // Start (or pick up again) my current hole, or wait if the room is behind me.
    _enterHole() {
      const app = this.app, v = this.v, r = app.round, c = r.c, n = c.holes.length;
      if (r.idx >= n) return this.showFinal();
      if (c.pace !== 'free' && r.idx > v.hole) return this._lateUI();
      const mine = this._list(this.v.me, r.idx);
      this.sent[r.idx] = mine.length;
      if (mine.length) {
        const st = this._replayMine(r.idx, mine);
        if (st.holed) {   // holed out, but the score never reached the server
          const L = app.holeFor(c.holes[r.idx]);
          const rec = { strokes: st.strokes, par: L.par, bonus: 0, picked: false, curse: r.curses[r.idx] || null, id: L.id, name: L.name };
          r.scores[r.idx] = rec;
          return this.holeDone(r.idx, rec);
        }
        r.resume = { x: st.x, y: st.y, strokes: st.strokes, putts: st.putts, lastPower: st.lastPower };
        if (r.curses[r.idx] === undefined) r.curses[r.idx] = null;
      }
      app.playHole();
    }

    // My own putts on a hole, replayed: where my ball is and how many strokes so far.
    _replayMine(idx, list) {
      let strokes = 0, x = 0, y = 0, holed = false;
      const putts = [];
      for (let k = 0; k < list.length; k++) {
        const p = list[k], R = this._replay(this.v.me, idx, k);
        strokes += 1;
        putts.push({ from: [p.fx, p.fy], angle: p.a, power: p.p, t0: p.t0 });
        const e = R.pts.length - 3;
        if (R.res === 'cup') { holed = true; break; }
        if (R.res === 'water') { strokes += 1; x = p.fx; y = p.fy; } else { x = R.pts[e]; y = R.pts[e + 1]; }
      }
      return { strokes, x, y, holed, putts, lastPower: list.length ? list[list.length - 1].p : null };
    }

    _syncScores() {
      const r = this.app.round, me = this.me();
      if (!r || !me) return;
      for (const [k, s] of Object.entries(me.scores || {})) {
        const i = +k, old = r.scores[i];
        if (old && old.strokes === s.s) continue;
        r.scores[i] = { strokes: s.s, par: r.c.pars[i], bonus: s.b || 0, picked: !!s.p, curse: r.curses[i] || null, id: '', name: holeName(r.c, i) };
      }
    }

    _playTick() {
      const app = this.app, v = this.v, r = app.round, me = this.me();
      if (!r || !r.room || !me) return;
      this._syncScores();
      if (app.wide) this.sideTick();
      const n = r.c.holes.length;
      if (this.waiting != null) {
        if (v.hole > this.waiting || (r.c.pace === 'free')) {
          this.waiting = null;
          const w = document.querySelector('#ui .waitcard'); if (w) w.remove();
          app.nextHole();
        } else this._waitUI();
        return;
      }
      if (app.screen === 'late') {
        if (v.hole >= r.idx || r.idx >= n) this._enterHole(); else this._lateUI();
        return;
      }
      if (app.screen === 'score') {
        if (this.final !== this._finalSig()) this.showFinal(true);
        return;
      }
      // the server moved me on: I was away, or the host picked me up, so the hole was scored at the limit
      if (me.hole > r.idx && app.screen !== 'pick') {
        if (app.session) { app.session.leave(); app.session = null; }
        const s = me.scores && me.scores[r.idx];
        app.ui.toast(s && s.h ? 'The host picked you up. Hole ' + (r.idx + 1) + ' counts as ' + s.s : 'You were away, so hole ' + (r.idx + 1) + ' was scored at the limit', 3800);
        r.idx = Math.min(me.hole, n);
        r.resume = null;
        return this._enterHole();
      }
    }

    // A friend just finished a hole: say how it went.
    _announce(prev) {
      if (!prev) return;
      const r = this.app.round;
      for (const p of this.v.players) {
        if (p.me) continue;
        for (const [k, s] of Object.entries(p.scores || {})) {
          const key = p.pid + ':' + k;
          if (this.heard[key]) continue;
          this.heard[key] = true;
          const was = prev.players.find(q => q.pid === p.pid);
          if (!was || (was.scores && was.scores[k])) continue;   // already known before this poll
          if (r && +k === r.idx && !s.a) this.app.ui.toast(p.name + ': ' + (s.h ? 'picked up by the host' : s.p ? 'picked up' : MG.scoreName(s.s - (s.b || 0), r.c.pars[+k])), 2600);
        }
      }
    }

    /* ---------- hooks the hole session calls ---------- */
    curseFor() { return undefined; }
    rest() {}
    putt() {}
    pickCurse(idx, k) {
      this.curseSent[idx] = true;
      this._q('mg_curse', { p_code: this.code, p_hole: idx, p_curse: k || null });
    }
    strike(shot) {
      if (shot.nudge) return;
      const r = this.app.round, idx = r.idx;
      const curse = r.curses[idx] || null;
      if (curse && !this.curseSent[idx]) this.pickCurse(idx, curse);
      // The room numbers my putts 1, 2, 3 on each hole and takes only the next one. A putt lost to a signal drop
      // must not use up a number, or every later putt on this hole would be refused (long holes take many putts).
      this._q('mg_putt', () => ({ p_code: this.code, p_hole: idx, p_n: (this.sent[idx] || 0) + 1, p_fx: shot.from[0], p_fy: shot.from[1], p_a: shot.angle, p_p: shot.power, p_t0: shot.t0 }),
        a => { if (a === 'ok') this.sent[idx] = (this.sent[idx] || 0) + 1; else if (a) console.warn('room: putt not taken'); });
    }
    holeDone(idx, rec) {
      const app = this.app, r = app.round;
      this._q('mg_hole_done', { p_code: this.code, p_hole: idx, p_strokes: rec.strokes, p_picked: !!rec.picked, p_bonus: rec.bonus || 0 }, () => { this.nextPoll = 0; }, true);
      if (r.c.pace === 'free') return app.nextHole();
      this.waiting = idx;
      this._waitUI(true);
    }

    // After the last hole the app asks the room for the final card.
    _finalSig() {
      const v = this.v;
      return JSON.stringify([v.hole, v.players.map(p => [p.pid, p.hole, Object.keys(p.scores || {}).length])]);
    }
    showFinal(quiet) {
      const app = this.app, v = this.v, r = app.round;
      if (!r) return;
      this.waiting = null;
      this.final = this._finalSig();
      const c = r.c;
      const players = v.players.map(p => {
        const sc = [];
        for (const [k, s] of Object.entries(p.scores || {})) sc[+k] = { strokes: s.s, par: c.pars[+k], bonus: s.b || 0, picked: !!s.p, name: holeName(c, +k), ns: !p.me && !this._seenIn(p, +k, s) };
        if (p.me) r.scores.forEach((x, i) => { if (x && !sc[i]) sc[i] = x; });
        return { name: p.name, color: p.me ? '#ffffff' : colourOf(p.color), scores: sc, me: p.me };
      });
      const still = v.players.filter(p => !p.me && p.hole < c.holes.length && p.first < c.holes.length).map(p => p.name);
      app.scorecard({ code: v.code, players, quiet, still });
    }

    /* ---------- waiting ---------- */
    _strokesSoFar(p, idx) {
      const list = this._list(p.pid, idx);
      let s = 0;
      for (let k = 0; k < list.length; k++) { s += 1; if (this._replay(p.pid, idx, k).res === 'water') s += 1; }
      return s;
    }
    _waitUI(fit) {
      const app = this.app, v = this.v, idx = this.waiting;
      if (idx == null || !v) return;
      const others = v.players.filter(p => !p.me && p.hole <= idx && p.first <= idx);
      const rows = others.map(p => {
        const s = this._strokesSoFar(p, idx), pick = this._pickable(p);
        return `<div class="wrow"><i class="dot" style="background:${colourOf(p.color)}"></i><b>${esc(p.name)}</b><span>${p.away > 30 ? 'away' : s ? s + (s > 1 ? ' strokes' : ' stroke') : 'on the tee'}</span>${pick ? `<button class="btn pickup" data-pid="${esc(p.pid)}">Pick up</button>` : ''}</div>`;
      }).join('');
      const last = idx + 1 >= app.round.c.holes.length;
      const body = html`<div class="kicker">Hole ${idx + 1} done</div><b>${others.length ? 'Waiting for ' + names(others.map(p => p.name)) : last ? 'Adding up the card' : 'On to the next hole'}</b>
        <div class="wl">${raw(rows)}</div><p class="note">${others.length ? 'Their balls are the see-through ones. ' + (last ? 'The card comes up when everyone is in.' : 'The next hole starts when everyone is in.') : ''}</p>`;
      let el = document.querySelector('#ui .waitcard');
      if (!el) {
        document.querySelectorAll('#ui .pace, #ui .center').forEach(e => e.remove());   // the hole's own card makes way
        el = app.ui.add(html`<div class="waitcard" role="status"></div>`); fit = true;
        el.addEventListener('click', e => { const b = e.target.closest('.pickup'); if (b) this.pickup(b.dataset.pid); });
      }
      const h = String(body);
      if (h !== el._sig) { el.innerHTML = h; el._sig = h; app._placeZoom(); }
      if (fit && app.session) { try { app.session.R.fitHole(app.session._pads(false)); } catch (e) { /* camera stays */ } }
    }
    _outdatedUI() {
      const app = this.app, v = this.v;
      if (app.session) { app.session.leave(); app.session = null; }
      app.round = null;
      app.screen = 'outdated';
      app.ui.clear();
      const root = app.ui.add(html`<div class="screen"><div class="tbar"><button class="ib back" aria-label="Leave the room">${raw(IC.back)}</button><h2>${(v.cfg && v.cfg.title) || 'Round'}</h2><span class="r">Room ${v.code}</span></div>
        <div class="scroll"><div class="wrap">
          <div class="kicker">New courses in this room</div>
          <h3 class="bigline">Your game needs an update</h3>
          <p class="note">This room plays courses your copy of the game doesn't have yet. Reload the page, then tap Back to room ${v.code}. You keep your seat.</p>
        </div></div>
        <div class="botbar"><button class="btn primary reload">${raw(IC.again)}Reload</button></div></div>`);
      root.querySelector('.back').onclick = () => this.leave(true);
      root.querySelector('.reload').onclick = () => location.reload();
    }

    _lateUI() {
      const app = this.app, v = this.v, r = app.round;
      if (app.session) { app.session.leave(); app.session = null; }
      app.screen = 'late';
      const playing = v.players.filter(p => !p.me && p.hole === v.hole);
      app.ui.clear();
      const root = app.ui.add(html`<div class="screen"><div class="tbar"><button class="ib back" aria-label="Leave the room">${raw(IC.back)}</button><h2>${r.title}</h2><span class="r">Room ${v.code}</span></div>
        <div class="scroll"><div class="wrap">
          <div class="kicker">You join from hole ${r.idx + 1}</div>
          <h3 class="bigline">Hole ${v.hole + 1} is being played</h3>
          <p class="note">You start when everyone is done with it. Your score is counted against par for the holes you play.</p>
          ${raw(playing.map(p => `<div class="plrow"><i class="dot" style="background:${colourOf(p.color)}"></i><span class="t"><b>${esc(p.name)}</b><small>${this._strokesSoFar(p, v.hole) || 'No'} strokes so far</small></span></div>`).join(''))}
        </div></div></div>`);
      root.querySelector('.back').onclick = () => this.leave(true);
    }

    /* ---------- friends on the green ---------- */
    _list(pid, hole) { const P = this.putts[pid]; return P && P[hole] ? P[hole].filter(Boolean) : []; }
    _curseOf(pid, idx) {
      const r = this.app.round, p = this.v.players.find(q => q.pid === pid);
      if (p && p.curses && p.curses[idx] !== undefined) return p.curses[idx] || null;
      if (p && p.me) return r.curses[idx] || null;
      // curses dealt by the seed are the same on every device
      const c = r.c;
      if (!c.goofy || c.goofy.holes === 'off' || c.goofy.who === 'pick') return null;
      return r.curses[idx] || null;
    }

    // Replay one putt with the same physics the friend's device used.
    _replay(pid, idx, k) {
      const list = this._list(pid, idx), p = list[k];
      const hit = this.replays.get(p.id);
      if (hit) return hit;
      const app = this.app, c = app.round.c;
      const L = app.holeFor(c.holes[idx]);
      const curse = this._curseOf(pid, idx);
      const w = new World(L, { stimp: c.stimp, curse, seed: c.seed + idx, spiralDir: (c.seed + idx) % 2 ? 1 : -1 });
      w.t = p.t0;
      const b = w.makeBall(p.fx, p.fy);
      w.watch = [b];
      w.launch(b, p.a, shotSpeed(p.p));
      let echo = null, echoDone = false;
      if (curse === 'echo' && k > 0) { const q = list[k - 1]; echo = w.makeBall(q.fx, q.fy); w.launch(echo, q.a, shotSpeed(q.p)); }
      const pts = [b.x, b.y, b.z];
      const max = Math.ceil((PHYS.MAX_ROLL_TIME + 1) / PHYS.DT);
      let res = null;
      for (let i = 1; i <= max; i++) {
        w.advance(PHYS.DT);
        res = w.stepBall(b, PHYS.DT, null);
        if (echo && !echoDone) {
          const r2 = w.stepBall(echo, PHYS.DT, null);
          collideBalls(b, echo);
          if (r2 === 'cup' || r2 === 'water' || r2 === 'stop') { echoDone = true; if (r2 !== 'stop') echo = null; }
        }
        if (i % 4 === 0) pts.push(b.x, b.y, b.z);
        if (res) break;
      }
      pts.push(b.x, b.y, b.z);
      const R = { t0: p.t0, step: PHYS.DT * 4, pts: new Float32Array(pts), res: res || 'stop', cup: [w.cup.x, w.cup.y], curse: !!curse };
      this.replays.set(p.id, R);
      if (this.replays.size > 600) this.replays.delete(this.replays.keys().next().value);
      return R;
    }

    _ghostAt(p, idx, t, finished) {
      const list = this._list(p.pid, idx);
      if (!list.length) {
        if (finished) return null;
        const L = this.app.holeFor(this.app.round.c.holes[idx]);
        return { x: L.tee[0], y: L.tee[1], z: PHYS.BALL_R };
      }
      const k = list.length - 1, R = this._replay(p.pid, idx, k);
      const f = (t - R.t0) / R.step, last = R.pts.length / 3 - 1;
      if (f <= 0) return finished ? null : { x: list[k].fx, y: list[k].fy, z: PHYS.BALL_R };
      if (f >= last) {
        if (R.res === 'cup' || R.res === 'water' || finished) return null;
        return { x: R.pts[last * 3], y: R.pts[last * 3 + 1], z: R.pts[last * 3 + 2] };
      }
      const i = Math.floor(f), u = f - i, a = i * 3, P = R.pts;
      return { x: P[a] + (P[a + 3] - P[a]) * u, y: P[a + 1] + (P[a + 4] - P[a + 1]) * u, z: P[a + 2] + (P[a + 5] - P[a + 2]) * u };
    }

    ghosts() {
      const app = this.app, r = app.round, v = this.v;
      const out = [], tags = [];
      if (!r || !v || app.settings.ghosts === 'none') { this._tags = tags; return out; }
      const idx = r.idx, t = app.clock();
      let only = null;
      if (app.settings.ghosts === 'leader') {   // just the friend in the lead
        let best = Infinity;
        for (const p of v.players) { if (p.me) continue; const d = this._relN(p); if (d < best) { best = d; only = p.pid; } }
      }
      for (const p of v.players) {
        if (p.me || p.first > idx || p.hole < idx || (only && p.pid !== only)) continue;
        const g = this._ghostAt(p, idx, t, p.hole > idx);
        if (!g) continue;
        const col = colourOf(p.color);
        out.push({ x: g.x, y: g.y, z: g.z, alpha: 0.55, color: col });
        tags.push({ x: g.x, y: g.y, name: p.name, color: col });
      }
      this._tags = tags;
      return out;
    }
    labels() { return this._tags || []; }
    friendCups() { return null; }

    /* ---------- the HUD and the side panel ---------- */
    _relN(p) {
      let s = 0, par = 0;
      const pars = this.app.round ? this.app.round.c.pars : this.v.cfg.pars;
      for (const [k, x] of Object.entries(p.scores || {})) { s += x.s - (x.b || 0); par += pars[+k] || 0; }
      return s - par;
    }
    _rel(p) { return MG.relPar(this._relN(p)); }
    chips(all) {
      const v = this.v;
      if (!v) return [];
      const r = this.app.round, others = v.players.filter(p => !p.me);
      // live on every view: total against par, and a tick once they are in on this hole
      const out = others.slice(0, 3).map(p => {
        const inn = r && p.hole > r.idx && p.first <= r.idx;
        return html`<div class="chip${inn ? ' in' : ''}"><i class="dot" style="background:${colourOf(p.color)}"></i>${p.name}<small>${this._rel(p)}</small>${inn ? raw(IC.check) : ''}</div>`;
      });
      if (others.length > 3) out.push(html`<div class="chip"><small>${others.length - 3} more in the room</small></div>`);
      if (all) out.push(html`<div class="chip all">${raw(IC.scores)}All scores</div>`);
      return out;
    }
    _sideRows() {
      const v = this.v, r = this.app.round;
      if (!v || !r) return '';
      return v.players.map(p => {
        let st;
        if (p.first > r.idx && p.hole <= r.idx) st = 'Joins on hole ' + (p.first + 1);
        else if (p.hole >= r.c.holes.length) st = 'Finished the round';
        else if (p.hole > r.idx && p.scores && p.scores[r.idx]) {
          const x = p.scores[r.idx];
          st = x.a ? 'Away, picked up' : x.h ? 'Picked up by the host' : 'In: ' + (x.p ? 'picked up' : MG.scoreName(x.s - (x.b || 0), r.c.pars[r.idx]).toLowerCase());
          if (!p.me && !this._seenIn(p, r.idx, x)) st += ' (not seen going in)';
        }
        else if (p.hole === r.idx) { const s = p.me ? (this.app.session ? this.app.session.strokes : 0) : this._strokesSoFar(p, r.idx); st = s ? s + (s > 1 ? ' strokes this hole' : ' stroke this hole') : 'On the tee'; }
        else st = 'Hole ' + (p.hole + 1);
        if (p.away > 30 && !p.me) st += ', away';
        const pick = this._pickable(p) ? `<button class="btn pickup" data-pid="${esc(p.pid)}">Pick up</button>` : '';
        return `<div class="prow"><i class="dot" style="background:${p.me ? '#ffffff' : colourOf(p.color)}"></i><span class="t"><b>${esc(p.name)}${p.me ? ' <small>you</small>' : ''}</b><small>${esc(st)}</small></span>${pick}<span class="sc">${this._rel(p)}</span></div>`;
      }).join('');
    }
    _pickClicks(el) {
      if (el._pickOn) return;
      el._pickOn = true;
      el.addEventListener('click', e => { const b = e.target.closest('.pickup'); if (b) { e.stopPropagation(); this.pickup(b.dataset.pid); } });
    }
    sideList(list) { this._pickClicks(list); list.innerHTML = this._sideRows(); this._sideSig = list.innerHTML; }
    sideTick() {
      const list = document.querySelector('#ui .side .plist');
      if (!list) return;
      const h = this._sideRows();
      if (h !== this._sideSig) { list.innerHTML = h; this._sideSig = h; }
    }

    /* ---------- the scoreboard on a phone: live chips and a full Scores sheet ---------- */
    phoneTick() {
      const ch = document.querySelector('#ui .chips.tap');
      if (ch) {
        const h = this.chips(ch.dataset.all === '1').map(String).join('');
        if (h !== ch._sig) {
          ch.querySelectorAll('.chip:not(.curse)').forEach(e => e.remove());
          ch.insertAdjacentHTML('beforeend', h);
          ch._sig = h;
        }
      }
      const list = document.querySelector('#ui .scoresheet .plist');
      if (list) { const h = this._sideRows(); if (h !== list._sig) { list.innerHTML = h; list._sig = h; } }
    }
    scoresSheet() {
      const app = this.app, v = this.v, r = app.round;
      if (!v || !r) return;
      const old = document.querySelector('#ui .scoresheet'); if (old) old.closest('.menuwrap').remove();
      const done = n => (n === 1 ? '1 hole' : n + ' holes');
      const wrap = app.ui.add(html`<div class="menuwrap" style="position:absolute;inset:0;z-index:30"><div class="dim-bg"></div>
        <div class="menu scoresheet" role="dialog" aria-label="Scores"><div class="mh"><b>Scores</b><button class="ib x" aria-label="Close">${raw(IC.close)}</button></div>
        <div class="kicker">Hole ${r.idx + 1} of ${r.c.holes.length}, totals against par after ${done(Object.keys((this.me() || {}).scores || {}).length)}</div>
        <div class="plist"></div>
        <p class="note">${r.c.pace === 'free' ? 'Everyone plays at their own pace.' : 'The next hole starts when everyone is in.'}${v.host && r.c.pace !== 'free' ? ' You can pick up a player who is a minute behind everyone else.' : ''}</p></div></div>`);
      const list = wrap.querySelector('.plist');
      this._pickClicks(list);
      list.innerHTML = this._sideRows(); list._sig = list.innerHTML;
      const close = () => wrap.remove();
      wrap.querySelector('.dim-bg').onclick = close;
      wrap.querySelector('.x').onclick = close;
      app.audio.ui('open');
    }

    /* ---------- host pick-up: a player a minute behind everyone else on the hole ---------- */
    _pickable(p) {
      const v = this.v, r = this.app.round;
      if (!v || !v.host || !r || r.c.pace === 'free' || p.me || p.hole !== v.hole || p.first > v.hole) return false;
      const others = v.players.filter(q => q.pid !== p.pid && q.first <= v.hole);
      if (!others.length || others.some(q => q.hole <= v.hole)) return false;
      const since = (performance.now() - this.viewAt) / 1000;
      return Math.min(...others.map(q => (q.doneAgo == null ? -1 : q.doneAgo))) + since >= STALL_S;
    }
    async pickup(pid) {
      const app = this.app, p = this.v && this.v.players.find(q => q.pid === pid);
      if (!p || !this._pickable(p)) return;
      const c = app.round.c, idx = this.v.hole, par = c.pars[idx] || 3, cap = par + (c.limit ? c.limit : 6);
      if (!(await app.ui.confirm('Pick up ' + p.name + '?', 'Hole ' + (idx + 1) + ' counts as ' + cap + ' for them, and the room moves on to the next hole.', 'Pick up'))) return;
      try {
        const a = await net.rpc('mg_pickup', { p_code: this.code, p_pid: pid });
        app.ui.toast(a === 'ok' ? p.name + ' was picked up' : p.name + ' could not be picked up. They may have just finished.', 3000);
      } catch (e) { app.ui.toast(e.message, 3000); }
      this.nextPoll = 0;
    }

    /* ---------- did this device see the ball go in? ---------- */
    // Every device replays every putt. A score that claims a hole-out is marked when the replay of the last putt
    // does not end in the cup (or close enough for a gimme), or when it claims fewer strokes than there were putts.
    _seenIn(p, idx, s) {
      if (!s || s.p || s.a || s.h) return true;          // picked up: nothing to see
      const r = this.app.round;
      if (!r) return true;
      const list = this._list(p.pid, idx);
      if (!list.length) return false;
      let water = 0;
      for (let k = 0; k < list.length - 1; k++) if (this._replay(p.pid, idx, k).res === 'water') water += 1;
      const R = this._replay(p.pid, idx, list.length - 1), c = r.c;
      let need = list.length + water;
      if (R.res !== 'cup') {
        const g = c.gimme || 0, e = R.pts.length - 3, cup = R.cup;
        if (!g || R.res !== 'stop' || !cup || R.curse || Math.hypot(R.pts[e] - cup[0], R.pts[e + 1] - cup[1]) > g) return false;
        need += 1;
      }
      return s.s >= need;
    }

    /* ---------- reactions ---------- */
    reactMenu() {
      const app = this.app;
      const old = document.querySelector('#ui .reactsheet'); if (old) { old.closest('.menuwrap').remove(); return; }
      const wrap = app.ui.add(html`<div class="menuwrap" style="position:absolute;inset:0;z-index:30"><div class="dim-bg"></div>
        <div class="menu reactsheet" role="dialog" aria-label="Send a reaction"><div class="mh"><b>Send a reaction</b><button class="ib x" aria-label="Close">${raw(IC.close)}</button></div>
        <div class="rgrid">${REACTS.map(x => html`<button class="rb" data-k="${x.k}">${raw(IC[x.icon])}<span>${x.label}</span></button>`)}</div>
        <p class="note">Everyone in the room sees it over your ball for two seconds.</p></div></div>`);
      const close = () => wrap.remove();
      wrap.querySelector('.dim-bg').onclick = close;
      wrap.querySelector('.x').onclick = close;
      wrap.querySelectorAll('.rb').forEach(b => { b.onclick = () => { close(); this.react(b.dataset.k); }; });
      app.audio.ui('open');
    }
    react(kind) {
      const app = this.app, now = performance.now(), me = this.me();
      if (!REACTS.some(x => x.k === kind) || !me) return;
      const wait = REACT_GAP - (now - this.lastReact);
      if (wait > 0) return app.ui.toast('One reaction every 3 seconds. Try again in ' + Math.ceil(wait / 1000) + ' s');
      this.lastReact = now;
      this._bubble(me, kind);
      app.audio.ui('select');
      net.rpc('mg_react', { p_code: this.code, p_kind: kind })
        .then(a => { if (a !== 'ok') app.ui.toast('That reaction did not go out', 2400); })
        .catch(() => app.ui.toast('That reaction did not go out', 2400));
    }
    // New reactions from friends arrive with each view. Old ones (from before I looked) are not shown.
    _incoming(v) {
      for (const p of v.players) {
        if (!p.react || !p.reactAt) continue;
        const seen = this.reacted[p.pid];
        this.reacted[p.pid] = p.reactAt;
        if (p.me || seen === p.reactAt || seen === undefined && !this.v0) continue;
        if (v.now && v.now - p.reactAt > 4000) continue;
        if (!REACTS.some(x => x.k === p.react)) continue;
        this._bubble(p, p.react);
        this.app.audio.ui('notification');
      }
      this.v0 = true;
    }
    _layer() {
      let L = document.getElementById('rx');
      if (!L) { L = document.createElement('div'); L.id = 'rx'; L.setAttribute('aria-live', 'polite'); document.body.insertBefore(L, document.getElementById('ui')); }
      return L;
    }
    _bubble(p, kind) {
      const x = REACTS.find(q => q.k === kind);
      for (const b of this.bubbles.filter(b => b.pid === p.pid)) b.el.remove();
      this.bubbles = this.bubbles.filter(b => b.pid !== p.pid);
      const col = p.me ? '#ffffff' : colourOf(p.color);
      const el = MG.el(html`<div class="rbub" style="--c:${col}">${raw(IC[x.icon])}<span><b>${p.me ? 'You' : p.name}</b>${x.label}</span></div>`);
      this._layer().appendChild(el);
      this.bubbles.push({ pid: p.pid, me: !!p.me, el, until: performance.now() + BUBBLE_MS });
      this._placeBubbles(performance.now());
    }
    // Each frame: over that player's ball when it is on screen, otherwise in a row under the top bar.
    _placeBubbles(now) {
      const app = this.app, S = app.session, top = (app.land ? 52 : 66) + (app.safeTop || 0);
      let row = 0;
      this.bubbles = this.bubbles.filter(b => {
        if (now > b.until) { b.el.remove(); return false; }
        let at = null;
        if (S && S.R && app.screen === 'play') {
          let w = null;
          if (b.me) w = S.ball;
          else {
            const p = this.v && this.v.players.find(q => q.pid === b.pid), r = app.round;
            if (p && r && p.first <= r.idx && p.hole === r.idx) w = this._ghostAt(p, r.idx, app.clock(), false);
          }
          if (w) {
            const [sx, sy] = S.R.w2s(w.x, w.y), vw = innerWidth - (app.landW || 0) - (app.wide ? (app.sideW || 0) : 0);
            if (sx > 70 && sx < vw - 70 && sy > top + 60 && sy < innerHeight - 150) at = [sx, sy - 36];
          }
        }
        if (at) { b.el.classList.add('over'); b.el.style.left = at[0] + 'px'; b.el.style.top = at[1] + 'px'; }
        else { b.el.classList.remove('over'); b.el.style.left = ''; b.el.style.top = (top + 46 * row++) + 'px'; }
        b.el.classList.toggle('out', b.until - now < 300);
        return true;
      });
    }

    menuRows() {
      const v = this.v, app = this.app;
      return [
        { icon: 'qr', title: 'Room ' + this.code, sub: v && v.seat ? 'Your seat code is ' + v.seat + '. It moves this seat to another device.' : 'Friends join with this code', chev: false, keep: true, on: () => {} },
        { icon: 'door', title: 'Leave the room', sub: 'Friends carry on without you', on: () => this.leave(true) },
      ];
    }

    rename(name) {
      const me = this.me();
      if (!me || !name) return;
      this._q('mg_me', { p_code: this.code, p_name: name, p_color: me.color }, a => { if (a === 'name taken') this.app.ui.toast('Someone in the room already has that name'); });
    }

    rematch() {
      const v = this.v, app = this.app, n = app.round ? app.round.c.holes.length : 0;
      if (!v.host && v.hole < n) return app.ui.toast('The rematch opens once everyone has finished', 3000);
      this._q('mg_rematch', { p_code: this.code }, (a, e) => { if (e) app.ui.toast(e.message); this.nextPoll = 0; });
    }

    async leave(ask) {
      const app = this.app;
      if (ask && !(await app.ui.confirm('Leave the room?', 'You can come back with the code while the room is open.', 'Leave'))) return;
      const code = this.code;
      this._q('mg_leave', { p_code: code });
      LS().del(ROOM_KEY);
      this.detach();
      if (app.session) { app.session.leave(); app.session = null; }
      app.round = null;
      app.home();
    }
  }

  MG.Room = Room;
  MG.Room.buildCfg = buildCfg;
})();
