'use strict';
// Kee-Catch: a casual top-down game. You are a cat looking down at your own paws.
// Press 1 to swat with the left paw and 0 to swat with the right paw.

(() => {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');

  // ---------- Look ----------
  const FUR = '#e39b52';
  const FUR_DARK = '#c07432';
  const FUR_LIGHT = '#f6c58f';
  const OUTLINE = '#6b3a17';
  const FONT = '"Arial Rounded MT Bold", "Trebuchet MS", system-ui, sans-serif';

  // ---------- Tuning ----------
  const MAX_LIVES = 9;
  const OUT_T = 0.08;   // seconds for a paw to swing out
  const HOLD_T = 0.09;  // seconds it stays out
  const BACK_T = 0.16;  // seconds to pull back in

  // What can cross the floor. pts = points, r = size, speed = pixels/second at normal size.
  const TYPES = {
    mouse:     { pts: 10, r: 30, speed: [150, 230] },
    yarn:      { pts: 5,  r: 27, speed: [110, 170], colors: ['#e0505a', '#5b8fd6', '#9b6bd1', '#3fae7a', '#f0a830'] },
    butterfly: { pts: 15, r: 24, speed: [90, 140],  colors: ['#4fb3e8', '#f27ab0', '#f5b83d', '#8ad04f'] },
    fly:       { pts: 25, r: 15, speed: [250, 340] },
    bee:       { pts: 0,  r: 24, speed: [130, 190], bad: true },
  };

  // ---------- State ----------
  let W = 0, H = 0, S = 1, DPR = 1;
  let laneTop = 0, laneBot = 0;
  let state = 'title';           // title | play | over
  let paused = false;
  let score = 0, lives = MAX_LIVES, combo = 0, bestCombo = 0;
  let best = Number(localStorage.getItem('keecatch-best') || 0);
  let newBest = false;
  let gameTime = 0, clock = 0, spawnT = 0, overT = 0, shake = 0;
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

  // ---------- Sound (tiny synth, no files needed) ----------
  let actx = null, muted = false;
  function wakeAudio() {
    if (!actx) {
      try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { actx = null; }
    }
    if (actx && actx.state === 'suspended') actx.resume();
  }
  function tone(f1, f2, dur, type = 'sine', vol = 0.12, delay = 0) {
    if (!actx || muted) return;
    const t0 = actx.currentTime + delay;
    const o = actx.createOscillator();
    const g = actx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f1, t0);
    o.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(g).connect(actx.destination);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  }
  const sfx = {
    swat: () => tone(480, 170, 0.08, 'triangle', 0.07),
    catch: (n) => { const f = 520 * Math.pow(1.06, Math.min(n, 14)); tone(f, f * 1.5, 0.12, 'square', 0.06); },
    sting: () => { tone(260, 120, 0.35, 'sawtooth', 0.1); tone(180, 90, 0.35, 'square', 0.05, 0.05); },
    escape: () => tone(330, 150, 0.25, 'sine', 0.1),
    start: () => { tone(523, 523, 0.1, 'square', 0.05); tone(784, 784, 0.16, 'square', 0.05, 0.1); },
    over: () => { tone(440, 220, 0.3, 'triangle', 0.1); tone(330, 165, 0.4, 'triangle', 0.1, 0.3); tone(220, 110, 0.6, 'triangle', 0.1, 0.7); },
  };

  // ---------- Layout ----------
  const bg = document.createElement('canvas');

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    S = Math.max(0.5, Math.min(W / 900, H / 720, 1.4));

    for (const p of paws) {
      p.baseX = W / 2 + p.side * 250 * S;  // shoulder, just below the screen
      p.baseY = H + 70 * S;
      p.tipX0 = W / 2 + p.side * 175 * S;  // paw tucked in
      p.tipY0 = H - 120 * S;
      p.tipX1 = W / 2 + p.side * 135 * S;  // paw fully out
      p.tipY1 = H - 400 * S;
      p.r = 46 * S;
    }
    // Things cross the floor in this band: out of reach of a tucked paw, in reach of a swat.
    laneTop = H - 455 * S;
    laneBot = H - 345 * S;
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

    // Round braided rug under the action
    const cx = W / 2, cy = (laneTop + laneBot) / 2 + 40 * S;
    const rx = Math.min(W * 0.47, 430 * S), ry = rx * 0.62;
    const rings = ['#35627f', '#e8d9b5', '#c95b4a', '#e8d9b5', '#35627f', '#d9a441', '#e8d9b5', '#c95b4a'];
    b.fillStyle = 'rgba(0,0,0,0.2)';
    b.beginPath(); b.ellipse(cx + 6 * S, cy + 10 * S, rx, ry, 0, 0, Math.PI * 2); b.fill();
    rings.forEach((col, i) => {
      const f = 1 - i / rings.length;
      b.fillStyle = col;
      b.beginPath(); b.ellipse(cx, cy, rx * f, ry * f, 0, 0, Math.PI * 2); b.fill();
      b.strokeStyle = 'rgba(0,0,0,0.12)';
      b.lineWidth = 2;
      b.setLineDash([6 * S, 5 * S]);
      b.stroke();
      b.setLineDash([]);
    });

    // Soft vignette
    const g = b.createRadialGradient(W / 2, H * 0.55, Math.min(W, H) * 0.3, W / 2, H * 0.55, Math.max(W, H) * 0.8);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(25,12,3,0.55)');
    b.fillStyle = g;
    b.fillRect(0, 0, W, H);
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
    spawnT = 0.6;
    objs = [];
    particles = [];
    floaters = [];
    sfx.start();
  }

  function endGame() {
    state = 'over';
    overT = 0;
    if (score > best) {
      best = score;
      newBest = true;
      localStorage.setItem('keecatch-best', String(best));
    }
    sfx.over();
  }

  // Gets harder over time: more things, faster, and more bees.
  function spawnInterval() { return Math.max(0.5, 1.45 - gameTime * 0.012); }
  function speedMul() { return Math.min(1.9, 1 + gameTime / 80); }

  function pickType() {
    const t = gameTime;
    const weights = {
      mouse: 4,
      yarn: t < 30 ? 4 : 2.5,
      butterfly: t < 8 ? 0.6 : 2,
      fly: t < 20 ? 0 : 1.4,
      bee: t < 10 ? 0 : Math.min(3, 1 + t / 30),
    };
    if (state !== 'play') weights.bee = 0.8; // show a bee on the title screen too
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
    });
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

  function loseLife() {
    lives -= 1;
    combo = 0;
    if (lives <= 0) { lives = 0; endGame(); }
  }

  function caught(o) {
    if (o.def.bad) {
      shake = 0.35;
      burst(o.x, o.y, ['#f6c445', '#222', '#ff6b6b'], 18, 300);
      floater('OUCH!', o.x, o.y - 30 * S, '#ff7a7a', 40);
      sfx.sting();
      loseLife();
      return;
    }
    combo += 1;
    bestCombo = Math.max(bestCombo, combo);
    const mult = comboMult();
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
    if (paused) return;

    if (state === 'over') overT += dt;

    // Spawning: real game while playing, a gentle parade on the title screen.
    spawnT -= dt;
    if (spawnT <= 0) {
      if (state === 'play') {
        spawn();
        if (gameTime > 25 && Math.random() < 0.25) spawn();
        spawnT = spawnInterval();
      } else if (state === 'title') {
        spawn();
        spawnT = 1.6;
      } else {
        spawnT = 1;
      }
    }
    if (state === 'play') gameTime += dt;

    for (const o of objs) {
      o.t += dt;
      o.x += o.vx * dt;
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
      if (state === 'play' && !o.def.bad) {
        const ex = o.dir > 0 ? W - 70 * S : 70 * S;
        floater('got away!', ex, o.y, '#ffb3a1', 26);
        shake = Math.max(shake, 0.15);
        sfx.escape();
        loseLife();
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

  const DRAWERS = { mouse: drawMouse, yarn: drawYarn, butterfly: drawButterfly, fly: drawFly, bee: drawBee };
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
  }

  // ---------- Drawing: the paws ----------
  function drawPaw(p) {
    const tip = pawTip(p);
    const dx = tip.x - p.baseX, dy = tip.y - p.baseY;
    const len = Math.hypot(dx, dy) / S;
    const R = p.r / S;
    const aw = R * 1.55;

    ctx.save();
    ctx.translate(p.baseX, p.baseY);
    ctx.rotate(Math.atan2(dx, -dy));
    ctx.scale(S, S);

    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    roundRectPath(ctx, -aw / 2 + 10, -len + 4, aw, len + 80, aw / 2);
    ctx.fill();
    ell(10, -len + 8, R * 1.1, R * 0.95, 'rgba(0,0,0,0.22)');

    // arm
    roundRectPath(ctx, -aw / 2, -len, aw, len + 80, aw / 2);
    ctx.fillStyle = FUR;
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = FUR_DARK;
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    for (let y = -len + R * 1.3; y < 80; y += 40) {
      ctx.beginPath();
      ctx.moveTo(-aw / 2 - 4, y + 8);
      ctx.quadraticCurveTo(0, y - 8, aw / 2 + 4, y + 8);
      ctx.stroke();
    }
    ctx.restore();
    roundRectPath(ctx, -aw / 2, -len, aw, len + 80, aw / 2);
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 3;
    ctx.stroke();

    // claws come out when the paw is swatting
    const toes = [[-0.62, -0.55], [-0.22, -0.8], [0.22, -0.8], [0.62, -0.55]];
    const claw = Math.max(0, (p.ext - 0.35) / 0.65);
    if (claw > 0) {
      ctx.fillStyle = '#fffaf0';
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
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

    // paw and toes
    ell(0, -len, R * 1.05, R * 0.92, FUR_LIGHT, OUTLINE, 3);
    for (const [tx, ty] of toes) ell(tx * R, -len + ty * R, R * 0.31, R * 0.28, FUR_LIGHT, OUTLINE, 2.5);
    ell(0, -len + R * 0.15, R * 0.75, R * 0.55, FUR_LIGHT);
    ctx.restore();

    // key badge under each paw
    const bx = p.tipX0 + p.side * 92 * S;
    const by = H - 46 * S;
    const br = 22 * Math.max(0.8, S);
    const lit = p.flash > 0;
    ell(bx, by + 3, br, br, 'rgba(0,0,0,0.3)');
    ell(bx, by, br, br, lit ? '#ffe066' : '#fff6e6', OUTLINE, 3);
    ctx.save();
    ctx.font = `bold ${br * 1.15}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = OUTLINE;
    ctx.fillText(isTouch ? 'tap' : p.label, bx, by + 1);
    if (isTouch) {
      ctx.font = `bold ${br * 0.7}px ${FONT}`;
    }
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
    const hs = Math.max(0.7, Math.min(1.25, W / 900));
    text(String(score), W / 2, 40 * hs, 44 * hs, '#ffffff');
    if (combo >= 2) {
      const mult = comboMult();
      text(`${combo} in a row${mult > 1 ? '  ×' + mult : ''}`, W / 2, 80 * hs, 20 * hs, mult > 1 ? '#ffe066' : '#ffe9c7');
    }
    // nine lives, shown as paw prints
    const ps = 1.25 * hs;
    for (let i = 0; i < MAX_LIVES; i++) {
      const x = 26 * hs + i * 24 * ps;
      pawPrint(x + 1.5, 32 * hs + 2, ps, 'rgba(0,0,0,0.35)');
      pawPrint(x, 32 * hs, ps, i < lives ? '#ffd9e1' : 'rgba(255,255,255,0.18)');
    }
    text('lives', 18 * hs, 62 * hs, 14 * hs, '#ffe9c7', 'left');
    text(`best ${best}`, W - 18 * hs, 32 * hs, 18 * hs, '#ffe9c7', 'right');
  }

  function panel(w, h) {
    const x = (W - w) / 2, y = (H - h) / 2 - 60 * Math.min(1, H / 800);
    ctx.fillStyle = 'rgba(38, 22, 10, 0.82)';
    roundRectPath(ctx, x, y, w, h, 22);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 220, 160, 0.5)';
    ctx.lineWidth = 2;
    ctx.stroke();
    return { x, y, w, h };
  }

  function drawTitle() {
    const hs = Math.max(0.62, Math.min(1.1, W / 760, H / 760));
    const box = panel(Math.min(W - 30, 560 * hs), 360 * hs);
    const cx = W / 2;
    let y = box.y + 62 * hs;
    text('Kee-Catch', cx, y, 64 * hs, '#ffd58a');
    y += 52 * hs;
    text('Swat whatever scurries past your paws!', cx, y, 19 * hs, '#ffe9c7');
    y += 46 * hs;
    const k1 = isTouch ? 'Tap the left side' : 'Press 1';
    const k0 = isTouch ? 'tap the right side' : '0';
    text(`${k1} for your left paw, ${k0} for your right.`, cx, y, 17 * hs, '#ffffff');
    y += 34 * hs;
    text('Catch mice, yarn, butterflies and flies.', cx, y, 17 * hs, '#ffffff');
    y += 34 * hs;
    text("Don't swat the bees!", cx, y, 19 * hs, '#ffb3a1');
    y += 34 * hs;
    text('Let something get away and you lose one of your 9 lives.', cx, y, 14 * hs, '#ffe9c7');
    y += 52 * hs;
    const blink = 0.55 + 0.45 * Math.sin(clock * 4);
    text(isTouch ? 'Tap to start' : 'Press 1 or 0 to start', cx, y, 24 * hs, '#ffe066', 'center', blink);
  }

  function drawGameOver() {
    const hs = Math.max(0.62, Math.min(1.1, W / 760, H / 760));
    const box = panel(Math.min(W - 30, 480 * hs), 300 * hs);
    const cx = W / 2;
    let y = box.y + 58 * hs;
    text('Game over', cx, y, 52 * hs, '#ffd58a');
    y += 64 * hs;
    text(`Score: ${score}`, cx, y, 32 * hs, '#ffffff');
    y += 42 * hs;
    text(newBest ? 'New best score!' : `Best: ${best}`, cx, y, 20 * hs, newBest ? '#ffe066' : '#ffe9c7');
    y += 32 * hs;
    text(`Longest streak: ${bestCombo}`, cx, y, 17 * hs, '#ffe9c7');
    if (overT > 0.8) {
      y += 54 * hs;
      const blink = 0.55 + 0.45 * Math.sin(clock * 4);
      text(isTouch ? 'Tap to play again' : 'Press 1 or 0 to play again', cx, y, 22 * hs, '#ffe066', 'center', blink);
    }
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

    if (state === 'play') drawHUD();
    if (state === 'title') drawTitle();
    if (state === 'over') { drawHUD(); drawGameOver(); }
    if (paused && state === 'play') {
      const hs = Math.max(0.7, Math.min(1.1, W / 760));
      panel(Math.min(W - 30, 360 * hs), 150 * hs);
      text('Paused', W / 2, H / 2 - 60 * Math.min(1, H / 800) - 18 * hs, 44 * hs, '#ffd58a');
      text('Press P to keep playing', W / 2, H / 2 - 60 * Math.min(1, H / 800) + 32 * hs, 18 * hs, '#ffe9c7');
    }
  }

  // ---------- Input ----------
  function press(i) {
    wakeAudio();
    if (state === 'title') { startGame(); swat(paws[i]); return; }
    if (state === 'over') { if (overT > 0.8) startGame(); return; }
    if (paused) return;
    swat(paws[i]);
  }

  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    if (e.key === '1' || e.code === 'Numpad1' || e.code === 'Digit1') { press(0); e.preventDefault(); }
    else if (e.key === '0' || e.code === 'Numpad0' || e.code === 'Digit0') { press(1); e.preventDefault(); }
    else if ((e.key === 'p' || e.key === 'P' || e.key === 'Escape') && state === 'play') paused = !paused;
    else if (e.key === 'm' || e.key === 'M') muted = !muted;
  });

  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    press(e.clientX < W / 2 ? 0 : 1);
  });

  window.addEventListener('blur', () => { if (state === 'play') paused = true; });
  window.addEventListener('resize', resize);

  // ---------- Go ----------
  resize();
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    update(dt);
    draw();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
