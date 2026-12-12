// Lantern Hollow — game state, rules and input.
// Luma the firefly sprite carries a lantern through six themed mazes.
// Light is the core resource: it reveals walls, opens secret passages
// when strong, and grows by collecting light shards. Crystals unlock
// the exit; stars are optional perfection; four tools bend routes.

import { LEVELS, BOARD } from './config.js';
import { generateMaze, bfsPath, scatterCells, shuffle, DIRS } from './maze.js';
import { drawScene, cellSize, cellCenter, toolSlotRect, TOOL_SLOTS } from './render.js';
import { LanternAudio } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const audio = new LanternAudio();
const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');           // cover | play | exit | win (screenshot staging)
const baseSeed = Number(params.get('seed')) || 20261212;

const SECRET_LIGHT = 4.6;                       // lantern radius that opens secret passages

class Game {
  constructor() {
    this.screen = 'title';
    this.levelIndex = 0;
    this.best = loadBest();
    this.totals = { time: 0, steps: 0, crystals: 0, stars: 0, starTotal: 0 };
    this.bonusLight = 0;
    this.setupLevel(0);
    if (shotMode) this.stageShot(shotMode);
  }

  // ---------- level setup ----------
  setupLevel(index) {
    this.levelIndex = index;
    this.level = LEVELS[index];
    this.maze = generateMaze(this.level, baseSeed + index * 7919);
    const rng = this.maze.rng;
    const reserved = new Set([this.maze.start.x + ',' + this.maze.start.y]);
    const place = (kind, count) =>
      scatterCells(this.maze, count, rng, reserved).map(c => ({ kind, x: c.x, y: c.y, taken: false }));
    this.pickups = [
      ...place('crystal', this.level.crystals),
      ...place('star', this.level.stars),
      ...place('shard', this.level.shards),
      ...place('reveal', 1), ...place('haste', 1), ...place('freeze', 1),
      ...place('key', Math.max(1, this.level.gates)),
    ];
    this.player = { x: this.maze.start.x, y: this.maze.start.y,
                    renderX: this.maze.start.x, renderY: this.maze.start.y };
    this.lastJunction = { ...this.maze.start };
    this.inventory = { reveal: 1, haste: 0, freeze: 0, key: 0 };
    this.lightRadius = 3.4 + this.bonusLight;
    this.elapsed = 0; this.steps = 0;
    this.explored = new Set();
    this.particles = [];
    this.pathQueue = []; this.pathHint = [];
    this.moveCooldown = 0;
    this.revealUntil = 0; this.frozenUntil = 0; this.hasteUntil = 0;
    this.exitOpen = false;
    this.message = '';
    this.portals = this.makePortals(rng, reserved);
    this.flames = this.makeHazards('fire', rng, reserved);
    this.shadows = this.makeHazards('shadow', rng, reserved);
    this.hazardTimer = 0;
    this.markExplored();
  }

  makePortals(rng, reserved) {
    if (this.level.mechanic !== 'portals' && this.level.mechanic !== 'heart') return [];
    const colors = ['#cdb4ff', '#7ae7ff'];
    const cells = scatterCells(this.maze, 4, rng, reserved);
    const portals = [];
    for (let pair = 0; pair < 2 && cells.length >= (pair + 1) * 2; pair++) {
      portals.push({ ...cells[pair * 2], pair, color: colors[pair] });
      portals.push({ ...cells[pair * 2 + 1], pair, color: colors[pair] });
    }
    return portals;
  }

  makeHazards(kind, rng, reserved) {
    const active = this.level.mechanic === kind || this.level.mechanic === 'heart';
    if (!active) return [];
    const count = kind === 'fire' ? 3 : 2;
    return scatterCells(this.maze, count, rng, reserved)
      .map(c => ({ kind, x: c.x, y: c.y, home: { ...c }, dir: Math.floor(rng() * 4) }));
  }

  get secretOpen() { return this.lightRadius >= SECRET_LIGHT; }

  compassTarget() {
    const crystals = this.pickups.filter(p => p.kind === 'crystal' && !p.taken);
    const pool = crystals.length ? crystals : [this.maze.exit];
    return pool.reduce((best, c) =>
      Math.hypot(c.x - this.player.x, c.y - this.player.y) <
      Math.hypot(best.x - this.player.x, best.y - this.player.y) ? c : best, pool[0]);
  }

  // ---------- movement rules ----------
  cellKind(x, y) {
    if (x < 0 || y < 0 || x >= this.maze.cols || y >= this.maze.rows) return '#';
    return this.maze.grid[y][x];
  }

  passable(x, y, forPath = false) {
    const kind = this.cellKind(x, y);
    if (kind === '.') return true;
    if (kind === 'S') return this.secretOpen;
    if (kind === 'G') return forPath ? this.inventory.key > 0 : false;
    return false;
  }

  tryMove(dx, dy) {
    if (this.screen !== 'playing') return;
    const nx = this.player.x + dx, ny = this.player.y + dy;
    const kind = this.cellKind(nx, ny);
    if (kind === 'G') {
      if (this.inventory.key > 0) {
        this.inventory.key--;
        this.maze.grid[ny][nx] = '.';
        audio.gate(); this.say('The brass key turns. A shortcut sighs open.');
        this.burst(nx, ny, '#ffd98a', 16);
      } else {
        audio.bump(); this.say('Locked gate. Find a brass key ⚿ to open this shortcut.');
        return;
      }
    } else if (kind === 'S' && !this.secretOpen) {
      audio.bump();
      this.say('A wall that shimmers… a stronger lantern (light ' + SECRET_LIGHT + ') could open it. Yours is ' + this.lightRadius.toFixed(1) + '.');
      return;
    } else if (!this.passable(nx, ny)) {
      audio.bump(); return;
    }
    this.stepTo(nx, ny);
    // Ice patches: while Luma stands on ice she keeps sliding; plain
    // stone, a junction, a pickup or the exit lets her stop. Every
    // turning stays reachable, so the slide is a route choice, not a trap.
    let slid = 0;
    while (slid++ < 40 && this.isIce(this.player.x, this.player.y) &&
           this.passable(this.player.x + dx, this.player.y + dy) &&
           !this.atExit() && !this.onPickup() && !this.atJunction()) {
      this.stepTo(this.player.x + dx, this.player.y + dy, true);
    }
    if (slid > 1) this.say('You skate across the ice and fetch up on plain stone.');
    this.afterStep();
  }

  stepTo(x, y, sliding = false) {
    this.player.x = x; this.player.y = y;
    this.steps++;
    if (!sliding) audio.step();
    const exits = DIRS.filter(d => this.passable(x + d.dx, y + d.dy)).length;
    if (exits >= 3) this.lastJunction = { x, y };
    this.markExplored();
  }

  // Ice patches are a fixed pattern of the floor (render.js draws the
  // same cells), present in the Frozen Caves and the Heart.
  isIce(x, y) {
    if (this.level.mechanic !== 'ice' && this.level.mechanic !== 'heart') return false;
    if (x <= 2 && y <= 2) return false;
    return (x * 31 + y * 17) % 5 < 2;
  }

  atJunction() {
    return DIRS.filter(d => this.passable(this.player.x + d.dx, this.player.y + d.dy)).length >= 3;
  }

  onPickup() { return this.pickups.some(p => !p.taken && p.x === this.player.x && p.y === this.player.y); }
  atExit() { return this.player.x === this.maze.exit.x && this.player.y === this.maze.exit.y; }

  afterStep() {
    for (const item of this.pickups) {
      if (item.taken || item.x !== this.player.x || item.y !== this.player.y) continue;
      item.taken = true;
      if (item.kind === 'crystal') {
        audio.crystal(); this.burst(item.x, item.y, '#7ae7ff', 22);
        const left = this.pickups.filter(p => p.kind === 'crystal' && !p.taken).length;
        if (left === 0) {
          this.exitOpen = true; audio.unlock();
          this.burst(this.maze.exit.x, this.maze.exit.y, '#7dffb0', 40);
          this.say('The last crystal sings — the exit portal is open! Follow the compass.');
        } else this.say('Crystal gathered. ' + left + ' still sleeping in the dark.');
      } else if (item.kind === 'star') {
        audio.star(); this.burst(item.x, item.y, '#ffe08a', 18);
        this.say('A star, kept. Collect them all for a perfect level.');
      } else if (item.kind === 'shard') {
        audio.shard(); this.lightRadius += 0.45;
        this.burst(item.x, item.y, '#fff3c9', 16);
        this.say('Light shard! Your lantern widens to ' + this.lightRadius.toFixed(1) +
                 (this.secretOpen ? ' — secret passages now open.' : '.'));
      } else {
        this.inventory[item.kind]++; audio.tool();
        this.burst(item.x, item.y, '#ffe9b0', 14);
        this.say('Picked up a tool. It waits in your belt below the map.');
      }
    }
    this.checkHazards();
    if (this.atExit()) {
      if (this.exitOpen) this.completeLevel();
      else this.say('The exit is sealed. It wakes only when every ◆ crystal is gathered.');
    }
  }

  checkHazards() {
    const now = performance.now();
    if (this.frozenUntil > now) return;
    for (const flame of this.flames) {
      if (flame.x === this.player.x && flame.y === this.player.y) {
        this.elapsed += 5; audio.hurt(); this.burst(this.player.x, this.player.y, '#ff9d3c', 24);
        this.say('Singed! The flame costs you +5s. Freeze bells stop them cold.');
        flame.x = flame.home.x; flame.y = flame.home.y;
      }
    }
    for (const shadow of this.shadows) {
      if (shadow.x === this.player.x && shadow.y === this.player.y) {
        this.elapsed += 8; audio.hurt(); this.burst(this.player.x, this.player.y, '#ff9fd0', 24);
        this.player.x = this.lastJunction.x; this.player.y = this.lastJunction.y;
        this.pathQueue = [];
        this.say('The shadow shoves you back to the last junction (+8s).');
      }
    }
  }

  // ---------- tools ----------
  useTool(kind) {
    if (this.screen !== 'playing') return;
    const now = performance.now();
    if (kind === 'key') { this.say('Walk into a locked gate and the key turns itself.'); return; }
    if ((this.inventory[kind] || 0) <= 0) { this.say('No ' + kind + ' tool in your belt — find one in the maze.'); audio.bump(); return; }
    this.inventory[kind]--;
    if (kind === 'reveal') {
      this.revealUntil = now + 5000; audio.reveal();
      for (let y = 0; y < this.maze.rows; y++) for (let x = 0; x < this.maze.cols; x++) this.explored.add(x + ',' + y);
      this.say('Reveal flare! The whole maze, and your map, remember themselves.');
    } else if (kind === 'freeze') {
      this.frozenUntil = now + 6000; audio.freeze();
      this.say('The freeze bell rings. Flames and shadows hold still for 6s.');
    } else if (kind === 'haste') {
      this.hasteUntil = now + 8000; audio.tool();
      this.say('Haste spark lit — hold Shift to sprint for 8s.');
    }
  }

  usePortal() {
    if (this.screen !== 'playing') return;
    const here = this.portals.find(p => p.x === this.player.x && p.y === this.player.y);
    if (!here) { this.say('No portal underfoot. Paired rings trade places with E.'); return; }
    const other = this.portals.find(p => p.pair === here.pair && p !== here);
    if (!other) return;
    this.burst(this.player.x, this.player.y, here.color, 20);
    this.player.x = other.x; this.player.y = other.y;
    this.player.renderX = other.x; this.player.renderY = other.y;
    this.steps++; audio.portal(); this.markExplored();
    this.burst(other.x, other.y, other.color, 20);
    this.say('The mirror folds. You step out somewhere else entirely.');
    this.afterStep();
  }

  // ---------- flow ----------
  startRun() {
    this.totals = { time: 0, steps: 0, crystals: 0, stars: 0, starTotal: 0 };
    this.bonusLight = 0;
    this.setupLevel(0);
    this.screen = 'intro';
  }

  beginLevel() { this.screen = 'playing'; this.say(this.level.hint); }

  completeLevel() {
    const crystals = this.pickups.filter(p => p.kind === 'crystal');
    const stars = this.pickups.filter(p => p.kind === 'star');
    const gotStars = stars.filter(p => p.taken).length;
    this.lastResult = {
      time: this.elapsed, steps: this.steps,
      crystals: crystals.filter(p => p.taken).length, crystalTotal: crystals.length,
      stars: gotStars, starTotal: stars.length,
      perfect: gotStars === stars.length,
    };
    this.totals.time += this.elapsed; this.totals.steps += this.steps;
    this.totals.crystals += this.lastResult.crystals;
    this.totals.stars += gotStars; this.totals.starTotal += stars.length;
    this.bonusLight = this.lastResult.perfect ? 0.4 : 0;
    audio.win();
    this.screen = 'levelDone';
  }

  advance() {
    if (this.levelIndex >= LEVELS.length - 1) {
      if (!this.best || this.totals.time < this.best.time) {
        this.best = { time: Math.round(this.totals.time), steps: this.totals.steps, stars: this.totals.stars };
        saveBest(this.best);
      }
      this.screen = 'victory';
    } else {
      this.setupLevel(this.levelIndex + 1);
      this.screen = 'intro';
    }
  }

  say(text) { this.message = text; }

  burst(cellX, cellY, color, count) {
    const { px, py } = cellCenter(this, cellX, cellY);
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2, speed = 0.6 + Math.random() * 2.2;
      this.particles.push({ px, py, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 0.6,
                            r: 1.5 + Math.random() * 2.4, life: 1, color });
    }
  }

  markExplored() {
    const r = Math.ceil(this.lightRadius);
    for (let y = this.player.y - r; y <= this.player.y + r; y++)
      for (let x = this.player.x - r; x <= this.player.x + r; x++)
        if (Math.hypot(x - this.player.x, y - this.player.y) <= this.lightRadius + 0.4 &&
            x >= 0 && y >= 0 && x < this.maze.cols && y < this.maze.rows)
          this.explored.add(x + ',' + y);
  }

  // ---------- per-frame update ----------
  update(dt, now) {
    // Smooth glide toward the logical cell.
    const p = this.player;
    p.renderX += (p.x - p.renderX) * Math.min(1, dt * 14);
    p.renderY += (p.y - p.renderY) * Math.min(1, dt * 14);
    for (const particle of this.particles) {
      particle.px += particle.vx; particle.py += particle.vy;
      particle.vy += 0.03; particle.life -= dt * 1.4;
    }
    this.particles = this.particles.filter(pt => pt.life > 0);
    if (this.screen !== 'playing') return;

    this.elapsed += dt;
    if (this.level.timeLimit && this.elapsed >= this.level.timeLimit) {
      this.screen = 'timeUp'; audio.hurt(); return;
    }
    // Click-to-pathfind queue.
    this.moveCooldown -= dt;
    if (this.pathQueue.length && this.moveCooldown <= 0) {
      const next = this.pathQueue[0];
      const dx = next.x - this.player.x, dy = next.y - this.player.y;
      if (Math.abs(dx) + Math.abs(dy) === 1) {
        this.pathQueue.shift(); this.pathHint = this.pathQueue.slice();
        this.tryMove(dx, dy);
        this.moveCooldown = this.hasteUntil > now && keys.has('shift') ? 0.07 : 0.16;
      } else { this.pathQueue = []; this.pathHint = []; }
    }
    // Hazards wander on their own clock.
    this.hazardTimer += dt;
    if (this.hazardTimer > 0.85 && this.frozenUntil <= now) {
      this.hazardTimer = 0;
      for (const hazard of [...this.flames, ...this.shadows]) this.wander(hazard);
      this.checkHazards();
    }
    // Exit portal sparkles.
    if (this.exitOpen && Math.random() < 0.35) this.burst(this.maze.exit.x, this.maze.exit.y, '#7dffb0', 1);
  }

  wander(hazard) {
    const options = DIRS.filter(d => this.cellKind(hazard.x + d.dx, hazard.y + d.dy) === '.');
    if (!options.length) return;
    // Shadows drift toward Luma when close; flames just roam.
    let choice;
    const near = Math.abs(hazard.x - this.player.x) + Math.abs(hazard.y - this.player.y) <= 6;
    if (hazard.kind === 'shadow' && near && Math.random() < 0.7) {
      choice = options.reduce((best, d) =>
        Math.abs(hazard.x + d.dx - this.player.x) + Math.abs(hazard.y + d.dy - this.player.y) <
        Math.abs(hazard.x + best.dx - this.player.x) + Math.abs(hazard.y + best.dy - this.player.y) ? d : best, options[0]);
    } else choice = options[Math.floor(Math.random() * options.length)];
    hazard.x += choice.dx; hazard.y += choice.dy;
  }

  // Screenshot staging: real game states, posed for the camera.
  stageShot(mode) {
    if (mode === 'cover') {
      this.setupLevel(5);                       // Heart of the Hollow: everything on show
      this.screen = 'playing';
      this.elapsed = 96; this.steps = 148;
      this.lightRadius = 5.2;
      this.inventory = { reveal: 2, haste: 1, freeze: 1, key: 1 };
      this.revealUntil = performance.now() + 600000;
      for (let y = 0; y < this.maze.rows; y++) for (let x = 0; x < this.maze.cols; x++) this.explored.add(x + ',' + y);
      const crystals = this.pickups.filter(p => p.kind === 'crystal');
      crystals.slice(0, 3).forEach(p => { p.taken = true; });
      this.pickups.filter(p => p.kind === 'star').slice(0, 2).forEach(p => { p.taken = true; });
      this.say('Reveal flare! The whole maze remembers itself — crystals, flames, shadow and the sealed exit.');
      this.movePlayerNearCenter();
    } else if (mode === 'play') {
      this.setupLevel(2);                       // Ember Hall by lantern light
      this.screen = 'playing';
      this.elapsed = 74; this.steps = 96; this.lightRadius = 4.9;
      this.inventory = { reveal: 1, haste: 1, freeze: 1, key: 0 };
      this.pickups.filter(p => p.kind === 'crystal').slice(0, 1).forEach(p => { p.taken = true; });
      this.movePlayerNearCenter();
      // Pose a flame and a crystal inside the lantern light for the camera.
      const nearCell = (dx, dy) => {
        for (let r = 0; r < 6; r++)
          for (let y = this.player.y - r; y <= this.player.y + r; y++)
            for (let x = this.player.x - r; x <= this.player.x + r; x++)
              if (Math.abs(x - (this.player.x + dx)) + Math.abs(y - (this.player.y + dy)) <= r &&
                  this.cellKind(x, y) === '.' && !(x === this.player.x && y === this.player.y))
                return { x, y };
        return null;
      };
      const flameSpot = nearCell(3, 1), crystalSpot = nearCell(-3, -2);
      if (flameSpot && this.flames[0]) { this.flames[0].x = flameSpot.x; this.flames[0].y = flameSpot.y; }
      const looseCrystal = this.pickups.find(p => p.kind === 'crystal' && !p.taken);
      if (crystalSpot && looseCrystal) { looseCrystal.x = crystalSpot.x; looseCrystal.y = crystalSpot.y; }
      // Explored trail from the entrance, so the minimap shows a journey.
      const trail = bfsPath(this.maze.cols, this.maze.rows, this.maze.start, this.player,
        (x, y) => this.cellKind(x, y) === '.') || [];
      for (const step of trail)
        for (let y = step.y - 2; y <= step.y + 2; y++)
          for (let x = step.x - 2; x <= step.x + 2; x++)
            if (x >= 0 && y >= 0 && x < this.maze.cols && y < this.maze.rows)
              this.explored.add(x + ',' + y);
      this.markExplored();
      this.say('Wandering flames burn +5s. Freeze them, or slip past between patrols.');
    } else if (mode === 'exit') {
      this.setupLevel(3);                       // Mirror Gallery, exit wide open
      this.screen = 'playing';
      this.elapsed = 132; this.steps = 171; this.lightRadius = 5.0;
      this.inventory = { reveal: 1, haste: 0, freeze: 1, key: 1 };
      this.pickups.filter(p => p.kind === 'crystal').forEach(p => { p.taken = true; });
      this.exitOpen = true;
      const near = bfsPath(this.maze.cols, this.maze.rows, this.maze.exit, this.maze.start,
        (x, y) => this.cellKind(x, y) === '.') || [];
      const spot = near[Math.min(4, near.length - 1)] || this.maze.start;
      this.player.x = spot.x; this.player.y = spot.y;
      this.player.renderX = spot.x; this.player.renderY = spot.y;
      this.markExplored();
      this.say('The last crystal sings — the exit portal is open! Follow the compass.');
    } else if (mode === 'win') {
      this.setupLevel(5);
      this.totals = { time: 743, steps: 1086, crystals: 21, stars: 15, starTotal: 17 };
      this.best = { time: 743, steps: 1086, stars: 15 };
      this.screen = 'victory';
    }
  }

  movePlayerNearCenter() {
    const cx = Math.floor(this.maze.cols / 2), cy = Math.floor(this.maze.rows / 2);
    let best = this.maze.start, bestD = Infinity;
    for (let y = 1; y < this.maze.rows - 1; y++) for (let x = 1; x < this.maze.cols - 1; x++) {
      if (this.cellKind(x, y) !== '.') continue;
      const d = Math.abs(x - cx) + Math.abs(y - cy);
      if (d < bestD) { bestD = d; best = { x, y }; }
    }
    this.player.x = best.x; this.player.y = best.y;
    this.player.renderX = best.x; this.player.renderY = best.y;
    this.markExplored();
  }
}

function loadBest() {
  try { return JSON.parse(localStorage.getItem('lantern-hollow-best')); } catch { return null; }
}
function saveBest(best) {
  try { localStorage.setItem('lantern-hollow-best', JSON.stringify(best)); } catch { /* private mode */ }
}

const game = new Game();
window.__lanternHollow = game;   // handy for automated play-testing
const keys = new Set();
let keyCooldown = 0;

const KEY_DIRS = {
  arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1],
  arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0],
};

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
  audio.ensure();
  keys.add(key);
  if (key === 'enter' || key === ' ') { confirmScreen(); return; }
  if (key === 'm') { game.say(audio.toggleMute() ? 'Sound off.' : 'Sound on.'); return; }
  if (key === 'p') {
    if (game.screen === 'playing') game.screen = 'paused';
    else if (game.screen === 'paused') game.screen = 'playing';
    return;
  }
  if (key === 'r') game.useTool('reveal');
  if (key === 'f') game.useTool('freeze');
  if (key === 'e') game.usePortal();
  if (key === 'shift' && game.screen === 'playing' && game.hasteUntil <= performance.now() && game.inventory.haste > 0) {
    game.useTool('haste');
  }
});
window.addEventListener('keyup', (event) => keys.delete(event.key.toLowerCase()));

function confirmScreen() {
  if (game.screen === 'title') game.startRun();
  else if (game.screen === 'intro') game.beginLevel();
  else if (game.screen === 'levelDone') game.advance();
  else if (game.screen === 'victory') { game.screen = 'title'; game.setupLevel(0); }
  else if (game.screen === 'timeUp') { game.setupLevel(game.levelIndex); game.screen = 'intro'; }
  else if (game.screen === 'paused') game.screen = 'playing';
}

canvas.addEventListener('click', (event) => {
  audio.ensure();
  const rect = canvas.getBoundingClientRect();
  const mx = (event.clientX - rect.left) * (1280 / rect.width);
  const my = (event.clientY - rect.top) * (720 / rect.height);
  if (game.screen !== 'playing') { confirmScreen(); return; }
  // Tool belt clicks.
  for (let i = 0; i < TOOL_SLOTS.length; i++) {
    const r = toolSlotRect(i);
    if (mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h) {
      const kind = TOOL_SLOTS[i];
      if (kind === 'haste' && game.hasteUntil <= performance.now()) game.useTool('haste');
      else game.useTool(kind);
      return;
    }
  }
  // Board click: pathfind there.
  const s = cellSize(game);
  const { ox, oy } = cellCenter(game, 0, 0);
  const cx = Math.floor((mx - ox) / s), cy = Math.floor((my - oy) / s);
  if (cx < 0 || cy < 0 || cx >= game.maze.cols || cy >= game.maze.rows) return;
  if (cx === game.player.x && cy === game.player.y) { game.usePortal(); return; }
  const path = bfsPath(game.maze.cols, game.maze.rows, game.player, { x: cx, y: cy },
    (x, y) => game.passable(x, y, true));
  if (path && path.length) {
    game.pathQueue = path; game.pathHint = path.slice();
    game.say('Luma picks her way there, lantern first.');
  } else {
    game.say(game.cellKind(cx, cy) === '#' ? 'No path through solid dark.' : 'That way is shut — for now.');
  }
});

let lastFrame = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  // Held-key movement with a gentle repeat rate (faster while sprinting).
  keyCooldown -= dt;
  if (game.screen === 'playing' && keyCooldown <= 0) {
    for (const [key, [dx, dy]] of Object.entries(KEY_DIRS)) {
      if (keys.has(key)) {
        game.pathQueue = []; game.pathHint = [];
        game.tryMove(dx, dy);
        const sprinting = keys.has('shift') && game.hasteUntil > now;
        keyCooldown = sprinting ? 0.075 : 0.155;
        break;
      }
    }
  }
  game.update(dt, now);
  drawScene(ctx, game, now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
