// main.js — Emberfall Arena: the game loop, the match, the HUD and the staged shots.
// A complete two-player fighting game: menu, versus splash, best-of-3 rounds, a 60s
// timer, hit-stop, screen shake, particles, synthetic sound, and an AI opponent, plus
// a local 2-player mode. ?shot=menu|versus|fight|ko renders one frozen scene for
// screenshots, the same code the player plays.
import { Fighter, FIGHTER_DEFS, aiDecide, drawFighter } from './fighter.js';
import { drawArena } from './arena.js';
import { AudioEngine } from './audio.js';

const W = 1280;
const H = 720;
const FLOOR_Y = 560;
const ROUND_SECONDS = 60;
const WINS_NEEDED = 2;

const P1_KEYS = {
  left: 'KeyA', right: 'KeyD', jump: 'KeyW', block: 'KeyS',
  punch: 'KeyF', kick: 'KeyG', special: 'KeyE', dash: 'ShiftLeft',
};
const P2_KEYS = {
  left: 'ArrowLeft', right: 'ArrowRight', jump: 'ArrowUp', block: 'ArrowDown',
  punch: 'KeyK', kick: 'KeyL', special: 'KeyO', dash: 'ShiftRight',
};

// ---- Effects: sparks, dust and the juice (hit-stop, shake, slow motion). ----
class FX {
  constructor() {
    this.particles = [];
    this.hitstopFrames = 0;
    this.shakeMag = 0;
    this.slowmo = 0;
  }

  hitSpark(x, y, color, big) {
    const n = big ? 26 : 15;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.5;
      const sp = (big ? 9 : 6) + Math.random() * 5;
      this.particles.push({
        kind: 'spark', x, y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 1,
        life: 14 + Math.floor(Math.random() * 8), maxLife: 22,
        color, size: big ? 3.5 : 2.5,
      });
    }
    this.particles.push({ kind: 'ring', x, y, life: 10, maxLife: 10, color, size: 6 });
  }

  blockSpark(x, y, color) {
    for (let i = 0; i < 9; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 3 + Math.random() * 4;
      this.particles.push({
        kind: 'spark', x, y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: 10, maxLife: 10, color: '#cfeaff', size: 2,
      });
    }
  }

  dust(x, y) {
    for (let i = 0; i < 6; i++) {
      this.particles.push({
        kind: 'dust', x: x + (Math.random() - 0.5) * 30, y: y - Math.random() * 6,
        vx: (Math.random() - 0.5) * 2, vy: -0.5 - Math.random(),
        life: 18, maxLife: 18, color: 'rgba(160, 140, 180, 0.6)', size: 3 + Math.random() * 3,
      });
    }
  }

  hitstop(n) {
    this.hitstopFrames = Math.max(this.hitstopFrames, n);
  }

  shake(n) {
    this.shakeMag = Math.max(this.shakeMag, n);
  }

  update() {
    if (this.hitstopFrames > 0) this.hitstopFrames--;
    this.shakeMag *= 0.88;
    if (this.shakeMag < 0.3) this.shakeMag = 0;
    for (const p of this.particles) {
      p.x += p.vx;
      p.y += p.vy;
      if (p.kind === 'spark') p.vy += 0.35;
      p.life--;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
  }

  draw(ctx) {
    for (const p of this.particles) {
      const a = Math.max(0, p.life / p.maxLife);
      if (p.kind === 'spark') {
        ctx.strokeStyle = p.color;
        ctx.globalAlpha = a;
        ctx.lineWidth = p.size;
        ctx.beginPath();
        ctx.moveTo(p.x - p.vx * 2, p.y - p.vy * 2);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      } else if (p.kind === 'ring') {
        ctx.strokeStyle = p.color;
        ctx.globalAlpha = a;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(p.x, p.y, (1 - a) * 42 + 6, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.globalAlpha = a * 0.7;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }
}

// Build one tick's input from the held keys, edge-triggering the attacks.
function readInput(keys, prev, map) {
  const held = (code) => keys.has(code);
  const pressed = (code) => keys.has(code) && !prev.has(code);
  return {
    left: held(map.left),
    right: held(map.right),
    block: held(map.block),
    jump: pressed(map.jump),
    punch: pressed(map.punch),
    kick: pressed(map.kick),
    special: pressed(map.special),
    dash: pressed(map.dash),
  };
}

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.audio = new AudioEngine();
    this.fx = new FX();
    this.keys = new Set();
    this.prevKeys = new Set();
    this.timeMs = 0;
    this.state = 'menu';
    this.menuIndex = 0;
    this.mode = 'cpu';
    this.round = 1;
    this.timerFrames = ROUND_SECONDS * 60;
    this.versusTimer = 0;
    this.koTimer = 0;
    this.koWinner = null;
    this.matchWinner = null;
    this.fightIntro = 0;
    this.kara = new Fighter(FIGHTER_DEFS.kara, 430, 1);
    this.juno = new Fighter(FIGHTER_DEFS.juno, 850, -1);
    this.shot = null;
    this.seed = 1;
    window.addEventListener('keydown', (e) => this.onKey(e, true));
    window.addEventListener('keyup', (e) => this.onKey(e, false));
  }

  onKey(e, down) {
    const gameKeys = new Set([
      ...Object.values(P1_KEYS), ...Object.values(P2_KEYS),
      'Enter', 'Digit1', 'Digit2', 'KeyR', 'KeyM', 'KeyP', 'Digit9', 'ArrowUp', 'ArrowDown',
    ]);
    if (gameKeys.has(e.code)) e.preventDefault();
    if (down) {
      this.audio.unlock();
      this.keys.add(e.code);
      if (e.repeat) return;
      if (e.code === 'Digit9') this.audio.toggleMute();
      if (this.state === 'menu') this.menuKey(e.code);
      else if (this.state === 'match' && e.code === 'KeyR') this.startMatch();
      else if ((this.state === 'match' || this.state === 'fight' || this.state === 'ko') && e.code === 'KeyM') {
        this.state = 'menu';
      }
    } else {
      this.keys.delete(e.code);
    }
  }

  menuKey(code) {
    if (code === 'ArrowUp' || code === 'ArrowDown') {
      this.menuIndex = 1 - this.menuIndex;
      this.audio.select();
    } else if (code === 'Enter' || code === 'Digit1' || code === 'Digit2') {
      this.mode = code === 'Digit2' ? '2p' : (code === 'Digit1' ? 'cpu' : (this.menuIndex === 1 ? '2p' : 'cpu'));
      this.audio.select();
      this.startMatch();
    }
  }

  startMatch() {
    this.kara.roundWins = 0;
    this.juno.roundWins = 0;
    this.round = 1;
    this.matchWinner = null;
    this.startRound();
  }

  startRound() {
    this.kara.reset(430, 1);
    this.juno.reset(850, -1);
    this.timerFrames = ROUND_SECONDS * 60;
    this.state = 'versus';
    this.versusTimer = 0;
    this.fightIntro = 0;
    this.koWinner = null;
  }

  // One fixed 60fps tick: advance the match, the timer and the effects.
  tick() {
    this.timeMs += 1000 / 60;
    this.fx.update();
    if (this.state === 'menu') {
      this.kara.update({}, this.juno, this.fx, this.audio);
      this.juno.update({}, this.kara, this.fx, this.audio);
    } else if (this.state === 'versus') {
      this.versusTimer++;
      if (this.versusTimer === 60) this.audio.bell();
      if (this.versusTimer >= 100) {
        this.state = 'fight';
        this.fightIntro = 45;
      }
    } else if (this.state === 'fight') {
      if (this.fightIntro > 0) {
        this.fightIntro--;
      } else {
        this.updateFight();
      }
    } else if (this.state === 'ko') {
      this.koTimer++;
      // Slow motion while the K.O. sinks in: the fighters move every third tick.
      if (this.koTimer % 3 === 0) {
        this.kara.update({}, this.juno, this.fx, this.audio);
        this.juno.update({}, this.kara, this.fx, this.audio);
      }
      if (this.koTimer >= 150) this.afterKo();
    } else if (this.state === 'match') {
      this.kara.update({}, this.juno, this.fx, this.audio);
      this.juno.update({}, this.kara, this.fx, this.audio);
    }
  }

  updateFight() {
    // Hit-stop freezes the fighters (and the clock) for a beat.
    if (this.fx.hitstopFrames > 0) return;
    const p1 = readInput(this.keys, this.prevKeys, P1_KEYS);
    const p2 = this.mode === '2p'
      ? readInput(this.keys, this.prevKeys, P2_KEYS)
      : aiDecide(this.juno, this.kara, this.timeMs);
    this.kara.update(p1, this.juno, this.fx, this.audio);
    this.juno.update(p2, this.kara, this.fx, this.audio);
    this.prevKeys = new Set(this.keys);

    if (this.kara.health <= 0) this.endRound(this.juno, true);
    else if (this.juno.health <= 0) this.endRound(this.kara, true);
    else if (--this.timerFrames <= 0) {
      if (this.kara.health === this.juno.health) {
        // A drawn round is replayed: nobody takes the point.
        this.startRound();
      } else {
        this.endRound(this.kara.health > this.juno.health ? this.kara : this.juno, false);
      }
    }
  }

  endRound(winner, byKo) {
    this.state = 'ko';
    this.koTimer = 0;
    this.koWinner = winner;
    this.byKo = byKo;
    const loser = winner === this.kara ? this.juno : this.kara;
    if (byKo) {
      loser.state = 'down';
      loser.stateTime = 0;
      winner.state = 'win';
      winner.stateTime = 0;
      this.audio.koSting();
      this.audio.cheer();
      this.fx.shake(10);
    } else {
      winner.state = 'win';
      winner.stateTime = 0;
      this.audio.bell();
    }
  }

  afterKo() {
    this.koWinner.roundWins++;
    if (this.koWinner.roundWins >= WINS_NEEDED) {
      this.matchWinner = this.koWinner;
      this.state = 'match';
      this.matchWinner.state = 'win';
      const loser = this.matchWinner === this.kara ? this.juno : this.kara;
      loser.state = 'down';
      this.audio.cheer();
    } else {
      this.round++;
      this.startRound();
    }
  }

  // A staged scene for screenshots: the same render path, frozen mid-moment.
  setupShot(name, seed) {
    this.shot = name;
    this.seed = seed || 1;
    this.timeMs = 3500;
    if (name === 'menu') {
      this.state = 'menu';
      this.timeMs = 2000;
      this.kara.reset(430, 1);
      this.juno.reset(850, -1);
    } else if (name === 'versus') {
      this.state = 'versus';
      this.versusTimer = 30;
      this.kara.reset(400, 1);
      this.juno.reset(880, -1);
    } else if (name === 'fight') {
      this.state = 'fight';
      this.fightIntro = 0;
      this.kara.reset(560, 1);
      this.juno.reset(668, -1);
      this.kara.state = 'punch';
      this.kara.stateTime = 5;
      this.kara.health = 100;
      this.kara.meter = 62;
      this.kara.combo = 2;
      this.kara.comboTimer = 60;
      this.juno.state = 'hit';
      this.juno.stateTime = 2;
      this.juno.flash = 5;
      this.juno.health = 76;
      this.juno.meter = 30;
      this.timerFrames = 47 * 60;
      // A fixed burst of sparks at the point of impact, so the shot is stable.
      this.fx.particles = [
        { kind: 'spark', x: 655, y: 390, vx: 7, vy: -4, life: 14, maxLife: 22, color: '#ff8c1a', size: 3 },
        { kind: 'spark', x: 655, y: 390, vx: -6, vy: -6, life: 16, maxLife: 22, color: '#ffd682', size: 3 },
        { kind: 'spark', x: 655, y: 390, vx: 4, vy: 7, life: 12, maxLife: 22, color: '#ff8c1a', size: 2.5 },
        { kind: 'spark', x: 655, y: 390, vx: -8, vy: 2, life: 15, maxLife: 22, color: '#fff3c4', size: 2.5 },
        { kind: 'spark', x: 655, y: 390, vx: 2, vy: -8, life: 13, maxLife: 22, color: '#ff8c1a', size: 3 },
        { kind: 'ring', x: 655, y: 390, life: 7, maxLife: 10, color: '#ff8c1a', size: 6 },
      ];
    } else if (name === 'ko') {
      this.state = 'ko';
      this.koTimer = 45;
      this.byKo = true;
      this.kara.reset(520, 1);
      this.juno.reset(700, -1);
      this.kara.state = 'win';
      this.kara.health = 34;
      this.kara.meter = 100;
      this.kara.roundWins = 1;
      this.juno.state = 'down';
      this.juno.health = 0;
      this.juno.meter = 12;
      this.koWinner = this.kara;
      this.timerFrames = 23 * 60;
      this.fx.particles = [
        { kind: 'spark', x: 700, y: 470, vx: 5, vy: -5, life: 12, maxLife: 22, color: '#ff8c1a', size: 3 },
        { kind: 'spark', x: 700, y: 470, vx: -5, vy: -3, life: 14, maxLife: 22, color: '#ffd682', size: 2.5 },
        { kind: 'dust', x: 690, y: 556, vx: -1, vy: -1, life: 16, maxLife: 18, color: 'rgba(160, 140, 180, 0.6)', size: 5 },
        { kind: 'dust', x: 720, y: 556, vx: 1, vy: -1, life: 15, maxLife: 18, color: 'rgba(160, 140, 180, 0.6)', size: 4 },
      ];
    }
    this.render();
    window.__shotReady = true;
  }

  start() {
    const params = new URLSearchParams(window.location.search);
    const shot = params.get('shot');
    if (shot) {
      this.setupShot(shot, Number(params.get('seed') || 1));
      return;
    }
    let last = performance.now();
    let acc = 0;
    const step = 1000 / 60;
    const loop = (now) => {
      const elapsed = Math.min(100, now - last);
      last = now;
      acc += elapsed;
      while (acc >= step) {
        this.tick();
        acc -= step;
      }
      this.render();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  render() {
    const ctx = this.ctx;
    ctx.save();
    if (this.fx.shakeMag > 0.3) {
      ctx.translate((Math.random() - 0.5) * this.fx.shakeMag * 2, (Math.random() - 0.5) * this.fx.shakeMag * 2);
    }
    drawArena(ctx, this.timeMs);
    drawFighter(ctx, this.kara, this.timeMs);
    drawFighter(ctx, this.juno, this.timeMs);
    this.fx.draw(ctx);
    ctx.restore();
    if (this.state !== 'menu') this.drawHud();
    if (this.state === 'menu') this.drawMenu();
    else if (this.state === 'versus') this.drawVersus();
    else if (this.state === 'fight' && this.fightIntro > 0) this.drawFightBanner();
    else if (this.state === 'ko') this.drawKoBanner();
    else if (this.state === 'match') this.drawMatchBanner();
  }

  centerText(text, x, y, font, color, outline) {
    const ctx = this.ctx;
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (outline) {
      ctx.lineWidth = 6;
      ctx.strokeStyle = outline;
      ctx.strokeText(text, x, y);
    }
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

  // The top bar: two health bars, the round timer and the round pips.
  drawHud() {
    const ctx = this.ctx;
    this.drawHealthBar(this.kara, 40, 36, 520, false);
    this.drawHealthBar(this.juno, 720, 36, 520, true);
    // Round timer in the middle.
    ctx.fillStyle = '#160d26';
    ctx.strokeStyle = '#ffd682';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(640, 49, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    const seconds = Math.max(0, Math.ceil(this.timerFrames / 60));
    this.centerText(String(seconds), 640, 50, 'bold 30px Arial, sans-serif', '#fff');
    // Special meters along the bottom.
    this.drawMeter(this.kara, 40, 676, false);
    this.drawMeter(this.juno, 940, 676, true);
    // Combo callouts above the fighter landing the hits.
    if (this.kara.combo >= 2) this.drawCombo(this.kara);
    if (this.juno.combo >= 2) this.drawCombo(this.juno);
    // Control hints, small and out of the way.
    if (this.state === 'fight') {
      ctx.font = '13px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
      const p2 = this.mode === '2p'
        ? 'P2: Arrows move · Up jump · Down block · K punch · L kick · O special'
        : 'P2: CPU — JUNO fights back on her own';
      ctx.fillText('P1: A/D move · W jump · S block · F punch · G kick · E special · Shift dash', 640, 700);
      ctx.fillText(p2, 640, 716 - 16 + 16);
    }
  }

  drawHealthBar(f, x, y, w, flip) {
    const ctx = this.ctx;
    const pct = Math.max(0, f.health / 100);
    // Ghost bar: the white damage that drains toward the real health.
    f.ghostHealth = f.ghostHealth === undefined ? f.health : f.ghostHealth + (f.health - f.ghostHealth) * 0.06;
    ctx.fillStyle = 'rgba(8, 4, 18, 0.8)';
    ctx.fillRect(x - 3, y - 3, w + 6, 32);
    ctx.fillStyle = '#3a2d55';
    ctx.fillRect(x, y, w, 26);
    const ghostW = Math.max(0, f.ghostHealth / 100) * w;
    const fillW = pct * w;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    if (flip) ctx.fillRect(x + w - ghostW, y, ghostW, 26);
    else ctx.fillRect(x, y, ghostW, 26);
    const grad = ctx.createLinearGradient(x, y, x + w, y);
    grad.addColorStop(0, f.def.armor);
    grad.addColorStop(1, f.def.trim);
    ctx.fillStyle = grad;
    if (flip) ctx.fillRect(x + w - fillW, y, fillW, 26);
    else ctx.fillRect(x, y, fillW, 26);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.strokeRect(x - 3, y - 3, w + 6, 32);
    // Name and round pips.
    ctx.font = 'bold 22px Arial, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    if (flip) {
      ctx.textAlign = 'right';
      ctx.fillText(`${f.def.name} — ${f.def.title}`, x + w, y + 44);
      for (let i = 0; i < WINS_NEEDED; i++) {
        ctx.beginPath();
        ctx.arc(x + w - 12 - i * 26, y + 70, 8, 0, Math.PI * 2);
        ctx.fillStyle = i < f.roundWins ? '#ffd682' : 'rgba(255, 255, 255, 0.25)';
        ctx.fill();
      }
    } else {
      ctx.textAlign = 'left';
      ctx.fillText(`${f.def.name} — ${f.def.title}`, x, y + 44);
      for (let i = 0; i < WINS_NEEDED; i++) {
        ctx.beginPath();
        ctx.arc(x + 12 + i * 26, y + 70, 8, 0, Math.PI * 2);
        ctx.fillStyle = i < f.roundWins ? '#ffd682' : 'rgba(255, 255, 255, 0.25)';
        ctx.fill();
      }
    }
  }

  drawMeter(f, x, y, flip) {
    const ctx = this.ctx;
    const w = 300;
    const ready = f.meter >= 100;
    ctx.fillStyle = 'rgba(8, 4, 18, 0.8)';
    ctx.fillRect(x - 2, y - 2, w + 4, 14);
    ctx.fillStyle = ready ? f.def.trim : f.def.armor;
    const fillW = (f.meter / 100) * w;
    if (flip) ctx.fillRect(x + w - fillW, y, fillW, 10);
    else ctx.fillRect(x, y, fillW, 10);
    ctx.font = 'bold 12px Arial, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = ready ? '#ffd682' : 'rgba(255, 255, 255, 0.7)';
    ctx.textAlign = flip ? 'right' : 'left';
    ctx.fillText(ready ? 'SPECIAL READY — press E / O' : 'SPECIAL', flip ? x + w : x, y - 12);
  }

  drawCombo(f) {
    const scale = 1 + Math.min(0.4, f.combo * 0.04);
    this.ctx.save();
    this.ctx.translate(f.x + (f.facing * 90), f.y - 310);
    this.ctx.scale(scale, scale);
    this.centerText(`${f.combo} HITS!`, 0, 0, 'bold 30px Arial, sans-serif', f.def.trim, '#160d26');
    this.ctx.restore();
  }

  drawMenu() {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(10, 6, 20, 0.62)';
    ctx.fillRect(0, 0, W, H);
    this.centerText('EMBERFALL ARENA', 640, 150, 'bold 84px Arial, sans-serif', '#ffb02e', '#160d26');
    this.centerText('The Ashen Colosseum of Varkesh', 640, 210, 'italic 26px Arial, sans-serif', '#ffd682');
    const items = ['1 — FIGHT THE CPU  (KARA vs JUNO)', '2 — TWO PLAYERS, ONE KEYBOARD'];
    items.forEach((label, i) => {
      const y = 330 + i * 64;
      const selected = i === this.menuIndex;
      if (selected) {
        ctx.fillStyle = 'rgba(255, 140, 26, 0.25)';
        ctx.fillRect(340, y - 30, 600, 52);
        this.centerText(`▶  ${label}`, 640, y, 'bold 28px Arial, sans-serif', '#fff', '#160d26');
      } else {
        this.centerText(label, 640, y, '28px Arial, sans-serif', 'rgba(255, 255, 255, 0.65)');
      }
    });
    ctx.font = '16px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
    ctx.fillText('P1: A/D move · W jump · S block · F punch · G kick · E special · Shift dash', 640, 480);
    ctx.fillText('P2: Arrows · K punch · L kick · O special · Shift dash  —  9 mutes · M menu · R rematch', 640, 508);
    ctx.fillText('Best of 3 rounds · 60 seconds a round · an original game, no network', 640, 560);
    if (Math.floor(this.timeMs / 500) % 2 === 0) {
      this.centerText('PRESS 1 OR 2 — OR ARROW KEYS + ENTER', 640, 640, 'bold 20px Arial, sans-serif', '#ffd682');
    }
  }

  drawVersus() {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(10, 6, 20, 0.45)';
    ctx.fillRect(0, 0, W, H);
    this.centerText('KARA', 330, 250, 'bold 64px Arial, sans-serif', '#ff5a1e', '#160d26');
    this.centerText('the Ember Blade', 330, 300, 'italic 22px Arial, sans-serif', '#ffb02e');
    this.centerText('VS', 640, 260, 'bold 72px Arial, sans-serif', '#fff', '#160d26');
    this.centerText('JUNO', 950, 250, 'bold 64px Arial, sans-serif', '#2fa8e3', '#160d26');
    this.centerText('the Frost Fang', 950, 300, 'italic 22px Arial, sans-serif', '#7fe3ff');
    if (this.versusTimer < 60) {
      this.centerText(`ROUND ${this.round}`, 640, 420, 'bold 44px Arial, sans-serif', '#ffd682', '#160d26');
    } else {
      this.centerText('FIGHT!', 640, 420, 'bold 72px Arial, sans-serif', '#ff5a1e', '#160d26');
    }
  }

  drawFightBanner() {
    const scale = 1 + (45 - this.fightIntro) * 0.008;
    this.ctx.save();
    this.ctx.translate(640, 360);
    this.ctx.scale(scale, scale);
    this.centerText('FIGHT!', 0, 0, 'bold 96px Arial, sans-serif', '#ff5a1e', '#160d26');
    this.ctx.restore();
  }

  drawKoBanner() {
    if (this.byKo) {
      const pop = Math.min(1, this.koTimer / 12);
      this.ctx.save();
      this.ctx.translate(640, 330);
      this.ctx.scale(0.6 + pop * 0.5, 0.6 + pop * 0.5);
      this.centerText('K.O.', 0, 0, 'bold 130px Arial, sans-serif', '#ff2e1e', '#160d26');
      this.ctx.restore();
      if (this.koTimer > 40) {
        this.centerText(`${this.koWinner.def.name} WINS ROUND ${this.round}`, 640, 450, 'bold 36px Arial, sans-serif', '#ffd682', '#160d26');
      }
    } else {
      this.centerText('TIME UP', 640, 330, 'bold 96px Arial, sans-serif', '#ffd682', '#160d26');
      if (this.koTimer > 40) {
        this.centerText(`${this.koWinner.def.name} TAKES THE ROUND`, 640, 430, 'bold 32px Arial, sans-serif', '#fff', '#160d26');
      }
    }
  }

  drawMatchBanner() {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(10, 6, 20, 0.55)';
    ctx.fillRect(0, 0, W, H);
    this.centerText(`${this.matchWinner.def.name} WINS THE MATCH`, 640, 300, 'bold 64px Arial, sans-serif', '#ffd682', '#160d26');
    this.centerText(`${this.matchWinner.def.name} — ${this.matchWinner.def.title} — takes the Ashen Colosseum`, 640, 360, 'italic 24px Arial, sans-serif', '#fff');
    this.centerText('R — REMATCH      M — MENU', 640, 450, 'bold 26px Arial, sans-serif', '#fff');
  }
}

const canvas = document.getElementById('game');
const game = new Game(canvas);
game.start();


