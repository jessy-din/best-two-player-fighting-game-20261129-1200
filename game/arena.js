// arena.js — the Ashen Colosseum of Varkesh: one painted backdrop, drawn every frame.
// Everything here is procedural canvas art: dusk sky, a smoking volcano, stone stands,
// banners, braziers and a restless crowd, so the stage never fights the fighters.
import { mulberry32 } from './rng.js';

// The crowd is one fixed seating plan, so the stands look the same every run.
const crowdPlan = (() => {
  const rng = mulberry32(20261129);
  const heads = [];
  for (let row = 0; row < 3; row++) {
    const y = 318 + row * 26;
    const count = 26 - row * 3;
    for (let i = 0; i < count; i++) {
      heads.push({
        x: 60 + (i + 0.5) * (1160 / count) + (rng() - 0.5) * 14,
        y: y + (rng() - 0.5) * 6,
        r: 9 + rng() * 4,
        bob: rng() * Math.PI * 2,
        tone: 18 + Math.floor(rng() * 30),
      });
    }
  }
  return heads;
})();

// Embers that drift up from the braziers, placed by a fixed seed so shots are stable.
const emberPlan = (() => {
  const rng = mulberry32(777);
  const embers = [];
  for (let i = 0; i < 42; i++) {
    embers.push({
      x: rng() * 1280,
      y: 300 + rng() * 260,
      s: 1 + rng() * 2.4,
      speed: 12 + rng() * 26,
      sway: 6 + rng() * 14,
      phase: rng() * Math.PI * 2,
    });
  }
  return embers;
})();

// Stars over the colosseum, fixed by seed so the dusk sky never looks flat.
const starPlan = (() => {
  const rng = mulberry32(4242);
  const stars = [];
  for (let i = 0; i < 70; i++) {
    stars.push({
      x: rng() * 1280,
      y: rng() * 250,
      r: 0.8 + rng() * 1.2,
      phase: rng() * Math.PI * 2,
    });
  }
  return stars;
})();

function drawStars(ctx, time) {
  for (const s of starPlan) {
    const a = 0.25 + 0.55 * Math.abs(Math.sin(time / 800 + s.phase));
    ctx.fillStyle = `rgba(255, 244, 214, ${a})`;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawSky(ctx, time) {
  const sky = ctx.createLinearGradient(0, 0, 0, 560);
  sky.addColorStop(0, '#160a2e');
  sky.addColorStop(0.45, '#3d1650');
  sky.addColorStop(0.72, '#8a2f3c');
  sky.addColorStop(0.92, '#e85d1f');
  sky.addColorStop(1, '#ff9a2e');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 1280, 560);
  drawStars(ctx, time);

  // Low sun, half-sunk behind the stands.
  const sunGlow = ctx.createRadialGradient(640, 470, 10, 640, 470, 190);
  sunGlow.addColorStop(0, 'rgba(255, 214, 130, 0.95)');
  sunGlow.addColorStop(0.35, 'rgba(255, 150, 60, 0.55)');
  sunGlow.addColorStop(1, 'rgba(255, 120, 40, 0)');
  ctx.fillStyle = sunGlow;
  ctx.fillRect(380, 240, 520, 320);
  ctx.fillStyle = '#ffd682';
  ctx.beginPath();
  ctx.arc(640, 470, 46, 0, Math.PI * 2);
  ctx.fill();

  // The volcano of Varkesh, smoking on the left horizon.
  ctx.fillStyle = '#241335';
  ctx.beginPath();
  ctx.moveTo(0, 470);
  ctx.lineTo(120, 300);
  ctx.lineTo(210, 300);
  ctx.lineTo(330, 470);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ff7a1e';
  ctx.beginPath();
  ctx.moveTo(150, 300);
  ctx.lineTo(180, 300);
  ctx.lineTo(165, 330);
  ctx.closePath();
  ctx.fill();
  const smoke = 0.5 + 0.5 * Math.sin(time / 900);
  ctx.fillStyle = `rgba(90, 70, 110, ${0.1 + smoke * 0.08})`;
  ctx.beginPath();
  ctx.ellipse(168, 268 - smoke * 10, 18, 9 + smoke * 4, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawStands(ctx, time) {
  // Back wall and arches.
  ctx.fillStyle = '#2b2140';
  ctx.fillRect(0, 300, 1280, 180);
  ctx.fillStyle = '#1d1530';
  for (let x = 30; x < 1280; x += 110) {
    ctx.beginPath();
    ctx.moveTo(x, 480);
    ctx.lineTo(x, 380);
    ctx.arc(x + 40, 380, 40, Math.PI, 0);
    ctx.lineTo(x + 80, 480);
    ctx.closePath();
    ctx.fill();
  }
  // Columns between the arches.
  ctx.fillStyle = '#3a2d55';
  for (let x = 100; x < 1280; x += 110) {
    ctx.fillRect(x - 7, 330, 14, 150);
    ctx.fillRect(x - 14, 322, 28, 10);
    ctx.fillRect(x - 14, 474, 28, 8);
  }
  // The crowd, bobbing with the fight.
  for (const head of crowdPlan) {
    const bob = Math.sin(time / 480 + head.bob) * 2.5;
    ctx.fillStyle = `rgb(${head.tone + 12}, ${head.tone}, ${head.tone + 26})`;
    ctx.beginPath();
    ctx.arc(head.x, head.y + bob, head.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(head.x - head.r, head.y + head.r * 0.7 + bob, head.r * 2, 16);
  }
}

function drawBanners(ctx, time) {
  // KARA's ember banner (left) and JUNO's frost banner (right), swaying gently.
  const sway = Math.sin(time / 700) * 4;
  drawOneBanner(ctx, 150, 300, '#c22e1e', '#ff8c1a', 'KARA', sway);
  drawOneBanner(ctx, 1130, 300, '#1e6fc2', '#7fe3ff', 'JUNO', -sway);
}

function drawOneBanner(ctx, x, y, dark, light, label, sway) {
  ctx.save();
  ctx.translate(x + sway, y);
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.moveTo(-34, 0);
  ctx.lineTo(34, 0);
  ctx.lineTo(34, 150);
  ctx.lineTo(0, 128);
  ctx.lineTo(-34, 150);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = light;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = light;
  ctx.font = 'bold 20px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, 0, 78);
  ctx.restore();
}

function drawBraziers(ctx, time) {
  drawOneBrazier(ctx, 90, 548, time, 0);
  drawOneBrazier(ctx, 1190, 548, time, 1.7);
}

function drawOneBrazier(ctx, x, y, time, phase) {
  ctx.fillStyle = '#241a30';
  ctx.fillRect(x - 5, y - 46, 10, 46);
  ctx.fillStyle = '#4a3423';
  ctx.beginPath();
  ctx.moveTo(x - 26, y - 46);
  ctx.lineTo(x + 26, y - 46);
  ctx.lineTo(x + 16, y - 22);
  ctx.lineTo(x - 16, y - 22);
  ctx.closePath();
  ctx.fill();
  const flick = 0.75 + 0.25 * Math.sin(time / 130 + phase) * Math.sin(time / 47 + phase);
  const glow = ctx.createRadialGradient(x, y - 70, 4, x, y - 70, 70);
  glow.addColorStop(0, `rgba(255, 170, 60, ${0.5 * flick})`);
  glow.addColorStop(1, 'rgba(255, 120, 20, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x - 70, y - 140, 140, 140);
  ctx.fillStyle = '#ffb02e';
  ctx.beginPath();
  ctx.moveTo(x, y - 118 * flick);
  ctx.quadraticCurveTo(x + 16, y - 62, x, y - 44);
  ctx.quadraticCurveTo(x - 16, y - 62, x, y - 118 * flick);
  ctx.fill();
  ctx.fillStyle = '#ff5a1e';
  ctx.beginPath();
  ctx.moveTo(x, y - 96 * flick);
  ctx.quadraticCurveTo(x + 10, y - 56, x, y - 44);
  ctx.quadraticCurveTo(x - 10, y - 56, x, y - 96 * flick);
  ctx.fill();
}

function drawFloor(ctx) {
  const floor = ctx.createLinearGradient(0, 480, 0, 720);
  floor.addColorStop(0, '#4a3f5e');
  floor.addColorStop(0.25, '#38304c');
  floor.addColorStop(1, '#241d33');
  ctx.fillStyle = floor;
  ctx.fillRect(0, 480, 1280, 240);
  // Stone slab seams, converging toward the middle.
  ctx.strokeStyle = 'rgba(20, 14, 34, 0.55)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 12; i++) {
    const x = 40 + i * 100;
    ctx.beginPath();
    ctx.moveTo(x, 480);
    ctx.lineTo(640 + (x - 640) * 1.6, 720);
    ctx.stroke();
  }
  for (const y of [520, 580, 650]) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(1280, y);
    ctx.stroke();
  }
  // The ember emblem at centre stage.
  ctx.save();
  ctx.translate(640, 600);
  ctx.strokeStyle = 'rgba(255, 140, 26, 0.5)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(0, 0, 120, 26, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, 0, 70, 15, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawEmbers(ctx, time) {
  for (const e of emberPlan) {
    const rise = ((time / 1000 * e.speed + e.y) % 300);
    const x = e.x + Math.sin(time / 1000 + e.phase) * e.sway;
    const y = 560 - rise;
    const alpha = Math.max(0, 0.9 - rise / 300);
    ctx.fillStyle = `rgba(255, ${140 + Math.floor(60 * alpha)}, 40, ${alpha})`;
    ctx.fillRect(x, y, e.s, e.s);
  }
}

// The whole stage, in back-to-front order. `time` is milliseconds since load.
export function drawArena(ctx, time) {
  drawSky(ctx, time);
  drawStands(ctx, time);
  drawBanners(ctx, time);
  drawFloor(ctx);
  drawBraziers(ctx, time);
  drawEmbers(ctx, time);
}

