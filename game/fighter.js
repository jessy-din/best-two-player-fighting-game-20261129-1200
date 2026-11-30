// fighter.js — the two fighters of Emberfall Arena: their moves, bodies and brains.
// KARA the Ember Blade fights with a sword and pressure; JUNO the Frost Fang keeps
// range with a spear and counters. Both are drawn procedurally, so their silhouettes
// and colours stay distinct at a glance.
import { mulberry32 } from './rng.js';

// One move's timing, in 60fps frames: startup (wind-up), active (it can hit),
// recovery (open to a counter), plus its reach, damage and knockback.
export const MOVES = {
  punch: { startup: 4, active: 3, recovery: 8, range: 105, damage: 6, knockback: 5, hitstop: 3, meter: 10 },
  kick: { startup: 8, active: 4, recovery: 14, range: 155, damage: 10, knockback: 13, hitstop: 5, meter: 14 },
  special: { startup: 12, active: 5, recovery: 18, range: 185, damage: 18, knockback: 24, hitstop: 8, meter: 0, cost: 100 },
};

export const FIGHTER_DEFS = {
  kara: {
    id: 'kara', name: 'KARA', title: 'the Ember Blade',
    skin: '#e8a06a', armor: '#c22e1e', trim: '#ff8c1a', dark: '#3a1f1f',
    weapon: 'sword', speed: 4.6, aggression: 0.72, jumpPower: 14.5,
  },
  juno: {
    id: 'juno', name: 'JUNO', title: 'the Frost Fang',
    skin: '#d8c8b8', armor: '#1e6fc2', trim: '#7fe3ff', dark: '#16233a',
    weapon: 'spear', speed: 4.2, aggression: 0.55, jumpPower: 14.5,
  },
};

const GRAVITY = 0.8;
const FLOOR_Y = 560;

export class Fighter {
  constructor(def, x, facing) {
    this.def = def;
    this.rng = mulberry32(def.id === 'kara' ? 1234 : 9876);
    this.reset(x, facing);
    this.roundWins = 0;
  }

  reset(x, facing) {
    this.x = x;
    this.y = FLOOR_Y;
    this.vx = 0;
    this.vy = 0;
    this.facing = facing;
    this.health = 100;
    this.meter = 0;
    this.state = 'idle';
    this.stateTime = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.attackHasHit = false;
    this.blocking = false;
    this.onGround = true;
    this.walkPhase = 0;
    this.dashTime = 0;
    this.dashCooldown = 0;
    this.aiTimer = 0;
    this.aiPlan = null;
    this.flash = 0;
  }

  get move() {
    return this.state === 'punch' || this.state === 'kick' || this.state === 'special'
      ? MOVES[this.state]
      : null;
  }

  canAct() {
    return this.state === 'idle' || this.state === 'walk' || this.state === 'block';
  }

  startMove(name) {
    const data = MOVES[name];
    this.blocking = false;
    if (name === 'special' && this.meter < data.cost) return false;
    if (name === 'special') this.meter = 0;
    this.state = name;
    this.stateTime = 0;
    this.attackHasHit = false;
    this.vx = 0;
    return true;
  }

  // A hit lands: blocking softens it to a chip, anything else takes the full move.
  takeHit(move, attacker, fx) {
    if (this.state === 'down' || this.state === 'win') return 0;
    const blocked = this.blocking && this.facing === -attacker.facing;
    if (blocked) {
      this.health = Math.max(0, this.health - 1);
      this.state = 'block';
      this.stateTime = 0;
      this.vx = attacker.facing * 2;
      fx.blockSpark(this.x + attacker.facing * 55, this.y - 170, attacker.def.trim);
      return 1;
    }
    this.health = Math.max(0, this.health - move.damage);
    this.meter = Math.min(100, this.meter + 5);
    this.blocking = false;
    this.vx = attacker.facing * move.knockback;
    this.vy = move.damage >= 18 ? -6 : 0;
    this.onGround = this.vy === 0 ? this.onGround : false;
    this.state = this.health <= 0 ? 'down' : 'hit';
    this.stateTime = 0;
    this.flash = 5;
    fx.hitSpark(this.x - attacker.facing * 30, this.y - 175, attacker.def.trim, move.damage >= 18);
    return move.damage;
  }

  // One 60fps tick: physics, state timers, movement and the active frames of a move.
  update(input, foe, fx, audio) {
    this.stateTime++;
    if (this.flash > 0) this.flash--;
    if (this.comboTimer > 0 && --this.comboTimer === 0) this.combo = 0;
    if (this.dashCooldown > 0) this.dashCooldown--;

    // Hit stun and knockdown freeze the fighter in place.
    if (this.state === 'hit') {
      if (this.stateTime >= 12) this.state = 'idle';
    } else if (this.state === 'down' || this.state === 'win') {
      // Nothing to do: the round is over for this fighter.
    } else if (this.move) {
      const data = this.move;
      const total = data.startup + data.active + data.recovery;
      if (this.stateTime === data.startup + 1) audio.swing();
      if (this.stateTime > data.startup && this.stateTime <= data.startup + data.active) {
        this.tryHit(foe, data, fx, audio);
      }
      if (this.stateTime >= total) this.state = 'idle';
    } else {
      // Free to act: walk, jump, dash, block or start a move.
      const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      if (input.dash && this.dashCooldown === 0 && this.onGround) {
        this.dashTime = 9;
        this.dashCooldown = 40;
        this.vx = (dir !== 0 ? dir : this.facing) * 11;
        audio.dash();
      } else if (this.dashTime > 0) {
        this.dashTime--;
      } else {
        this.vx = dir * this.def.speed;
      }
      if (dir !== 0 && this.onGround) {
        this.state = 'walk';
        this.walkPhase += 0.35;
      } else if (this.onGround) {
        this.state = 'idle';
      }
      if (input.jump && this.onGround) {
        this.vy = -this.def.jumpPower;
        this.onGround = false;
        this.state = 'jump';
        audio.jump();
      }
      this.blocking = !!input.block && this.onGround;
      if (this.blocking) this.state = 'block';
      if (input.punch) this.startMove('punch');
      else if (input.kick) this.startMove('kick');
      else if (input.special) this.startMove('special');
    }

    // Friction: a fighter who is not driving forward slows to a stop, so a
    // knockback does not slide them across the whole arena.
    if (this.onGround && this.dashTime === 0 && this.state !== 'walk') this.vx *= 0.82;
    // Gravity, floor and the arena walls.
    this.vy += GRAVITY;
    this.x += this.vx;
    this.y += this.vy;
    if (this.y >= FLOOR_Y) {
      if (!this.onGround && this.vy > 6) audio.land();
      this.y = FLOOR_Y;
      this.vy = 0;
      this.onGround = true;
      if (this.state === 'jump') this.state = 'idle';
    }
    if (this.x < 90) this.x = 90;
    if (this.x > 1190) this.x = 1190;

    // Bodies push apart: the fighters never stand inside each other.
    const gap = foe.x - this.x;
    if (Math.abs(gap) < 72 && this.state !== 'down' && foe.state !== 'down') {
      const push = (72 - Math.abs(gap)) / 2;
      this.x -= Math.sign(gap || 1) * push;
      foe.x += Math.sign(gap || 1) * push;
    }
    this.facing = foe.x >= this.x ? 1 : -1;
  }

  // During a move's active frames, test the hitbox against the foe once.
  tryHit(foe, data, fx, audio) {
    if (this.attackHasHit || foe.state === 'down' || foe.state === 'win') return;
    const reach = data.range;
    const gap = (foe.x - this.x) * this.facing;
    const vertical = Math.abs(foe.y - this.y) < 130;
    if (gap > 0 && gap < reach + 40 && vertical) {
      this.attackHasHit = true;
      const dealt = foe.takeHit(data, this, fx);
      this.meter = Math.min(100, this.meter + data.meter);
      if (dealt > 1) {
        this.combo++;
        this.comboTimer = 90;
        fx.hitstop(data.hitstop);
        fx.shake(data.damage >= 18 ? 9 : 5);
        if (data.damage >= 18) audio.specialHit();
        else if (this.state === 'kick') audio.kick();
        else audio.punch();
      } else {
        audio.block();
        fx.hitstop(2);
      }
    }
  }
}

// The CPU brain: a short plan, re-decided every few frames, so it reads as a
// fighter with habits instead of a reaction machine.
export function aiDecide(me, foe, tick) {
  if (me.aiTimer > 0) {
    me.aiTimer--;
    return me.aiPlan || {};
  }
  const dist = Math.abs(foe.x - me.x);
  const foeAttacking = !!foe.move;
  const r = me.rng();
  const toward = foe.x > me.x ? 'right' : 'left';
  const away = foe.x > me.x ? 'left' : 'right';
  let plan = {};
  if (foeAttacking && dist < 200 && r < 0.38) {
    plan = { block: true };
    me.aiTimer = 14;
  } else if (me.meter >= 100 && dist < 190 && r < 0.8) {
    plan = { special: true };
    me.aiTimer = 20;
  } else if (dist > 150) {
    plan = { [toward]: true };
    if (r < 0.18) plan.dash = true;
    if (r < 0.1) plan.jump = true;
    me.aiTimer = 10 + Math.floor(r * 8);
  } else if (dist > 105) {
    plan = r < me.def.aggression ? { kick: true } : { [toward]: true };
    me.aiTimer = 12;
  } else {
    const roll = r;
    if (roll < 0.5) plan = { punch: true };
    else if (roll < 0.72) plan = { kick: true };
    else if (roll < 0.82) plan = { block: true };
    else plan = { [away]: true };
    me.aiTimer = 11 + Math.floor(me.rng() * 8);
  }
  // A hurt fighter shells up and looks for space.
  if (me.health < 30 && r < 0.3) {
    plan = { [away]: true, block: true };
    me.aiTimer = 16;
  }
  me.aiPlan = plan;
  return plan;
}

// ---- Drawing: one procedural body per fighter, posed by its state. ----
// Every pose is drawn from the same skeleton (hip, shoulder, head, two legs, two
// arms, one weapon), so KARA and JUNO read as the same game but never as each other.
function limb(ctx, x1, y1, x2, y2, w, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function drawWeapon(ctx, f, handX, handY, angle, charging) {
  ctx.save();
  ctx.translate(handX, handY);
  ctx.rotate(angle);
  if (f.def.weapon === 'sword') {
    // KARA's ember blade: a broad steel edge with a hot glow when the special is ready.
    ctx.fillStyle = '#dfe8f2';
    ctx.beginPath();
    ctx.moveTo(0, -5);
    ctx.lineTo(74, -3);
    ctx.lineTo(86, 0);
    ctx.lineTo(74, 3);
    ctx.lineTo(0, 5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = charging ? '#ff8c1a' : '#8a94a8';
    ctx.fillRect(-2, -7, 8, 14);
    ctx.fillStyle = '#3a1f1f';
    ctx.fillRect(-14, -4, 14, 8);
    if (charging) {
      ctx.strokeStyle = 'rgba(255, 140, 26, 0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -8);
      ctx.lineTo(86, 0);
      ctx.stroke();
    }
  } else {
    // JUNO's frost spear: a long shaft with a leaf-shaped head.
    ctx.strokeStyle = '#7a5c38';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-58, 0);
    ctx.lineTo(62, 0);
    ctx.stroke();
    ctx.fillStyle = '#cfeaff';
    ctx.beginPath();
    ctx.moveTo(62, -7);
    ctx.lineTo(96, 0);
    ctx.lineTo(62, 7);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#7fe3ff';
    ctx.beginPath();
    ctx.moveTo(-58, -4);
    ctx.lineTo(-70, 0);
    ctx.lineTo(-58, 4);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

export function drawFighter(ctx, f, time) {
  const d = f.def;
  ctx.save();
  ctx.translate(f.x, f.y);

  // Knocked down: the whole body lies flat, head away from the attacker.
  if (f.state === 'down') {
    ctx.rotate(-f.facing * 1.45);
    ctx.scale(1.3, 1.3);
    ctx.translate(0, -14);
    drawBody(ctx, f, time, 'down');
    ctx.restore();
    return;
  }

  // Drawn 1.3x life size, so the fighters read at a glance when the screenshots shrink.
  ctx.scale(f.facing * 1.3, 1.3);
  drawBody(ctx, f, time, f.state);
  ctx.restore();
}

function drawBody(ctx, f, time, state) {
  const d = f.def;
  const bob = state === 'idle' ? Math.sin(time / 350 + (d.id === 'juno' ? 2 : 0)) * 2 : 0;
  const crouch = state === 'block' ? 14 : 0;
  const lean = state === 'hit' ? -0.22 : state === 'punch' ? 0.12 : state === 'kick' ? 0.08 : 0;
  const hipY = -92 + crouch;
  const shoulderY = -148 + crouch + bob;
  const headY = -178 + crouch + bob;

  ctx.save();
  ctx.rotate(lean);

  // Cape: KARA's ember cape ripples behind her; JUNO wears a short frost cloak.
  if (d.id === 'kara') {
    const wave = Math.sin(time / 280) * 6;
    ctx.fillStyle = '#7a1d12';
    ctx.beginPath();
    ctx.moveTo(-8, shoulderY + 6);
    ctx.quadraticCurveTo(-52, shoulderY + 30 + wave, -46, -6);
    ctx.quadraticCurveTo(-30, -20, -10, -30);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillStyle = '#12283f';
    ctx.beginPath();
    ctx.moveTo(-8, shoulderY + 6);
    ctx.quadraticCurveTo(-34, shoulderY + 22, -30, -40);
    ctx.quadraticCurveTo(-18, -52, -8, -58);
    ctx.closePath();
    ctx.fill();
  }

  // Legs, posed by state.
  const swing = state === 'walk' ? Math.sin(f.walkPhase) * 16 : 0;
  if (state === 'kick') {
    limb(ctx, 0, hipY, -14, -48, 13, d.dark);
    limb(ctx, -14, -48, -20, 0, 11, d.dark);
    limb(ctx, 0, hipY, 52, -72, 13, d.armor);
    limb(ctx, 52, -72, 108, -78, 11, d.armor);
    limb(ctx, 108, -78, 118, -78, 10, d.skin);
  } else if (state === 'jump') {
    limb(ctx, 0, hipY, -18, -44, 13, d.dark);
    limb(ctx, -18, -44, -8, -26, 11, d.dark);
    limb(ctx, 0, hipY, 20, -46, 13, d.armor);
    limb(ctx, 20, -46, 34, -30, 11, d.armor);
  } else if (state === 'down') {
    limb(ctx, 0, hipY, -20, -20, 13, d.dark);
    limb(ctx, -20, -20, -44, -8, 11, d.dark);
    limb(ctx, 0, hipY, 22, -18, 13, d.armor);
    limb(ctx, 22, -18, 46, -6, 11, d.armor);
  } else {
    limb(ctx, 0, hipY, -14 + swing, -46, 13, d.dark);
    limb(ctx, -14 + swing, -46, -18 + swing, 0, 11, d.dark);
    limb(ctx, 0, hipY, 16 - swing, -46, 13, d.armor);
    limb(ctx, 16 - swing, -46, 20 - swing, 0, 11, d.armor);
  }

  // Torso: armoured chest, belt and trim.
  ctx.fillStyle = d.armor;
  ctx.beginPath();
  ctx.roundRect(-19, shoulderY, 38, hipY - shoulderY + 8, 9);
  ctx.fill();
  ctx.fillStyle = d.trim;
  ctx.fillRect(-19, hipY - 6, 38, 5);
  ctx.fillStyle = d.dark;
  ctx.fillRect(-19, hipY - 2, 38, 7);

  // Arms and weapon, posed by state.
  const charging = f.meter >= 100;
  if (state === 'punch') {
    limb(ctx, 0, shoulderY + 8, -16, shoulderY + 34, 11, d.dark);
    limb(ctx, -16, shoulderY + 34, -8, shoulderY + 52, 9, d.skin);
    limb(ctx, 0, shoulderY + 8, 46, shoulderY + 4, 11, d.armor);
    limb(ctx, 46, shoulderY + 4, 92, shoulderY + 2, 9, d.skin);
    drawWeapon(ctx, f, 92, shoulderY + 2, 0.06, charging);
  } else if (state === 'kick') {
    limb(ctx, 0, shoulderY + 8, -26, shoulderY + 26, 11, d.dark);
    limb(ctx, -26, shoulderY + 26, -40, shoulderY + 44, 9, d.skin);
    limb(ctx, 0, shoulderY + 8, -18, shoulderY + 30, 11, d.armor);
    limb(ctx, -18, shoulderY + 30, -30, shoulderY + 48, 9, d.skin);
    drawWeapon(ctx, f, -30, shoulderY + 48, -0.9, charging);
  } else if (state === 'special') {
    const winding = f.stateTime <= MOVES.special.startup;
    if (winding) {
      limb(ctx, 0, shoulderY + 8, -20, shoulderY + 30, 11, d.dark);
      limb(ctx, -20, shoulderY + 30, -10, shoulderY + 50, 9, d.skin);
      limb(ctx, 0, shoulderY + 8, -6, shoulderY - 34, 11, d.armor);
      limb(ctx, -6, shoulderY - 34, -2, shoulderY - 66, 9, d.skin);
      drawWeapon(ctx, f, -2, shoulderY - 66, -2.2, true);
    } else {
      limb(ctx, 0, shoulderY + 8, -16, shoulderY + 34, 11, d.dark);
      limb(ctx, -16, shoulderY + 34, -8, shoulderY + 52, 9, d.skin);
      limb(ctx, 0, shoulderY + 8, 52, shoulderY + 10, 11, d.armor);
      limb(ctx, 52, shoulderY + 10, 104, shoulderY + 18, 9, d.skin);
      drawWeapon(ctx, f, 104, shoulderY + 18, 0.5, true);
    }
  } else if (state === 'block') {
    limb(ctx, 0, shoulderY + 8, 26, shoulderY + 2, 11, d.armor);
    limb(ctx, 26, shoulderY + 2, 34, shoulderY - 26, 9, d.skin);
    limb(ctx, 0, shoulderY + 8, 30, shoulderY + 12, 11, d.dark);
    limb(ctx, 30, shoulderY + 12, 40, shoulderY - 16, 9, d.skin);
    drawWeapon(ctx, f, 34, shoulderY - 26, -1.1, charging);
  } else if (state === 'win') {
    const raise = Math.sin(time / 200) * 4;
    limb(ctx, 0, shoulderY + 8, -18, shoulderY + 34, 11, d.dark);
    limb(ctx, -18, shoulderY + 34, -10, shoulderY + 52, 9, d.skin);
    limb(ctx, 0, shoulderY + 8, 8, shoulderY - 30 + raise, 11, d.armor);
    limb(ctx, 8, shoulderY - 30 + raise, 14, shoulderY - 62 + raise, 9, d.skin);
    drawWeapon(ctx, f, 14, shoulderY - 62 + raise, -1.4, charging);
  } else {
    limb(ctx, 0, shoulderY + 8, -14, shoulderY + 32, 11, d.dark);
    limb(ctx, -14, shoulderY + 32, -6, shoulderY + 50, 9, d.skin);
    limb(ctx, 0, shoulderY + 8, 16, shoulderY + 30, 11, d.armor);
    limb(ctx, 16, shoulderY + 30, 26, shoulderY + 46, 9, d.skin);
    drawWeapon(ctx, f, 26, shoulderY + 46, -0.5, charging);
  }

  // Head: KARA's horned helm, JUNO's pointed hood.
  if (d.id === 'kara') {
    ctx.fillStyle = d.armor;
    ctx.beginPath();
    ctx.arc(2, headY, 19, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = d.trim;
    ctx.beginPath();
    ctx.moveTo(-12, headY - 10);
    ctx.lineTo(-30, headY - 30);
    ctx.lineTo(-4, headY - 16);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(10, headY - 12);
    ctx.lineTo(26, headY - 32);
    ctx.lineTo(16, headY - 10);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = d.skin;
    ctx.beginPath();
    ctx.arc(8, headY + 2, 12, -0.6, Math.PI * 0.7);
    ctx.fill();
  } else {
    ctx.fillStyle = d.armor;
    ctx.beginPath();
    ctx.arc(0, headY, 19, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-16, headY - 6);
    ctx.quadraticCurveTo(4, headY - 42, 20, headY - 10);
    ctx.quadraticCurveTo(8, headY - 22, -16, headY - 6);
    ctx.fill();
    ctx.fillStyle = d.skin;
    ctx.beginPath();
    ctx.arc(8, headY + 2, 11, -0.6, Math.PI * 0.7);
    ctx.fill();
  }
  // Eye, always watching the foe.
  ctx.fillStyle = '#fff';
  ctx.fillRect(10, headY - 4, 6, 4);
  ctx.fillStyle = '#101018';
  ctx.fillRect(13, headY - 4, 3, 4);

  // Hit flash: a white ring while the fighter reels.
  if (f.flash > 0) {
    ctx.strokeStyle = `rgba(255, 255, 255, ${f.flash / 6})`;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, -100, 66, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}


