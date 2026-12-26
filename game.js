'use strict';
// Kee-Catch: a casual top-down game. You are a cat looking down at your own paws.
// Press 1 to swat with the left paw and 0 to swat with the right paw.

(() => {
  const canvas = document.getElementById('game');
  const mainCtx = canvas.getContext('2d');
  let ctx = mainCtx; // swapped briefly to draw paw pictures on the menu cards

  // ---------- Look ----------
  const OUTLINE = '#6b3a17';
  const FONT = '"Arial Rounded MT Bold", "Trebuchet MS", system-ui, sans-serif';

  // The cats you can play as. Each one changes how the paws look.
  //   arm/paw/outline: fur colors   pattern: swirl | tortie | tuxedo
  //   swirl: color of the tabby swirls   swirlStep: spacing (smaller = tighter swirls)
  //   fluffy: medium-hair tufts   mittens: white paws
  const CATS = [
    { name: 'Paxton',  desc: 'Black & white, medium hair', pattern: 'tuxedo', fluffy: true,
      arm: '#232024', paw: '#f7f4ef', outline: '#0b0a0b' },
    { name: 'Nora',    desc: 'Tortoiseshell', pattern: 'tortie',
      arm: '#2e231f', paw: '#3b2b24', outline: '#120c09', blotches: ['#d9822b', '#9a5526', '#e9a85a', '#6e3d1d'] },
    { name: 'Ruby',    desc: 'Orange swirly', pattern: 'swirl',
      arm: '#e39b52', swirl: '#b5652a', paw: '#f6c58f', outline: '#6b3a17', swirlStep: 44 },
    { name: 'Cosmo',   desc: 'Gray swirl', pattern: 'swirl',
      arm: '#878a91', swirl: '#4b4e55', paw: '#a7aab0', outline: '#2a2b30', swirlStep: 44 },
    { name: 'Frankie', desc: 'Light gray swirl', pattern: 'swirl',
      arm: '#c4c8ce', swirl: '#878c95', paw: '#d9dce1', outline: '#454850', swirlStep: 48 },
    { name: 'Victor',  desc: 'Light gray swirly', pattern: 'swirl', mittens: true,
      arm: '#bfbab4', swirl: '#77716b', paw: '#f2efea', outline: '#45403b', swirlStep: 34 },
  ];
  let catIndex = 0; // Paxton. The New game screen always starts on Paxton.

  // Tortoiseshell patches: the same "random" spots every time, so the pattern doesn't flicker.
  const TORTIE_SPOTS = (() => {
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const spots = [];
    for (let i = 0; i < 46; i++) {
      spots.push({ d: rnd() * 640, x: rnd() * 1.2 - 0.6, rx: 9 + rnd() * 16, ry: 7 + rnd() * 12, rot: rnd() * 3, c: Math.floor(rnd() * 4) });
    }
    return spots;
  })();

  // ---------- Tuning ----------
  const MAX_LIVES = 9;
  const OUT_T = 0.08;   // seconds for a paw to swing out
  const HOLD_T = 0.09;  // seconds it stays out
  const BACK_T = 0.16;  // seconds to pull back in

  // What can cross the floor. pts = points, r = size, speed = pixels/second at normal size.
  const TYPES = {
    mouse:     { pts: 10, r: 30, speed: [150, 230] },
    yarn:      { pts: 5,  r: 27, speed: [110, 170], colors: ['#e0505a', '#5b8fd6', '#9b6bd1', '#3fae7a', '#f0a830'] },
    butterfly: { pts: 15, r: 24, speed: [90, 140],  colors: ['#4fb3e8', '#f27ab0', '#b48cf0', '#8ad04f'] }, // no yellow, so they never look like bees
    fly:       { pts: 25, r: 15, speed: [250, 340] },
    bee:       { pts: 0,  r: 24, speed: [130, 190], bad: true },
    // Medium-mode pickups: swat them to grab them.
    knuckles:  { pts: 0,  r: 28, speed: [120, 160], pickup: true },
    snack:     { pts: 0,  r: 26, speed: [110, 150], pickup: true },
  };

  // Difficulty levels.
  //   bees: bees show up   escapeHurts: losing a life when something gets away
  //   pickups: brass knuckles + snacks   timer: seconds in a round (easy has no way to lose lives)
  const IMMUNE_T = 5;
  const DIFFS = {
    easy: {
      name: 'Easy', color: '#8fe08a', bees: false, escapeHurts: false, pickups: false, timer: 120, speedCap: 1.5,
      lines: ['No bees, and nothing costs you a life.', 'Catch all you can in 2 minutes.'],
    },
    medium: {
      name: 'Medium', color: '#ffd166', bees: true, escapeHurts: false, pickups: true, timer: 0, speedCap: 1.9,
      lines: ['Things that get away are free, but bees sting!', 'Grab brass knuckles to stop stings for 5s, and snacks for a life.'],
    },
    hard: {
      name: 'Hard', color: '#ff8a7a', bees: true, escapeHurts: true, pickups: false, timer: 0, speedCap: 1.9,
      lines: ['Bees sting, and anything that gets away costs a life.', 'No immunity and no extra lives.'],
    },
  };
  const DIFF_ORDER = ['easy', 'medium', 'hard'];
  let diff = DIFFS[localStorage.getItem('keecatch-diff')] ? localStorage.getItem('keecatch-diff') : 'medium';

  // Best scores are kept per difficulty. (Scores from before difficulties existed were Hard rules.)
  function loadBest(d) {
    const saved = localStorage.getItem('keecatch-best-' + d);
    if (saved !== null) return Number(saved) || 0;
    return d === 'hard' ? Number(localStorage.getItem('keecatch-best') || 0) : 0;
  }

  // ---------- State ----------
  let W = 0, H = 0, S = 1, DPR = 1;
  let laneTop = 0, laneBot = 0;
  let SY = 1; // vertical scale; bigger than S on tall phone screens
  let state = 'loading';         // loading | landing | play | over
  let paused = false;
  let menuOpen = false;
  let score = 0, lives = MAX_LIVES, combo = 0, bestCombo = 0;
  let best = loadBest(diff);
  let newBest = false;
  let timeLeft = 0, immuneT = 0;
  let gameTime = 0, clock = 0, spawnT = 0, overT = 0, shake = 0;
  let countdown = 0;                                 // seconds left in the 3-2-1 before a game starts
  let stats = { caught: 0, escaped: 0, stings: 0 }; // shown on the game-over screen
  let seenThisGame = new Set();                      // first bee / knuckles / snack of a game gets a label
  const COUNTDOWN_T = 2.4;

  // Reduce motion: no screen shake, flashing or bouncing. Defaults to the device's own setting.
  const prefersLessMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let reduceMotion = localStorage.getItem('keecatch-motion') ? localStorage.getItem('keecatch-motion') === 'reduce' : prefersLessMotion;
  function addShake(amount) { if (!reduceMotion) shake = Math.max(shake, amount); }
  let objs = [], particles = [], floaters = [];

  const paws = [
    { label: '1', side: -1, phase: 'idle', t: 0, ext: 0, from: 0, hit: false, flash: 0 },
    { label: '0', side: 1,  phase: 'idle', t: 0, ext: 0, from: 0, hit: false, flash: 0 },
  ];

  const isTouch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;

  // ---------- Helpers ----------
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeOut = (x) => 1 - (1 - x) * (1 - x);

  function ell(x, y, rx, ry, fill, stroke, lw) {
    ctx.beginPath();
    ctx.ellipse(x, y, Math.abs(rx), Math.abs(ry), 0, 0, Math.PI * 2);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 2; ctx.stroke(); }
  }

  function roundRectPath(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  function text(str, x, y, size, color, align = 'center', alpha = 1) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `bold ${size}px ${FONT}`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(3, size * 0.16);
    ctx.strokeStyle = 'rgba(45, 22, 6, 0.85)';
    ctx.strokeText(str, x, y);
    ctx.fillStyle = color;
    ctx.fillText(str, x, y);
    ctx.restore();
  }

  // ---------- Sound: effects + background music (made on the fly, no audio files) ----------
  let actx = null, sfxBus = null, musicBus = null;
  let sfxOn = localStorage.getItem('keecatch-sfx') !== 'off';
  let musicOn = localStorage.getItem('keecatch-music') !== 'off';

  // Browsers only allow sound after the player clicks or presses a key, so this runs on every input.
  function wakeAudio() {
    if (!actx) {
      try {
        actx = new (window.AudioContext || window.webkitAudioContext)();
        sfxBus = actx.createGain();
        sfxBus.connect(actx.destination);
        musicBus = actx.createGain();
        musicBus.gain.value = musicOn ? 1 : 0;
        musicBus.connect(actx.destination);
      } catch (e) { actx = null; }
    }
    if (actx && actx.state === 'suspended') actx.resume();
    if (actx && musicOn) music.start();
  }

  function tone(f1, f2, dur, type = 'sine', vol = 0.12, delay = 0) {
    if (!actx || !sfxOn) return;
    const t0 = actx.currentTime + delay;
    const o = actx.createOscillator();
    const g = actx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f1, t0);
    o.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(g).connect(sfxBus);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  }

  function setSfx(on) {
    sfxOn = on;
    localStorage.setItem('keecatch-sfx', on ? 'on' : 'off');
  }

  function setMusic(on) {
    musicOn = on;
    localStorage.setItem('keecatch-music', on ? 'on' : 'off');
    if (!actx) { if (on) wakeAudio(); return; }
    musicBus.gain.setTargetAtTime(on ? 1 : 0, actx.currentTime, 0.08);
    if (on) music.start(); else setTimeout(() => { if (!musicOn) music.stop(); }, 400);
  }

  // A bouncy little loop: melody over C - A minor - F - G, with bass and soft chord plucks.
  const music = (() => {
    const BPM = 112;
    const STEP = 60 / BPM / 2; // eighth notes
    const _ = 0;
    const MELODY = [
      76, _, 79, _, 81, 79, 76, _,   74, _, 76, _, 72, _, _, _,
      72, _, 74, 76, 77, _, 76, _,   74, 76, 74, _, 71, _, _, _,
      79, _, 81, _, 84, 81, 79, _,   76, _, 79, _, 81, _, _, _,
      77, _, 76, _, 72, _, 69, _,    71, _, 74, _, 72, _, _, _,
    ];
    const BASS = [48, 45, 41, 43];
    const CHORDS = [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]];
    const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
    let timer = null, step = 0, next = 0;

    function note(m, t, dur, type, vol) {
      const o = actx.createOscillator();
      const g = actx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(mtof(m), t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(musicBus);
      o.start(t);
      o.stop(t + dur + 0.05);
    }

    function tick() {
      if (!actx) return;
      if (next < actx.currentTime) next = actx.currentTime + 0.05; // catch up after the tab was hidden
      while (next < actx.currentTime + 0.25) {
        const bar = Math.floor(step / 8) % 4;
        const beat = step % 8;
        const m = MELODY[step % MELODY.length];
        if (m) {
          note(m, next, 0.3, 'triangle', 0.05);
          note(m + 12, next, 0.12, 'sine', 0.012);
        }
        if (beat === 0 || beat === 3 || beat === 4) note(BASS[bar], next, 0.32, 'sine', 0.08);
        if (beat === 6) note(BASS[bar] + 12, next, 0.18, 'sine', 0.05);
        if (beat === 2 || beat === 6) for (const c of CHORDS[bar]) note(c, next, 0.16, 'triangle', 0.016);
        next += STEP;
        step++;
      }
    }

    return {
      start() {
        if (timer || !actx) return;
        next = actx.currentTime + 0.1;
        timer = setInterval(tick, 60);
        tick();
      },
      stop() { clearInterval(timer); timer = null; },
    };
  })();

  const sfx = {
    swat: () => tone(480, 170, 0.08, 'triangle', 0.07),
    catch: (n) => { const f = 520 * Math.pow(1.06, Math.min(n, 14)); tone(f, f * 1.5, 0.12, 'square', 0.06); },
    sting: () => { tone(260, 120, 0.35, 'sawtooth', 0.1); tone(180, 90, 0.35, 'square', 0.05, 0.05); },
    escape: () => tone(330, 150, 0.25, 'sine', 0.1),
    start: () => { tone(523, 523, 0.1, 'square', 0.05); tone(784, 784, 0.16, 'square', 0.05, 0.1); },
    power: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, f * 1.01, 0.12, 'square', 0.06, i * 0.07)); },
    yum: () => { tone(392, 523, 0.12, 'triangle', 0.1); tone(523, 784, 0.18, 'triangle', 0.1, 0.12); },
    over: () => { tone(440, 220, 0.3, 'triangle', 0.1); tone(330, 165, 0.4, 'triangle', 0.1, 0.3); tone(220, 110, 0.6, 'triangle', 0.1, 0.7); },
  };

  // ---------- Layout ----------
  const bg = document.createElement('canvas');

  // Space covered by the notch or status bar when the game fills the whole screen (0 in a normal browser).
  const safe = { t: 0, r: 0, l: 0 };
  function readSafeArea() {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;visibility:hidden;padding:var(--safe-t) var(--safe-r) 0 var(--safe-l)';
    document.body.appendChild(probe);
    const cs = getComputedStyle(probe);
    safe.t = parseFloat(cs.paddingTop) || 0;
    safe.r = parseFloat(cs.paddingRight) || 0;
    safe.l = parseFloat(cs.paddingLeft) || 0;
    probe.remove();
  }

  function resize() {
    readSafeArea();
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    // Tall screens (phones held upright) get their own sizing: things are scaled to the width,
    // and the arms reach further up (SY) so the play area fills the screen instead of the bottom quarter.
    const tall = H > W * 1.15;
    if (tall) {
      S = Math.max(0.55, Math.min(W / 560, 1));
      SY = Math.max(S, Math.min((H * 0.5) / 400, S * 2));
    } else {
      // short screens (phones held sideways) use a little more of their height
      S = Math.max(0.5, Math.min(W / 900, H < 600 ? H / 600 : H / 720, 1.4));
      SY = S;
    }

    for (const p of paws) {
      p.baseX = W / 2 + p.side * 250 * S;  // shoulder, just below the screen
      p.baseY = H + 70 * S;
      p.tipX0 = W / 2 + p.side * 175 * S;  // paw tucked in
      p.tipY0 = H - 120 * SY;
      p.tipX1 = W / 2 + p.side * 135 * S;  // paw fully out
      p.tipY1 = H - 400 * SY;
      p.r = 46 * S;
    }
    // Things cross the floor in this band: out of reach of a tucked paw, in reach of a swat.
    laneTop = H - 455 * SY;
    laneBot = H - 345 * SY;
    buildBackground();
  }

  function buildBackground() {
    bg.width = canvas.width;
    bg.height = canvas.height;
    const b = bg.getContext('2d');
    b.setTransform(DPR, 0, 0, DPR, 0, 0);

    // Wooden floor planks
    const pw = 110 * S;
    for (let i = 0, x = 0; x < W; i++, x += pw) {
      b.fillStyle = i % 2 ? '#b47a46' : '#a86f3d';
      b.fillRect(x, 0, pw, H);
      b.strokeStyle = 'rgba(80, 45, 20, 0.16)';
      b.lineWidth = 1;
      for (let k = 0; k < 4; k++) {
        const gx = x + pw * (0.18 + 0.21 * k);
        b.beginPath();
        b.moveTo(gx, 0);
        for (let yy = 0; yy <= H; yy += 30) b.lineTo(gx + Math.sin(yy * 0.012 + i * 1.7 + k) * 4, yy);
        b.stroke();
      }
      b.strokeStyle = 'rgba(60, 30, 10, 0.4)';
      b.lineWidth = 2;
      b.beginPath(); b.moveTo(x, 0); b.lineTo(x, H); b.stroke();
      let y = ((i * 137) % 260) * S;
      while (y < H) {
        b.beginPath(); b.moveTo(x, y); b.lineTo(x + pw, y); b.stroke();
        y += (330 + (i % 3) * 70) * S;
      }
    }

    drawDamaskRug(b);

    // Soft vignette
    const g = b.createRadialGradient(W / 2, H * 0.55, Math.min(W, H) * 0.3, W / 2, H * 0.55, Math.max(W, H) * 0.8);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(25,12,3,0.55)');
    b.fillStyle = g;
    b.fillRect(0, 0, W, H);
  }

  // ---------- Blue damask rug ----------
  // One ornate, mirror-image damask flourish, centered at (0, 0), about 60 wide and 90 tall.
  function damaskMotif(c, fill, line) {
    c.fillStyle = fill;
    c.strokeStyle = line;
    c.lineWidth = 1.4;
    for (const side of [-1, 1]) {
      c.save();
      c.scale(side, 1);
      // big teardrop body
      c.beginPath();
      c.moveTo(0, -30);
      c.bezierCurveTo(14, -20, 22, 4, 0, 30);
      c.lineTo(0, -30);
      c.fill();
      // outer scrolls curling out from the waist
      c.beginPath();
      c.moveTo(2, 8);
      c.bezierCurveTo(16, 20, 32, 14, 30, -2);
      c.bezierCurveTo(29, -12, 18, -12, 19, -4);
      c.bezierCurveTo(20, 2, 26, 2, 25, -3);
      c.stroke();
      c.beginPath();
      c.moveTo(2, -12);
      c.bezierCurveTo(14, -24, 28, -26, 30, -38);
      c.bezierCurveTo(31, -44, 24, -46, 22, -41);
      c.stroke();
      // leaves
      c.beginPath();
      c.moveTo(0, 30);
      c.quadraticCurveTo(16, 34, 20, 46);
      c.quadraticCurveTo(6, 44, 0, 30);
      c.fill();
      c.beginPath();
      c.moveTo(4, -2);
      c.quadraticCurveTo(26, -6, 34, 10);
      c.quadraticCurveTo(18, 12, 4, -2);
      c.fill();
      // little petals on top
      c.beginPath();
      c.moveTo(0, -30);
      c.quadraticCurveTo(9, -40, 6, -50);
      c.quadraticCurveTo(0, -42, 0, -30);
      c.fill();
      c.restore();
    }
    // center stem and buds
    c.beginPath(); c.moveTo(0, 30); c.lineTo(0, 44); c.stroke();
    c.beginPath(); c.ellipse(0, 47, 3.5, 4.5, 0, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.ellipse(0, -54, 3, 4, 0, 0, Math.PI * 2); c.fill();
  }

  function drawDamaskRug(b) {
    const cx = W / 2;
    const cy = (laneTop + laneBot) / 2 + 30 * SY;
    const rw = Math.min(W * 0.92, 900 * S);
    const rh = Math.min(H * 0.9, 560 * SY);
    const x = cx - rw / 2, y = cy - rh / 2;
    const BASE = '#27497e', MOTIF = '#3f68a8', MOTIF_LINE = '#5b83c2', DEEP = '#1a3360';

    // repeating damask tile (half-drop layout: one whole motif plus four quarter motifs at the corners)
    const tw = 120 * S, th = 170 * S;
    const tile = document.createElement('canvas');
    tile.width = Math.max(1, Math.round(tw * DPR));
    tile.height = Math.max(1, Math.round(th * DPR));
    const t = tile.getContext('2d');
    t.setTransform(DPR, 0, 0, DPR, 0, 0);
    t.fillStyle = BASE;
    t.fillRect(0, 0, tw, th);
    for (const [mx, my] of [[tw / 2, th / 2], [0, 0], [tw, 0], [0, th], [tw, th]]) {
      t.save();
      t.translate(mx, my);
      t.scale(S, S);
      damaskMotif(t, MOTIF, MOTIF_LINE);
      // small inner cut-out so the motif looks layered
      t.fillStyle = BASE;
      t.beginPath(); t.ellipse(0, 2, 4.5, 12, 0, 0, Math.PI * 2); t.fill();
      t.restore();
    }

    // shadow, fringe, body, border
    b.fillStyle = 'rgba(0,0,0,0.25)';
    roundRectPath(b, x + 8 * S, y + 12 * S, rw, rh, 10 * S);
    b.fill();
    b.strokeStyle = '#e9e1cc';
    b.lineWidth = 2.5 * S;
    b.lineCap = 'round';
    for (let fx = x + 10 * S; fx < x + rw - 6 * S; fx += 9 * S) {
      b.beginPath(); b.moveTo(fx, y); b.lineTo(fx + 1.5 * S, y - 14 * S); b.stroke();
      b.beginPath(); b.moveTo(fx, y + rh); b.lineTo(fx - 1.5 * S, y + rh + 14 * S); b.stroke();
    }
    roundRectPath(b, x, y, rw, rh, 10 * S);
    b.fillStyle = DEEP;
    b.fill();

    const inset = 26 * S;
    b.save();
    roundRectPath(b, x + inset, y + inset, rw - inset * 2, rh - inset * 2, 6 * S);
    b.clip();
    const pat = b.createPattern(tile, 'repeat');
    pat.setTransform(new DOMMatrix([1 / DPR, 0, 0, 1 / DPR, cx - tw / 2, cy - th / 2]));
    b.fillStyle = pat;
    b.fillRect(x, y, rw, rh);
    b.restore();

    // border: thin light lines with a little scalloped trim
    b.strokeStyle = MOTIF_LINE;
    b.lineWidth = 2 * S;
    roundRectPath(b, x + 8 * S, y + 8 * S, rw - 16 * S, rh - 16 * S, 8 * S); b.stroke();
    roundRectPath(b, x + inset, y + inset, rw - inset * 2, rh - inset * 2, 6 * S); b.stroke();
    b.fillStyle = MOTIF;
    const step = 22 * S;
    for (let bx = x + 20 * S; bx < x + rw - 14 * S; bx += step) {
      b.beginPath(); b.ellipse(bx, y + 17 * S, 4 * S, 4 * S, 0, 0, Math.PI * 2); b.fill();
      b.beginPath(); b.ellipse(bx, y + rh - 17 * S, 4 * S, 4 * S, 0, 0, Math.PI * 2); b.fill();
    }
    for (let by = y + 20 * S + step; by < y + rh - 20 * S - step / 2; by += step) {
      b.beginPath(); b.ellipse(x + 17 * S, by, 4 * S, 4 * S, 0, 0, Math.PI * 2); b.fill();
      b.beginPath(); b.ellipse(x + rw - 17 * S, by, 4 * S, 4 * S, 0, 0, Math.PI * 2); b.fill();
    }
  }

  // ---------- Paws ----------
  function pawTip(p) {
    const e = easeOut(p.ext);
    return { x: lerp(p.tipX0, p.tipX1, e), y: lerp(p.tipY0, p.tipY1, e) };
  }

  function pawActive(p) {
    return (p.phase === 'out' && p.ext > 0.4) || p.phase === 'hold';
  }

  function swat(p) {
    if (state === 'play' && p.phase !== 'idle' && !p.hit) whiff();
    p.from = p.ext;
    p.phase = 'out';
    p.t = 0;
    p.hit = false;
    p.flash = 0.25;
    sfx.swat();
  }

  function updatePaw(p, dt) {
    p.t += dt;
    p.flash = Math.max(0, p.flash - dt);
    if (p.phase === 'out') {
      p.ext = p.from + (1 - p.from) * Math.min(1, p.t / OUT_T);
      if (p.t >= OUT_T) { p.phase = 'hold'; p.t = 0; p.ext = 1; }
    } else if (p.phase === 'hold') {
      if (p.t >= HOLD_T) { p.phase = 'back'; p.t = 0; }
    } else if (p.phase === 'back') {
      p.ext = 1 - Math.min(1, p.t / BACK_T);
      if (p.t >= BACK_T) {
        p.phase = 'idle';
        p.ext = 0;
        if (state === 'play' && !p.hit) whiff();
      }
    }
  }

  // A swat that hit nothing ends the combo, but costs nothing else.
  function whiff() {
    combo = 0;
  }

  // ---------- Game flow ----------
  function startGame() {
    state = 'play';
    paused = false;
    score = 0;
    lives = MAX_LIVES;
    combo = 0;
    bestCombo = 0;
    newBest = false;
    gameTime = 0;
    timeLeft = DIFFS[diff].timer;
    immuneT = 0;
    best = loadBest(diff);
    spawnT = 0.6;
    countdown = COUNTDOWN_T;
    stats = { caught: 0, escaped: 0, stings: 0 };
    seenThisGame = new Set();
    objs = [];
    particles = [];
    floaters = [];
    sfx.start();
    const d = DIFFS[diff];
    announce(`Get ready. Playing as ${CATS[catIndex].name} on ${d.name}. ${d.timer ? 'You have 2 minutes.' : 'You have 9 lives.'} Press 1 or left arrow for your left paw, 0 or right arrow for your right paw.`);
  }

  function endGame() {
    state = 'over';
    overT = 0;
    immuneT = 0;
    if (score > best) {
      best = score;
      newBest = true;
      localStorage.setItem('keecatch-best-' + diff, String(best));
    }
    sfx.over();
    showGameOver();
    const timesUp = DIFFS[diff].timer && lives > 0;
    announce(`${timesUp ? "Time's up" : 'Game over'}. You scored ${score} points.${newBest ? ' New best score!' : ''}`, true);
  }

  // Gets harder over time: more things, faster, and more bees.
  function spawnInterval() { return Math.max(diff === 'easy' ? 0.65 : 0.5, 1.45 - gameTime * 0.012); }
  function speedMul() { return Math.min(DIFFS[diff].speedCap, 1 + gameTime / 80); }

  const onScreen = (type) => objs.some((o) => o.type === type);

  function pickType() {
    const t = gameTime;
    const d = DIFFS[diff];
    const weights = {
      mouse: 4,
      yarn: t < 30 ? 4 : 2.5,
      butterfly: t < 8 ? 0.6 : 2,
      fly: t < 20 ? 0 : 1.4,
      bee: !d.bees || t < 10 ? 0 : Math.min(3, 1 + t / 30),
      // rare helpers in Medium: brass knuckles (only when not already immune), snacks (only when a life is missing)
      knuckles: d.pickups && t > 12 && immuneT <= 0 && !onScreen('knuckles') ? 0.35 : 0,
      snack: d.pickups && t > 15 && lives < MAX_LIVES && !onScreen('snack') ? 0.2 : 0,
    };
    if (state !== 'play') { weights.bee = 0.8; weights.knuckles = 0; weights.snack = 0; } // landing-page parade
    let total = 0;
    for (const k in weights) total += weights[k];
    let roll = Math.random() * total;
    for (const k in weights) { roll -= weights[k]; if (roll <= 0) return k; }
    return 'mouse';
  }

  function spawn() {
    const type = pickType();
    const def = TYPES[type];
    const dir = Math.random() < 0.5 ? 1 : -1;
    const r = def.r * S;
    const y = rand(laneTop, laneBot);
    const mul = state === 'play' ? speedMul() : 0.8;
    const speed = rand(def.speed[0], def.speed[1]) * S * mul;
    objs.push({
      type, def, dir, r, y, baseY: y,
      x: dir > 0 ? -r * 3 : W + r * 3,
      vx: speed * dir,
      t: Math.random() * 10,
      color: def.colors ? pick(def.colors) : null,
      dead: false,
      label: null,
    });
    const o = objs[objs.length - 1];
    const LABELS = { bee: "Bee: don't swat!", knuckles: 'Swat to grab: bee-proof!', snack: 'Snack: swat for +1 life' };
    if (state === 'play' && LABELS[type] && !seenThisGame.has(type)) {
      seenThisGame.add(type);
      o.label = LABELS[type];
      announce(type === 'bee' ? "Here comes a bee. Don't swat it!" : type === 'knuckles' ? 'Brass knuckles are coming. Swat them to be bee-proof.' : 'A snack is coming. Swat it for an extra life.');
    }
  }

  function burst(x, y, colors, n = 14, power = 260) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = rand(0.3, 1) * power * S;
      particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0, max: rand(0.35, 0.7), color: pick(colors), size: rand(3, 7) * S });
    }
  }

  function floater(str, x, y, color, size = 30) {
    floaters.push({ str, x, y, color, size, life: 0, max: 0.9 });
  }

  function loseLife(reason) {
    lives -= 1;
    combo = 0;
    if (lives <= 0) { lives = 0; endGame(); return; }
    announce(`${reason}. ${lives} ${lives === 1 ? 'life' : 'lives'} left.`, true);
  }

  function caught(o) {
    if (o.type === 'knuckles') {
      immuneT = IMMUNE_T;
      burst(o.x, o.y, ['#f5d77a', '#d4a637', '#ffffff'], 22, 320);
      floater('Brass knuckles!', o.x, o.y - 30 * S, '#ffd166', 34);
      floater('Bees can\'t hurt you', o.x, o.y + 6 * S, '#fff1c2', 20);
      sfx.power();
      announce('Bee-proof for 5 seconds!', true);
      return;
    }
    if (o.type === 'snack') {
      lives = Math.min(MAX_LIVES, lives + 1);
      burst(o.x, o.y, ['#e8a24f', '#ffd9a0', '#ff9db0'], 18, 280);
      floater('Yum! +1 life', o.x, o.y - 30 * S, '#ffd9e1', 32);
      sfx.yum();
      announce(`Yum! Extra life. ${lives} lives.`, true);
      return;
    }
    if (o.def.bad && immuneT > 0) {
      // with brass knuckles on, a bee is just more points
      combo += 1;
      bestCombo = Math.max(bestCombo, combo);
      const pts = 20 * comboMult();
      score += pts;
      addShake(0.15);
      stats.caught += 1;
      burst(o.x, o.y, ['#f6c445', '#222', '#f5d77a'], 18, 300);
      floater('POW! +' + pts, o.x, o.y - 30 * S, '#ffd166', 36);
      sfx.catch(combo);
      return;
    }
    if (o.def.bad) {
      addShake(0.35);
      stats.stings += 1;
      burst(o.x, o.y, ['#f6c445', '#222', '#ff6b6b'], 18, 300);
      floater('OUCH!', o.x, o.y - 30 * S, '#ff7a7a', 40);
      sfx.sting();
      loseLife('Ouch, a bee sting');
      return;
    }
    combo += 1;
    stats.caught += 1;
    bestCombo = Math.max(bestCombo, combo);
    const mult = comboMult();
    if (combo > 0 && combo % 5 === 0) announce(`${combo} in a row! Points times ${mult}.`);
    const pts = o.def.pts * mult;
    score += pts;
    const colors = {
      mouse: ['#c8c8d4', '#f2a7b5', '#ffffff'],
      yarn: [o.color, '#ffffff'],
      butterfly: [o.color, '#ffffff', '#ffe38a'],
      fly: ['#444', '#9fd3ff', '#ffffff'],
    }[o.type];
    burst(o.x, o.y, colors);
    floater('+' + pts, o.x, o.y - 30 * S, mult > 1 ? '#ffe066' : '#ffffff', mult > 1 ? 36 : 30);
    sfx.catch(combo);
  }

  function comboMult() { return Math.min(5, 1 + Math.floor(combo / 5)); }

  // ---------- Update ----------
  function update(dt) {
    clock += dt;
    for (const p of paws) updatePaw(p, dt);
    if (paused || menuOpen) return;

    if (state === 'over') overT += dt;

    // Spawning: real game while playing, a gentle parade behind the landing page.
    if (state === 'play' && countdown > 0) {
      const before = Math.ceil(countdown);
      countdown = Math.max(0, countdown - dt);
      if (Math.ceil(countdown) !== before && countdown > 0) sfx.swat();
      if (countdown === 0) { sfx.start(); announce('Go!'); }
    }
    spawnT -= dt;
    if (spawnT <= 0 && !(state === 'play' && countdown > 0) && state !== 'landing') {
      if (state === 'play') {
        spawn();
        if (gameTime > 25 && Math.random() < 0.25) spawn();
        spawnT = spawnInterval();
      } else if (state === 'landing') {
        spawn();
        spawnT = 1.6;
      } else {
        spawnT = 1;
      }
    }
    if (state === 'play' && countdown === 0) {
      gameTime += dt;
      const wasImmune = immuneT > 0;
      immuneT = Math.max(0, immuneT - dt);
      if (wasImmune && immuneT === 0) announce('Bee-proof is over. Watch out for bees!', true);
      if (DIFFS[diff].timer) {
        const secsBefore = Math.ceil(timeLeft);
        timeLeft -= dt;
        const secs = Math.ceil(timeLeft);
        if (secs !== secsBefore && (secs === 60 || secs === 30 || secs === 10)) announce(`${secs} seconds left.`);
        if (timeLeft <= 0) { timeLeft = 0; endGame(); }
      }
    }

    for (const o of objs) {
      o.t += dt;
      o.x += o.vx * dt;
      if (o.def.pickup) o.y = o.baseY + Math.sin(o.t * 2.2) * 10 * S;
      if (o.type === 'butterfly') o.y = o.baseY + Math.sin(o.t * 2.6) * 32 * S;
      else if (o.type === 'fly') o.y = o.baseY + Math.sin(o.t * 9) * 16 * S + Math.sin(o.t * 3.1) * 10 * S;
      else if (o.type === 'bee') o.y = o.baseY + Math.sin(o.t * 5) * 10 * S;
      else if (o.type === 'mouse') o.y = o.baseY + Math.sin(o.t * 1.7) * 8 * S;
    }

    if (state === 'play') {
      for (const p of paws) {
        if (!pawActive(p)) continue;
        const tip = pawTip(p);
        for (const o of objs) {
          if (o.dead) continue;
          if (Math.hypot(o.x - tip.x, o.y - tip.y) < 58 * S + o.r * 0.7) {
            o.dead = true;
            p.hit = true;
            caught(o);
            if (state !== 'play') break;
          }
        }
      }
    }

    for (const o of objs) {
      if (o.dead) continue;
      const gone = o.dir > 0 ? o.x > W + o.r * 3 : o.x < -o.r * 3;
      if (!gone) continue;
      o.dead = true;
      if (state === 'play' && !o.def.bad && !o.def.pickup) {
        stats.escaped += 1;
        const ex = o.dir > 0 ? W - 70 * S : 70 * S;
        if (DIFFS[diff].escapeHurts) {
          floater('got away!', ex, o.y, '#ffb3a1', 26);
          addShake(0.15);
          sfx.escape();
          loseLife(`A ${o.type === 'yarn' ? 'yarn ball' : o.type} got away`);
        } else {
          floater('missed', ex, o.y, 'rgba(255, 240, 220, 0.8)', 20); // no penalty, but you can tell
        }
      }
    }
    objs = objs.filter((o) => !o.dead);

    for (const pt of particles) {
      pt.life += dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= 0.9;
      pt.vy *= 0.9;
    }
    particles = particles.filter((pt) => pt.life < pt.max);

    for (const f of floaters) { f.life += dt; f.y -= 50 * S * dt; }
    floaters = floaters.filter((f) => f.life < f.max);

    shake = Math.max(0, shake - dt);
  }

  // ---------- Drawing: things on the floor ----------
  function drawMouse(o) {
    const wig = Math.sin(o.t * 14) * 8;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#d99a9a';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(-26, 0);
    ctx.bezierCurveTo(-45, wig, -58, -wig, -76, wig * 0.6);
    ctx.stroke();
    // little feet
    const step = Math.sin(o.t * 22) * 4;
    for (const [fx, fy] of [[14, -15], [14, 15], [-14, -16], [-14, 16]]) {
      ell(fx + (fy > 0 ? step : -step), fy, 5, 3.5, '#e8a9b4');
    }
    ell(0, 0, 30, 19, '#8e8e9c', '#4a4a55', 2.5);
    ell(-3, -4, 18, 8, 'rgba(255,255,255,0.15)');
    ell(26, 0, 15, 12, '#8e8e9c', '#4a4a55', 2.5);
    for (const sy of [-1, 1]) {
      ell(19, 12 * sy, 8.5, 8.5, '#8e8e9c', '#4a4a55', 2);
      ell(19, 12 * sy, 5, 5, '#f2a7b5');
      ell(32, 5 * sy, 2.3, 2.3, '#111');
    }
    ell(41, 0, 3.2, 3.2, '#f28ca0');
    ctx.strokeStyle = 'rgba(40,40,40,0.6)';
    ctx.lineWidth = 1;
    for (const sy of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(38, 2 * sy); ctx.lineTo(50, 9 * sy); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(38, 3 * sy); ctx.lineTo(48, 14 * sy); ctx.stroke();
    }
  }

  function drawYarn(o) {
    const r = 27;
    // loose strand trailing behind
    ctx.strokeStyle = o.color;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-r + 4, 8);
    ctx.bezierCurveTo(-r - 20, 24, -r - 30, -6 + Math.sin(o.t * 4) * 6, -r - 60, 12);
    ctx.stroke();
    ell(0, 0, r, r, o.color, 'rgba(0,0,0,0.45)', 2.5);
    ctx.save();
    ctx.beginPath(); ctx.arc(0, 0, r - 1, 0, Math.PI * 2); ctx.clip();
    ctx.rotate(o.x / (o.r || 1));
    ctx.strokeStyle = 'rgba(0,0,0,0.28)';
    ctx.lineWidth = 2;
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath(); ctx.ellipse(i * 8, 0, 7, r + 6, 0.5, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath(); ctx.ellipse(0, i * 9, r + 6, 6, -0.4, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
    ell(-8, -9, 7, 4, 'rgba(255,255,255,0.3)');
  }

  function drawButterfly(o) {
    const flap = 0.2 + 0.8 * Math.abs(Math.sin(o.t * 9));
    for (const sy of [-1, 1]) {
      ctx.save();
      ctx.scale(1, sy * flap);
      ell(6, -15, 13, 15, o.color, 'rgba(0,0,0,0.5)', 2);
      ell(-9, -12, 10, 11, o.color, 'rgba(0,0,0,0.5)', 2);
      ell(8, -18, 4, 4, 'rgba(255,255,255,0.75)');
      ell(-9, -14, 3, 3, 'rgba(0,0,0,0.35)');
      ctx.restore();
    }
    ell(0, 0, 15, 3.6, '#2b2b2b');
    ctx.strokeStyle = '#2b2b2b';
    ctx.lineWidth = 1.5;
    for (const sy of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(14, 0); ctx.quadraticCurveTo(22, 2 * sy, 25, 8 * sy); ctx.stroke();
    }
  }

  function drawFly(o) {
    const flap = 0.4 + 0.6 * Math.abs(Math.sin(o.t * 40));
    for (const sy of [-1, 1]) ell(-3, 9 * sy * flap, 10, 5, 'rgba(200,225,255,0.6)', 'rgba(80,100,120,0.5)', 1);
    ell(0, 0, 10, 6, '#262626');
    ell(9, 0, 5.5, 5.5, '#333');
    ell(11, -3.5, 2.6, 2.6, '#c0392b');
    ell(11, 3.5, 2.6, 2.6, '#c0392b');
  }

  function drawBee(o) {
    const flap = 0.4 + 0.6 * Math.abs(Math.sin(o.t * 32));
    for (const sy of [-1, 1]) ell(-2, 14 * sy * flap, 13, 8, 'rgba(225,240,255,0.7)', 'rgba(80,100,120,0.6)', 1.2);
    // stinger
    ctx.fillStyle = '#222';
    ctx.beginPath(); ctx.moveTo(-19, -3); ctx.lineTo(-28, 0); ctx.lineTo(-19, 3); ctx.closePath(); ctx.fill();
    ell(0, 0, 21, 14, '#f6c445');
    ctx.save();
    ctx.beginPath(); ctx.ellipse(0, 0, 21, 14, 0, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = '#222';
    ctx.fillRect(-13, -15, 6, 30);
    ctx.fillRect(-1, -15, 6, 30);
    ctx.restore();
    ell(0, 0, 21, 14, null, '#222', 2);
    ell(20, 0, 9, 9, '#2a2a2a');
    ell(24, -4, 2.4, 2.4, '#fff');
    ell(24, 4, 2.4, 2.4, '#fff');
  }

  // Pickups pulse with a glow so they stand out.
  function pickupGlow(o, color) {
    const pulse = 0.5 + 0.5 * Math.sin(o.t * 6);
    ell(0, 2, 42 + pulse * 6, 34 + pulse * 6, color);
    const a = 0.4 + 0.6 * pulse;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = '#ffffff';
    for (const [sx, sy, s] of [[30, -24, 6], [-32, 18, 4.5]]) {
      ctx.beginPath();
      ctx.moveTo(sx, sy - s); ctx.lineTo(sx + s * 0.3, sy - s * 0.3); ctx.lineTo(sx + s, sy);
      ctx.lineTo(sx + s * 0.3, sy + s * 0.3); ctx.lineTo(sx, sy + s); ctx.lineTo(sx - s * 0.3, sy + s * 0.3);
      ctx.lineTo(sx - s, sy); ctx.lineTo(sx - s * 0.3, sy - s * 0.3);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function drawKnuckles(o) {
    pickupGlow(o, 'rgba(255, 215, 90, 0.25)');
    // grip
    ctx.beginPath();
    ctx.moveTo(-30, 6);
    ctx.quadraticCurveTo(0, 2, 30, 6);
    ctx.quadraticCurveTo(35, 15, 22, 23);
    ctx.quadraticCurveTo(0, 31, -22, 23);
    ctx.quadraticCurveTo(-35, 15, -30, 6);
    ctx.closePath();
    ctx.fillStyle = '#d4a637';
    ctx.fill();
    ctx.strokeStyle = '#6e500f';
    ctx.lineWidth = 2;
    ctx.stroke();
    ell(0, 16, 16, 3, 'rgba(255,240,180,0.45)');
    // four finger rings
    for (let i = 0; i < 4; i++) {
      const x = -21 + i * 14;
      ctx.beginPath();
      ctx.arc(x, -7, 8.5, 0, Math.PI * 2);
      ctx.lineWidth = 7;
      ctx.strokeStyle = '#6e500f';
      ctx.stroke();
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = '#e6bd4f';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, -7, 8.5, Math.PI * 1.1, Math.PI * 1.6);
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(255,250,220,0.9)';
      ctx.stroke();
    }
  }

  function drawSnack(o) {
    // a fish-shaped cat treat
    pickupGlow(o, 'rgba(255, 170, 190, 0.25)');
    ctx.beginPath();
    ctx.moveTo(-14, 0);
    ctx.lineTo(-32, -14);
    ctx.quadraticCurveTo(-26, 0, -32, 14);
    ctx.closePath();
    ctx.fillStyle = '#d98a3a';
    ctx.fill();
    ctx.strokeStyle = '#7a4512';
    ctx.lineWidth = 2;
    ctx.stroke();
    ell(2, 0, 22, 13, '#e8a24f', '#7a4512', 2);
    ctx.strokeStyle = 'rgba(122, 69, 18, 0.55)';
    ctx.lineWidth = 1.5;
    for (const x of [-8, -1, 6]) {
      ctx.beginPath(); ctx.arc(x, 0, 6, -Math.PI / 2.4, Math.PI / 2.4); ctx.stroke();
    }
    ell(14, -4, 2.6, 2.6, '#3a2210');
    ctx.beginPath(); ctx.arc(18, 3, 3, 0.2, Math.PI * 0.8); ctx.stroke();
    ell(-2, -6, 8, 3, 'rgba(255,255,255,0.3)');
  }

  const DRAWERS = { mouse: drawMouse, yarn: drawYarn, butterfly: drawButterfly, fly: drawFly, bee: drawBee, knuckles: drawKnuckles, snack: drawSnack };
  const FLIES = { butterfly: true, fly: true, bee: true };

  function drawObject(o) {
    // shadow: flying things cast it further away
    const lift = FLIES[o.type] ? 22 * S : 5 * S;
    ell(o.x + lift * 0.4, o.y + lift, o.r * 0.9, o.r * 0.4, 'rgba(0,0,0,0.2)');
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.scale(S * o.dir, S);
    DRAWERS[o.type](o);
    ctx.restore();
    if (o.label) {
      const ls = Math.max(15, 18 * S);
      ctx.font = `bold ${ls}px ${FONT}`;
      const half = ctx.measureText(o.label).width / 2 + 12;
      const lx = Math.min(W - half, Math.max(half, o.x)); // keep the label on screen while the thing walks in
      text(o.label, lx, o.y - o.r - 26 * S, ls, o.def.bad ? '#ffb3a1' : '#ffe066');
    }
  }

  // ---------- Drawing: the paws ----------
  // Fur markings on the arm, drawn while the arm shape is the clip. The paw tip is at (0, -len).
  function drawArmPattern(cat, aw, len, R) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (cat.pattern === 'swirl') {
      // classic tabby swirls: a curl with a curved band beneath it, alternating sides
      const step = cat.swirlStep;
      const big = step / 44;
      ctx.strokeStyle = cat.swirl;
      for (let i = 0, y = -len + R * 1.3; y < 90; y += step, i++) {
        const sx = (i % 2 ? 1 : -1) * aw * 0.17;
        ctx.lineWidth = 6.5 * Math.max(0.8, big);
        ctx.beginPath();
        for (let a = 0; a <= Math.PI * 3.1; a += 0.18) {
          const r = (2 + a * 2.9) * big;
          const px = sx + Math.cos(a + i * 1.3) * r;
          const py = y + Math.sin(a + i * 1.3) * r * 0.8;
          if (a === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();
        ctx.lineWidth = 7 * Math.max(0.8, big);
        ctx.beginPath();
        ctx.moveTo(-aw / 2 - 4, y + step * 0.42);
        ctx.bezierCurveTo(-aw * 0.15, y + step * 0.62, aw * 0.15, y + step * 0.3, aw / 2 + 4, y + step * 0.5);
        ctx.stroke();
      }
    } else if (cat.pattern === 'tortie') {
      // tortoiseshell: black fur with orange and brown patches
      for (const s of TORTIE_SPOTS) {
        const y = -len + s.d;
        if (y > 90) continue;
        ctx.beginPath();
        ctx.ellipse(s.x * aw, y, s.rx, s.ry, s.rot, 0, Math.PI * 2);
        ctx.fillStyle = cat.blotches[s.c];
        ctx.fill();
      }
    } else if (cat.pattern === 'tuxedo') {
      // black arm with a white sock that ends in a soft, fluffy edge
      const sockEnd = -len + R * 1.05;
      ctx.fillStyle = cat.paw;
      ctx.beginPath();
      ctx.moveTo(-aw / 2 - 4, -len - R);
      ctx.lineTo(aw / 2 + 4, -len - R);
      ctx.lineTo(aw / 2 + 4, sockEnd);
      const teeth = 7;
      for (let k = teeth; k >= 0; k--) {
        const tx = -aw / 2 - 4 + ((aw + 8) * k) / teeth;
        ctx.lineTo(tx, sockEnd + (k % 2 ? 9 : 0));
      }
      ctx.closePath();
      ctx.fill();
    }
  }

  // Wispy tufts sticking out of the arm's sides, for medium-hair cats.
  function drawArmTufts(cat, aw, len, R) {
    for (const side of [-1, 1]) {
      for (let y = -len + R * 0.4, k = 0; y < 90; y += 13, k++) {
        const white = cat.pattern === 'tuxedo' && y < -len + R * 1.05;
        const out = 5 + (k % 3) * 2.5;
        ctx.beginPath();
        ctx.moveTo(side * (aw / 2 - 4), y - 2);
        ctx.quadraticCurveTo(side * (aw / 2 + out * 0.6), y + 2, side * (aw / 2 + out), y + 10);
        ctx.lineTo(side * (aw / 2 - 4), y + 12);
        ctx.closePath();
        ctx.fillStyle = white ? cat.paw : cat.arm;
        ctx.fill();
        ctx.strokeStyle = cat.outline;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
  }

  // One cat leg and paw, pointing up, in "paw units": the paw is centered at (0, -len), R is its size.
  // ext (0 to 1) is how far the paw is swung out; claws show when it's out.
  function drawLimb(cat, len, R, ext, withShadow) {
    const aw = R * 1.55;

    if (withShadow) {
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      roundRectPath(ctx, -aw / 2 + 10, -len + 4, aw, len + 80, aw / 2);
      ctx.fill();
      ell(10, -len + 8, R * 1.1, R * 0.95, 'rgba(0,0,0,0.22)');
    }

    if (cat.fluffy) drawArmTufts(cat, aw, len, R);

    // arm
    roundRectPath(ctx, -aw / 2, -len, aw, len + 80, aw / 2);
    ctx.fillStyle = cat.arm;
    ctx.fill();
    ctx.save();
    ctx.clip();
    drawArmPattern(cat, aw, len, R);
    ctx.restore();
    roundRectPath(ctx, -aw / 2, -len, aw, len + 80, aw / 2);
    ctx.strokeStyle = cat.outline;
    ctx.lineWidth = 3;
    ctx.stroke();

    // claws come out when the paw is swatting
    const toes = [[-0.62, -0.55], [-0.22, -0.8], [0.22, -0.8], [0.62, -0.55]];
    const claw = Math.max(0, (ext - 0.35) / 0.65);
    if (claw > 0) {
      ctx.fillStyle = '#fffaf0';
      ctx.strokeStyle = 'rgba(0,0,0,0.45)';
      ctx.lineWidth = 1;
      for (const [tx, ty] of toes) {
        const cx = tx * R, cy = -len + ty * R - R * 0.22;
        const l = 13 * claw;
        ctx.beginPath();
        ctx.moveTo(cx - 3.5, cy);
        ctx.quadraticCurveTo(cx + 1, cy - l * 0.7, cx + tx * 4, cy - l);
        ctx.lineTo(cx + 3.5, cy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }

    // fluffy cats get tufts of fur poking out around the paw
    if (cat.fluffy) {
      ctx.fillStyle = cat.paw;
      ctx.strokeStyle = cat.outline;
      ctx.lineWidth = 1.5;
      for (const a of [-0.15, 0.25, 0.65, Math.PI - 0.65, Math.PI - 0.25, Math.PI + 0.15]) {
        const ex = Math.cos(a) * R * 1.05, ey = -len + Math.sin(a) * R * 0.92;
        const ox = Math.cos(a) * 8, oy = Math.sin(a) * 8;
        ctx.beginPath();
        ctx.moveTo(ex - oy * 0.5, ey + ox * 0.5);
        ctx.lineTo(ex + ox, ey + oy);
        ctx.lineTo(ex + oy * 0.5, ey - ox * 0.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }

    // paw and toes
    const pawColor = cat.paw;
    ell(0, -len, R * 1.05, R * 0.92, pawColor, cat.outline, 3);
    for (const [tx, ty] of toes) ell(tx * R, -len + ty * R, R * 0.31, R * 0.28, pawColor, cat.outline, 2.5);
    ell(0, -len + R * 0.15, R * 0.75, R * 0.55, pawColor);
    if (cat.pattern === 'tortie') {
      // a couple of patches on the paw itself
      ell(-R * 0.35, -len + R * 0.2, R * 0.38, R * 0.26, cat.blotches[0]);
      ell(R * 0.45, -len - R * 0.15, R * 0.2, R * 0.16, cat.blotches[2]);
      ell(R * 0.22, -len - R * 0.72, R * 0.2, R * 0.16, cat.blotches[0]);
    }
    if (cat.pattern === 'swirl' && !cat.mittens) {
      // faint tabby ticking on the top of the paw
      ctx.strokeStyle = cat.swirl;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      for (const dx of [-0.3, 0, 0.3]) {
        ctx.beginPath();
        ctx.moveTo(dx * R, -len + R * 0.45);
        ctx.lineTo(dx * R * 1.15, -len + R * 0.05);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
  }

  function drawPaw(p) {
    const tip = pawTip(p);
    const dx = tip.x - p.baseX, dy = tip.y - p.baseY;
    ctx.save();
    ctx.translate(p.baseX, p.baseY);
    ctx.rotate(Math.atan2(dx, -dy));
    ctx.scale(S, S);
    drawLimb(CATS[catIndex], Math.hypot(dx, dy) / S, p.r / S, p.ext, true);
    ctx.restore();

    // golden glow around the paws while the brass knuckles are on
    if (immuneT > 0 && state === 'play') {
      const fade = immuneT < 1.5 && !reduceMotion ? 0.6 + 0.4 * Math.sin(clock * 7) : 1; // gently pulses when about to run out (about 1 a second)
      ctx.save();
      ctx.globalAlpha = 0.85 * fade;
      ell(tip.x, tip.y - 4 * S, p.r * 1.35, p.r * 1.2, null, '#ffd166', 5 * S);
      ctx.globalAlpha = 0.25 * fade;
      ell(tip.x, tip.y - 4 * S, p.r * 1.35, p.r * 1.2, '#ffd166');
      ctx.restore();
    }

    // key badge under each paw (keyboards only: on touch screens the countdown explains tapping)
    if (isTouch) return;
    const br = 22 * Math.max(0.8, S);
    const bx = Math.min(W - br - 8, Math.max(br + 8, p.tipX0 + p.side * 92 * S)); // stay on screen
    const by = H - 46 * S;
    const lit = p.flash > 0;
    ell(bx, by + 3, br, br, 'rgba(0,0,0,0.3)');
    ell(bx, by, br, br, lit ? '#ffe066' : '#fff6e6', OUTLINE, 3);
    ctx.save();
    ctx.font = `bold ${br * 1.15}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = OUTLINE;
    ctx.fillText(p.label, bx, by + 1);
    ctx.restore();
  }

  // ---------- Drawing: HUD ----------
  function pawPrint(x, y, s, fill) {
    ell(x, y + 3 * s, 7 * s, 6 * s, fill);
    ell(x - 7 * s, y - 4 * s, 2.8 * s, 3.2 * s, fill);
    ell(x - 2.5 * s, y - 8 * s, 2.8 * s, 3.2 * s, fill);
    ell(x + 2.5 * s, y - 8 * s, 2.8 * s, 3.2 * s, fill);
    ell(x + 7 * s, y - 4 * s, 2.8 * s, 3.2 * s, fill);
  }

  function drawHUD() {
    ctx.save();
    ctx.translate(0, safe.t); // below the notch
    const right = W - 76 - safe.r; // leaves room for the gear
    const hs = Math.max(0.7, Math.min(1.25, W / 900));
    text(String(score), W / 2, 40 * hs, 44 * hs, '#ffffff');
    if (combo >= 2) {
      const mult = comboMult();
      text(`${combo} in a row${mult > 1 ? '  ×' + mult : ''}`, W / 2, 80 * hs, 20 * hs, mult > 1 ? '#ffe066' : '#ffe9c7');
    }
    const d = DIFFS[diff];
    if (d.timer) {
      // Easy: a countdown instead of lives
      const secs = Math.ceil(timeLeft);
      const clockStr = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
      text(clockStr, safe.l + 18 * hs, 34 * hs, 30 * hs, secs <= 10 ? '#ff8a7a' : '#ffffff', 'left');
      text('time left', safe.l + 18 * hs, 62 * hs, 14 * hs, '#ffe9c7', 'left');
    } else {
      const ps = 1.25 * hs;
      if (W >= 640) {
        // nine lives, shown as paw prints
        for (let i = 0; i < MAX_LIVES; i++) {
          const x = safe.l + 26 * hs + i * 24 * ps;
          pawPrint(x + 1.5, 32 * hs + 2, ps, 'rgba(0,0,0,0.35)');
          pawPrint(x, 32 * hs, ps, i < lives ? '#ffd9e1' : 'rgba(255,255,255,0.18)');
        }
      } else {
        // narrow screens: one paw print and a number, so it never runs into the score
        pawPrint(safe.l + 30 * hs + 1.5, 32 * hs + 2, ps * 1.3, 'rgba(0,0,0,0.35)');
        pawPrint(safe.l + 30 * hs, 32 * hs, ps * 1.3, '#ffd9e1');
        text(`×${lives}`, safe.l + 46 * hs, 34 * hs, 26 * hs, '#ffffff', 'left');
      }
      text('lives', safe.l + 18 * hs, 62 * hs, 14 * hs, '#ffe9c7', 'left');
    }
    text(`best ${best}`, right, 32 * hs, 18 * hs, '#ffe9c7', 'right');
    text(`${CATS[catIndex].name} · ${d.name}`, right, 58 * hs, 15 * hs, d.color, 'right');

    // brass knuckles countdown
    if (immuneT > 0 && state === 'play') {
      const bw = 200 * hs, bh = 12 * hs, bx = W / 2 - bw / 2, by = 112 * hs;
      text(`Bee-proof! ${immuneT.toFixed(1)}s`, W / 2, by - 14 * hs, 18 * hs, '#ffd166');
      roundRectPath(ctx, bx, by, bw, bh, bh / 2);
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fill();
      roundRectPath(ctx, bx, by, Math.max(bh, bw * (immuneT / IMMUNE_T)), bh, bh / 2);
      ctx.fillStyle = '#ffd166';
      ctx.fill();
    }
    ctx.restore();
  }

  function draw() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.save();
    if (shake > 0) {
      const m = 10 * S * (shake / 0.35);
      ctx.translate(rand(-m, m), rand(-m, m));
    }
    ctx.drawImage(bg, 0, 0, W, H);
    for (const o of objs) drawObject(o);
    for (const p of paws) drawPaw(p);
    for (const pt of particles) {
      ctx.globalAlpha = 1 - pt.life / pt.max;
      ell(pt.x, pt.y, pt.size, pt.size, pt.color);
    }
    ctx.globalAlpha = 1;
    for (const f of floaters) {
      text(f.str, f.x, f.y, f.size * Math.max(0.7, S), f.color, 'center', 1 - f.life / f.max);
    }
    ctx.restore();

    if (state === 'play' || state === 'over') drawHUD();
    if (state === 'play') drawCountdown();
  }

  // 3-2-1-Go before each game, with a reminder of the controls.
  function drawCountdown() {
    const hs = Math.max(0.7, Math.min(1.25, W / 900));
    const cy = (laneTop + laneBot) / 2;
    if (countdown > 0) {
      const n = Math.ceil(countdown / (COUNTDOWN_T / 3));
      const frac = (countdown / (COUNTDOWN_T / 3)) % 1;
      const size = (reduceMotion ? 110 : 90 + 40 * frac) * hs;
      text(String(Math.min(3, n)), W / 2, cy, size, '#ffd166');
      if (isTouch) text('Tap left or right to swat', W / 2, cy + 90 * hs, 22 * hs, '#ffffff');
      else if (W < 640) {
        text('1 or ←  left paw', W / 2, cy + 86 * hs, 22 * hs, '#ffffff');
        text('0 or →  right paw', W / 2, cy + 116 * hs, 22 * hs, '#ffffff');
      } else text('1 or ←  left paw     ·     0 or →  right paw', W / 2, cy + 90 * hs, 22 * hs, '#ffffff');
    } else if (gameTime < 0.7) {
      text('Go!', W / 2, cy, 110 * hs, '#8fe08a', 'center', 1 - gameTime / 0.7);
    }
  }

  // ---------- Screens and menus (HTML on top of the game picture) ----------
  const $ = (id) => document.getElementById(id);
  const screens = {
    loading: $('loading'), landing: $('landing'), newgame: $('newgame'), gear: $('gear'), menu: $('menu'), help: $('help'), install: $('install'),
    confirm: $('confirm'), paused: $('paused'), over: $('gameover'),
  };
  const MODALS = [screens.newgame, screens.menu, screens.help, screens.install, screens.confirm, screens.paused, screens.over];
  const show = (el, on) => el.classList.toggle('hidden', !on);

  // Screen-reader announcements. "urgent" ones interrupt (lives lost, game over).
  let announceTimer = null;
  function announce(msg, urgent) {
    const el = $(urgent ? 'announcer-urgent' : 'announcer');
    el.textContent = '';
    clearTimeout(announceTimer);
    announceTimer = setTimeout(() => { el.textContent = msg; }, 60);
  }

  // ----- dialogs: one stack, focus moves in, background goes inert, focus returns on close -----
  const modalStack = [];
  function syncModals() {
    const top = modalStack.length ? modalStack[modalStack.length - 1].el : null;
    // The game freezes while the menu, help or "are you sure?" is open.
    menuOpen = modalStack.some((m) => m.el === screens.menu || m.el === screens.help || m.el === screens.confirm);
    // The gear stays usable over the paused and game-over screens, so the menu is always reachable.
    const gearFree = !top || top === screens.paused || top === screens.over;
    screens.gear.inert = !gearFree;
    canvas.inert = !!top;
    screens.landing.inert = !!top;
    for (const m of MODALS) m.inert = !!top && m !== top;
    screens.gear.setAttribute('aria-expanded', String(modalStack.some((m) => m.el === screens.menu)));
  }
  function openModal(el, focusEl) {
    if (modalStack.some((m) => m.el === el)) return;
    modalStack.push({ el, returnTo: document.activeElement });
    show(el, true);
    syncModals();
    (focusEl || el.querySelector('button:not([disabled])')).focus();
  }
  function closeModal(el) {
    const i = modalStack.findIndex((m) => m.el === el);
    show(el, false);
    if (i < 0) return;
    const [m] = modalStack.splice(i, 1);
    syncModals();
    const back = m.returnTo;
    if (back && back !== document.body && document.contains(back) && !back.closest('.hidden') && !back.closest('[inert]')) back.focus();
    else if (modalStack.length) modalStack[modalStack.length - 1].el.querySelector('button:not([disabled])').focus();
    else if (state === 'play') canvas.focus();
  }
  function closeAllModals() {
    while (modalStack.length) { show(modalStack.pop().el, false); }
    for (const m of MODALS) show(m, false);
    syncModals();
  }
  const isOpen = (el) => modalStack.some((m) => m.el === el);
  const topModal = () => (modalStack.length ? modalStack[modalStack.length - 1].el : null);

  // ----- small pictures for the cat cards and the how-to-play legend -----
  function withCanvas(cv, drawFn) {
    const r = Math.min(window.devicePixelRatio || 1, 2);
    const w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) return;
    cv.width = Math.round(w * r);
    cv.height = Math.round(h * r);
    const c = cv.getContext('2d');
    const saved = ctx;
    ctx = c;
    c.setTransform(r, 0, 0, r, 0, 0);
    c.clearRect(0, 0, w, h);
    try { drawFn(c, w, h); } finally { ctx = saved; }
  }

  function renderPawPreview(cv, cat, ext) {
    withCanvas(cv, (c, w, h) => {
      const pr = h / 150;
      c.translate(w / 2, h);
      c.scale(pr, pr);
      drawLimb(cat, 84, 46, ext, false);
    });
  }

  function renderObjPreview(cv, type) {
    withCanvas(cv, (c, w, h) => {
      const def = TYPES[type];
      const k = Math.min(w / 100, h / 64);
      c.translate(w / 2 + (type === 'mouse' ? 6 * k : 0), h / 2);
      c.scale(k, k);
      DRAWERS[type]({ type, def, t: 1.1, x: 0, r: def.r, color: def.colors ? def.colors[0] : null });
    });
  }

  function renderAllPreviews() {
    document.querySelectorAll('[data-cat]').forEach((el) => {
      renderPawPreview(el.querySelector('canvas'), CATS[+el.dataset.cat], el.matches(':hover') ? 1 : 0);
    });
  }

  function buildCatPickers() {
    const grid = $('cat-grid');
    CATS.forEach((cat, i) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'cat-card';
      card.dataset.cat = i;
      card.setAttribute('aria-label', `${cat.name}: ${cat.desc}`);
      card.innerHTML = `<span class="cat-num" aria-hidden="true">${i + 1}</span><canvas aria-hidden="true"></canvas><span class="cat-name">${cat.name}</span><span class="cat-desc">${cat.desc}</span>`;
      grid.appendChild(card);

      for (const el of [card]) {
        const cv = el.querySelector('canvas');
        // claws come out on hover and on keyboard focus alike
        el.addEventListener('mouseenter', () => renderPawPreview(cv, cat, 1));
        el.addEventListener('mouseleave', () => renderPawPreview(cv, cat, 0));
        el.addEventListener('focus', () => renderPawPreview(cv, cat, 1));
        el.addEventListener('blur', () => renderPawPreview(cv, cat, 0));
        el.addEventListener('click', () => {
          wakeAudio();
          setCat(i);
          sfx.catch(4);
          announce(`${cat.name} selected.`);
        });
      }
    });

    document.querySelectorAll('[data-diff]').forEach((el) => {
      el.addEventListener('click', () => {
        wakeAudio();
        requestDiff(el.dataset.diff);
        sfx.catch(2);
      });
    });
  }

  function buildLegend() {
    const groups = {
      'legend-catch': [['mouse', 'Mouse', '10 points'], ['yarn', 'Yarn ball', '5 points'], ['butterfly', 'Butterfly', '15 points'], ['fly', 'Fly', '25 points, fast!']],
      'legend-avoid': [['bee', 'Bee', 'Costs a life (Medium, Hard)']],
      'legend-help': [['knuckles', 'Brass knuckles', '5 seconds bee-proof'], ['snack', 'Snack', '+1 life']],
    };
    for (const id in groups) {
      for (const [type, name, note] of groups[id]) {
        const item = document.createElement('div');
        item.className = 'legend-item' + (type === 'bee' ? ' bad' : TYPES[type].pickup ? ' good' : '');
        item.innerHTML = `<canvas aria-hidden="true"></canvas><span>${name}<small>${note}</small></span>`;
        item.dataset.type = type;
        $(id).appendChild(item);
      }
    }
  }
  function renderLegend() {
    document.querySelectorAll('.legend-item').forEach((el) => renderObjPreview(el.querySelector('canvas'), el.dataset.type));
  }

  function setCat(i) {
    catIndex = i;
    refreshUI();
  }

  function applyDiff(key) {
    diff = key;
    localStorage.setItem('keecatch-diff', diff);
    best = loadBest(diff);
    refreshUI();
  }

  function requestDiff(key) {
    if (key === diff) { refreshUI(); return; }
    applyDiff(key);
    announce(`${DIFFS[key].name} selected. ${DIFFS[key].lines.join(' ')}`);
  }

  let confirmAction = null;
  function askConfirm(title, message, okLabel, action) {
    $('confirm-title').textContent = title;
    $('confirm-text').textContent = message;
    $('confirm-ok').textContent = okLabel;
    confirmAction = action;
    openModal(screens.confirm, $('confirm-cancel')); // the safe choice has focus
  }

  function setReduceMotion(on) {
    reduceMotion = on;
    localStorage.setItem('keecatch-motion', on ? 'reduce' : 'full');
    document.body.classList.toggle('reduce-motion', on);
    if (on) shake = 0;
  }

  function refreshUI() {
    document.querySelectorAll('[data-cat]').forEach((el) => {
      const on = +el.dataset.cat === catIndex;
      el.classList.toggle('selected', on);
      el.setAttribute('aria-pressed', String(on));
    });
    document.querySelectorAll('[data-diff]').forEach((el) => {
      const on = el.dataset.diff === diff;
      el.classList.toggle('selected', on);
      el.setAttribute('aria-pressed', String(on));
    });
    $('diff-desc').textContent = DIFFS[diff].lines.join(' ');
    $('landing-best').textContent = best > 0 ? `Your best on ${DIFFS[diff].name}: ${best}` : '';
    $('play-cat').textContent = CATS[catIndex].name;
    $('btn-music').setAttribute('aria-checked', String(musicOn));
    $('btn-sfx').setAttribute('aria-checked', String(sfxOn));
    $('btn-motion').setAttribute('aria-checked', String(reduceMotion));
    // In a game the menu is just music, sound effects and Exit game. The rest lives on the home page.
    const inGame = state === 'play' || state === 'over';
    show($('btn-home'), inGame);
    show($('menu-home-only'), !inGame);
  }

  // ----- moving between screens -----
  function goLanding(openPicker) {
    state = 'landing';
    paused = false;
    objs = [];
    floaters = [];
    spawnT = 0.3;
    closeAllModals();
    show(canvas, false); // the home page is its own page; the game area only shows during a game
    show(screens.landing, true);
    show(screens.gear, false); // the title screen has its own Settings button
    screens.landing.scrollTop = 0;
    refreshUI();
    if (openPicker === true) openNewGame();
    else $('btn-start').focus();
  }

  function openNewGame() {
    catIndex = 0; // always start on Paxton
    openModal(screens.newgame, $('btn-play'));
    screens.newgame.scrollTop = 0;
    refreshUI();
    requestAnimationFrame(renderAllPreviews);
  }

  function play() {
    wakeAudio();
    closeAllModals();
    show(screens.landing, false);
    show(screens.gear, true);
    show(canvas, true);
    if (W !== window.innerWidth || H !== window.innerHeight) resize(); // phones can settle their size late
    startGame();
    refreshUI();
    canvas.focus();
  }

  function openMenu() {
    if (state === 'loading') return;
    openModal(screens.menu, $('menu-close'));
    refreshUI();
    requestAnimationFrame(renderAllPreviews);
  }
  function closeMenu() { closeModal(screens.menu); }

  function openHelp() {
    openModal(screens.help, $('help-close'));
    requestAnimationFrame(renderLegend);
  }

  function setPaused(on) {
    if (state !== 'play' || paused === on) return;
    paused = on;
    if (on) { openModal(screens.paused, $('btn-resume')); announce('Game paused.'); }
    else { closeModal(screens.paused); announce('Game resumed.'); }
    refreshUI();
  }

  function showGameOver() {
    const timesUp = DIFFS[diff].timer && lives > 0;
    const free = !DIFFS[diff].escapeHurts;
    $('over-title').textContent = timesUp ? "Time's up!" : 'Game over';
    $('over-score').textContent = score;
    $('over-best').textContent = newBest ? `New best on ${DIFFS[diff].name}!` : `Best on ${DIFFS[diff].name}: ${best}`;
    $('over-best').classList.toggle('new-best', newBest);
    const items = [
      `Caught <strong>${stats.caught}</strong>`,
      `Got away <strong>${stats.escaped}</strong>${free ? ' (free)' : ''}`,
    ];
    if (DIFFS[diff].bees) items.push(`Bee stings <strong>${stats.stings}</strong>`);
    items.push(`Best streak <strong>${bestCombo}</strong>`);
    $('over-stats').innerHTML = items.map((t) => `<li>${t}</li>`).join('');
    // "Play again" waits a moment so a last swat doesn't skip this screen by accident
    const again = $('btn-again');
    again.disabled = true;
    closeModal(screens.paused);
    openModal(screens.over, $('btn-change'));
    refreshUI();
    setTimeout(() => {
      again.disabled = false;
      if (state === 'over' && topModal() === screens.over) again.focus();
    }, 800);
  }

  // ----- buttons -----
  screens.gear.addEventListener('click', () => { wakeAudio(); isOpen(screens.menu) ? closeMenu() : openMenu(); });
  $('menu-close').addEventListener('click', closeMenu);
  for (const m of [screens.menu, screens.help, screens.install, screens.newgame]) {
    m.addEventListener('click', (e) => { if (e.target === m) closeModal(m); }); // click outside the card closes it
  }
  $('btn-resume').addEventListener('click', () => setPaused(false));
  $('btn-music').addEventListener('click', () => { wakeAudio(); setMusic(!musicOn); refreshUI(); });
  $('btn-sfx').addEventListener('click', () => { wakeAudio(); setSfx(!sfxOn); refreshUI(); sfx.catch(3); });
  $('btn-motion').addEventListener('click', () => { setReduceMotion(!reduceMotion); refreshUI(); });
  $('btn-home').addEventListener('click', () => {
    if (state === 'play') askConfirm('Exit this game?', "You'll go back to the home page. Your score so far won't be saved.", 'Exit game', goLanding);
    else goLanding();
  });
  $('confirm-cancel').addEventListener('click', () => closeModal(screens.confirm));
  $('confirm-ok').addEventListener('click', () => {
    const action = confirmAction;
    confirmAction = null;
    closeModal(screens.confirm);
    if (action) action();
  });
  document.querySelectorAll('[data-open-help]').forEach((b) => b.addEventListener('click', openHelp));
  $('help-close').addEventListener('click', () => closeModal(screens.help));
  $('help-done').addEventListener('click', () => closeModal(screens.help));
  $('btn-play').addEventListener('click', play);
  $('btn-again').addEventListener('click', play);
  $('btn-change').addEventListener('click', () => goLanding(true));
  $('btn-start').addEventListener('click', () => { wakeAudio(); sfx.catch(3); openNewGame(); });
  $('btn-settings').addEventListener('click', () => { wakeAudio(); openMenu(); });
  $('newgame-close').addEventListener('click', () => closeModal(screens.newgame));
  screens.landing.addEventListener('pointerdown', wakeAudio);

  // ----- installing as an app -----
  const ua = navigator.userAgent;
  const isApple = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1); // iPads say they are Macs
  const installed = navigator.standalone === true || window.matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches;
  let installPrompt = null; // Android and desktop Chrome hand us a one-tap install; iPhones need the steps
  const offerInstall = (on) => show($('btn-install'), on && !installed);
  offerInstall(isTouch);
  show($('install-ios'), isApple);
  show($('install-other'), !isApple);
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installPrompt = e;
    offerInstall(true);
  });
  window.addEventListener('appinstalled', () => { installPrompt = null; offerInstall(false); });
  $('btn-install').addEventListener('click', () => {
    if (!installPrompt) { openModal(screens.install, $('install-close')); return; }
    installPrompt.prompt();
    installPrompt = null; // each one works only once
  });
  $('install-close').addEventListener('click', () => closeModal(screens.install));
  $('install-done').addEventListener('click', () => closeModal(screens.install));
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => {}); // the game still works without it
  }

  // ----- keyboard -----
  function digitOf(e) {
    const m = /^(Digit|Numpad)(\d)$/.exec(e.code || '');
    if (m) return Number(m[2]);
    return /^\d$/.test(e.key) ? Number(e.key) : -1;
  }
  const onButton = () => document.activeElement && document.activeElement.tagName === 'BUTTON';

  window.addEventListener('keydown', (e) => {
    if (state === 'loading') return;
    if (e.repeat) return;
    wakeAudio();

    // Esc closes the top dialog, or opens the menu
    if (e.key === 'Escape') {
      e.preventDefault();
      const top = topModal();
      if (top === screens.confirm || top === screens.help || top === screens.install || top === screens.menu || top === screens.newgame) closeModal(top);
      else if (state !== 'landing') openMenu();
      return;
    }
    if (menuOpen || isOpen(screens.install)) return;
    const n = digitOf(e);

    if (state === 'landing') {
      if ((e.key === 'Enter' || e.key === ' ') && !onButton()) {
        e.preventDefault();
        if (isOpen(screens.newgame)) play(); else openNewGame();
      }
      return;
    }
    if (state === 'over') {
      if ((n === 1 || n === 0 || (e.key === 'Enter' && !onButton())) && !$('btn-again').disabled) { e.preventDefault(); play(); }
      return;
    }
    if (state === 'play') {
      if (paused) return;
      if (n === 1 || e.key === 'ArrowLeft') { swat(paws[0]); e.preventDefault(); }
      else if (n === 0 || e.key === 'ArrowRight') { swat(paws[1]); e.preventDefault(); }
    }
  });

  // ----- touch / mouse on the game itself: left half = left paw, right half = right paw -----
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    wakeAudio();
    if (state === 'play' && !paused && !menuOpen) swat(paws[e.clientX < W / 2 ? 0 : 1]);
  });

  // Pause automatically when the player switches away.
  window.addEventListener('blur', () => { if (state === 'play' && !menuOpen) setPaused(true); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'play' && !menuOpen) setPaused(true); });
  window.addEventListener('resize', () => { resize(); renderAllPreviews(); if (isOpen(screens.help)) renderLegend(); });

  // ----- loading screen (short, and any click or key skips it) -----
  function runLoading() {
    const fill = $('load-fill');
    const ball = $('load-ball');
    const tip = $('load-tip');
    const pct = $('load-pct');
    const bar = $('load-bar');
    const tips = ['Waking up the kitties…', 'Untangling the yarn…', 'Sharpening claws…', 'Ready, set, pounce!'];
    const DURATION = 1400;
    const t0 = performance.now();
    document.body.classList.toggle('reduce-motion', reduceMotion);
    buildCatPickers();
    buildLegend();
    let lastTip = -1;
    let done = false;
    function finish() {
      if (done) return;
      done = true;
      window.removeEventListener('keydown', skip, true);
      screens.loading.removeEventListener('pointerdown', skip);
      screens.loading.classList.add('fade-out');
      goLanding();
      setTimeout(() => show(screens.loading, false), 600);
    }
    function skip(e) { e.stopPropagation(); wakeAudio(); finish(); }
    window.addEventListener('keydown', skip, true);
    screens.loading.addEventListener('pointerdown', skip);
    function step(now) {
      if (done) return;
      const p = Math.min(1, (now - t0) / DURATION);
      const shown = 1 - Math.pow(1 - p, 2.2); // quick start, gentle finish
      fill.style.width = (shown * 100).toFixed(1) + '%';
      ball.style.left = (shown * 100).toFixed(1) + '%';
      pct.textContent = Math.round(shown * 100) + '%';
      bar.setAttribute('aria-valuenow', String(Math.round(shown * 100)));
      const ti = Math.min(tips.length - 1, Math.floor(p * tips.length));
      if (ti !== lastTip) { tip.textContent = tips[ti]; lastTip = ti; }
      if (p < 1) requestAnimationFrame(step);
      else finish();
    }
    requestAnimationFrame(step);
  }

  // ---------- Go ----------
  resize();
  runLoading();
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    update(dt);
    if (state === 'play' || state === 'over') draw(); // nothing to draw behind the loading screen or home page
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
