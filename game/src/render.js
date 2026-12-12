// All drawing for Lantern Hollow. The board is rendered cell by cell so
// lantern light can decide, per cell, whether a wall exists visually:
// bright inside the light, a faint memory where explored, pure dark
// beyond. The side panel carries minimap, counters and the tool belt.

import { BOARD, PANEL, TOOL_INFO, formatTime } from './config.js';

export function cellSize(state) { return BOARD.size / Math.max(state.maze.cols, state.maze.rows); }
export function cellCenter(state, x, y) {
  const s = cellSize(state);
  const ox = BOARD.x + (BOARD.size - s * state.maze.cols) / 2;
  const oy = BOARD.y + (BOARD.size - s * state.maze.rows) / 2;
  return { px: ox + (x + 0.5) * s, py: oy + (y + 0.5) * s, s, ox, oy };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function drawScene(ctx, state, now) {
  const theme = state.level.theme;
  const grad = ctx.createRadialGradient(420, 360, 80, 640, 360, 900);
  grad.addColorStop(0, theme.floorAlt); grad.addColorStop(1, theme.bg);
  ctx.fillStyle = grad; ctx.fillRect(0, 0, 1280, 720);
  drawFireflies(ctx, state, now);
  drawHeader(ctx, state);
  drawBoard(ctx, state, now);
  drawPanel(ctx, state, now);
  if (state.screen === 'title') drawTitle(ctx, state, now);
  if (state.screen === 'intro') drawIntroCard(ctx, state);
  if (state.screen === 'paused') drawOverlay(ctx, 'Paused', 'Press P or click to keep walking the dark.');
  if (state.screen === 'levelDone') drawLevelDone(ctx, state);
  if (state.screen === 'victory') drawVictory(ctx, state);
  if (state.screen === 'timeUp') drawOverlay(ctx, 'The hollow closed its hand',
    'Time ran out on ' + state.level.name + '. Press Enter to try this level again.');
}

function drawFireflies(ctx, state, now) {
  ctx.save();
  for (let i = 0; i < 42; i++) {
    const seed = i * 137.5;
    const x = (seed * 7.3 + Math.sin(now / 2400 + i) * 26) % 1280;
    const y = (seed * 3.1 + Math.cos(now / 3100 + i * 1.7) * 20) % 720;
    const tw = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(now / 700 + i * 2.3));
    ctx.fillStyle = 'rgba(255,224,150,' + (tw * 0.5).toFixed(3) + ')';
    ctx.beginPath(); ctx.arc(x, y, 1.6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawHeader(ctx, state) {
  ctx.save();
  ctx.fillStyle = '#f5e6c4';
  ctx.font = '700 34px Georgia, serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText('🏮 Lantern Hollow', 36, 44);
  ctx.font = 'italic 16px Georgia, serif'; ctx.fillStyle = 'rgba(245,230,196,0.72)';
  ctx.fillText(state.level.name + ' — ' + state.level.subtitle, 38, 74);
  ctx.textAlign = 'right';
  ctx.font = '700 20px Georgia, serif'; ctx.fillStyle = state.level.theme.accent;
  ctx.fillText('Level ' + (state.levelIndex + 1) + ' / 6', 1244, 40);
  ctx.restore();
}

function lightAt(state, x, y) {
  if (state.revealUntil > performance.now()) return 1;
  const dx = x - state.player.x, dy = y - state.player.y;
  const dist = Math.hypot(dx, dy);
  const radius = state.lightRadius;
  if (dist <= radius - 1.2) return 1;
  if (dist >= radius + 0.6) return 0;
  return 1 - (dist - (radius - 1.2)) / 1.8;
}

function drawBoard(ctx, state, now) {
  const { maze, level } = state;
  const theme = level.theme;
  const s = cellSize(state);
  const { ox, oy } = cellCenter(state, 0, 0);
  ctx.save();
  roundRect(ctx, BOARD.x - 10, BOARD.y - 10, BOARD.size + 20, BOARD.size + 20, 18);
  ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,214,150,0.25)'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.beginPath(); ctx.rect(BOARD.x, BOARD.y, BOARD.size, BOARD.size); ctx.clip();

  for (let y = 0; y < maze.rows; y++) for (let x = 0; x < maze.cols; x++) {
    const kind = maze.grid[y][x];
    const px = ox + x * s, py = oy + y * s;
    const light = lightAt(state, x, y);
    const explored = state.explored.has(x + ',' + y);
    if (light <= 0 && !explored) { ctx.fillStyle = theme.fog; ctx.fillRect(px, py, s + 1, s + 1); continue; }
    const dim = light > 0 ? 0.35 + 0.65 * light : 0.30;
    ctx.globalAlpha = dim;
    if (kind === '#' || (kind === 'S' && !state.secretOpen)) {
      ctx.fillStyle = theme.wall; ctx.fillRect(px, py, s + 1, s + 1);
      ctx.fillStyle = theme.wallTop; ctx.fillRect(px, py, s + 1, Math.max(2, s * 0.22));
      if (kind === 'S' && light > 0.4) {   // a shimmer hints the secret is near opening
        ctx.fillStyle = theme.accent;
        ctx.globalAlpha = dim * (0.35 + 0.3 * Math.sin(now / 300 + x + y));
        ctx.fillRect(px + s * 0.42, py + s * 0.42, s * 0.16, s * 0.16);
      }
    } else {
      ctx.fillStyle = (x + y) % 2 ? theme.floor : theme.floorAlt;
      ctx.fillRect(px, py, s + 1, s + 1);
      if (level.mechanic === 'ice' || level.mechanic === 'heart') drawIce(ctx, px, py, s, x, y);
      if (kind === 'G') drawGate(ctx, px, py, s, theme);
      if (kind === 'S') drawSecretFloor(ctx, px, py, s, theme);
    }
    ctx.globalAlpha = 1;
    if (light > 0 && light < 1) { ctx.fillStyle = theme.fog; ctx.globalAlpha = (1 - light) * 0.85; ctx.fillRect(px, py, s + 1, s + 1); ctx.globalAlpha = 1; }
    if (light <= 0 && explored) { ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(px, py, s + 1, s + 1); }
  }

  drawPathHint(ctx, state);
  drawPickups(ctx, state, now);
  drawPortals(ctx, state, now);
  drawExit(ctx, state, now);
  drawHazards(ctx, state, now);
  drawParticles(ctx, state);
  drawPlayer(ctx, state, now);
  drawLanternGlow(ctx, state, now);
  ctx.restore();
}

function drawIce(ctx, px, py, s, x, y) {
  // Same fixed ice-patch pattern the movement rules use (main.js isIce).
  if (x <= 2 && y <= 2) return;
  if ((x * 31 + y * 17) % 5 >= 2) return;
  ctx.fillStyle = 'rgba(170,220,255,0.28)';
  ctx.fillRect(px + 1, py + 1, s - 2, s - 2);
  ctx.strokeStyle = 'rgba(210,240,255,0.65)'; ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(px + s * 0.2, py + s * 0.75); ctx.lineTo(px + s * 0.55, py + s * 0.35);
  ctx.lineTo(px + s * 0.8, py + s * 0.55); ctx.stroke();
}

function drawGate(ctx, px, py, s, theme) {
  ctx.fillStyle = '#3a2c18'; ctx.fillRect(px + 1, py + 1, s - 2, s - 2);
  ctx.strokeStyle = '#c9a24d'; ctx.lineWidth = Math.max(1.5, s * 0.07);
  for (let i = 1; i <= 3; i++) {
    ctx.beginPath(); ctx.moveTo(px + s * i / 4, py + 2); ctx.lineTo(px + s * i / 4, py + s - 2); ctx.stroke();
  }
  ctx.fillStyle = '#ffd98a';
  ctx.beginPath(); ctx.arc(px + s / 2, py + s / 2, s * 0.14, 0, Math.PI * 2); ctx.fill();
}

function drawSecretFloor(ctx, px, py, s, theme) {
  ctx.strokeStyle = theme.accent; ctx.lineWidth = 1.4;
  ctx.setLineDash([4, 3]); ctx.strokeRect(px + 3, py + 3, s - 6, s - 6); ctx.setLineDash([]);
}

function drawPathHint(ctx, state) {
  if (!state.pathHint || !state.pathHint.length) return;
  ctx.save(); ctx.fillStyle = 'rgba(255,232,170,0.8)';
  for (const step of state.pathHint) {
    const { px, py, s } = cellCenter(state, step.x, step.y);
    ctx.beginPath(); ctx.arc(px, py, Math.max(2, s * 0.1), 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function visible(state, item) {
  return lightAt(state, item.x, item.y) > 0.15 || state.revealUntil > performance.now();
}

function drawPickups(ctx, state, now) {
  ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const bob = Math.sin(now / 380) * 2;
  for (const item of state.pickups) {
    if (item.taken || !visible(state, item)) continue;
    const { px, py, s } = cellCenter(state, item.x, item.y);
    const r = s * 0.34;
    if (item.kind === 'crystal') {
      ctx.fillStyle = '#7ae7ff'; ctx.strokeStyle = '#e8fbff'; ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(px, py - r + bob); ctx.lineTo(px + r * 0.7, py + bob);
      ctx.lineTo(px, py + r + bob); ctx.lineTo(px - r * 0.7, py + bob); ctx.closePath();
      ctx.fill(); ctx.stroke();
    } else if (item.kind === 'star') {
      ctx.fillStyle = '#ffe08a'; ctx.font = Math.round(s * 0.8) + 'px Georgia, serif';
      ctx.fillText('★', px, py + bob);
    } else if (item.kind === 'shard') {
      const g = ctx.createRadialGradient(px, py + bob, 1, px, py + bob, r * 1.6);
      g.addColorStop(0, 'rgba(255,240,190,0.95)'); g.addColorStop(1, 'rgba(255,210,110,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(px, py + bob, r * 1.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff3c9'; ctx.beginPath(); ctx.arc(px, py + bob, r * 0.42, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(20,16,8,0.85)';
      ctx.beginPath(); ctx.arc(px, py + bob, r * 1.05, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ffd98a'; ctx.lineWidth = 1.4; ctx.stroke();
      ctx.fillStyle = '#ffe9b0'; ctx.font = '700 ' + Math.round(s * 0.62) + 'px Georgia, serif';
      ctx.fillText(TOOL_INFO[item.kind].glyph, px, py + bob + 1);
    }
  }
  ctx.restore();
}

function drawPortals(ctx, state, now) {
  ctx.save();
  for (const portal of state.portals) {
    if (!visible(state, portal)) continue;
    const { px, py, s } = cellCenter(state, portal.x, portal.y);
    const pulse = 0.8 + 0.2 * Math.sin(now / 260 + portal.pair * 2);
    for (let ring = 3; ring >= 1; ring--) {
      ctx.strokeStyle = portal.color; ctx.globalAlpha = 0.35 + ring * 0.18;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(px, py, s * 0.14 * ring * pulse, s * 0.19 * ring * pulse, now / 1400, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

function drawExit(ctx, state, now) {
  const { px, py, s } = cellCenter(state, state.maze.exit.x, state.maze.exit.y);
  const open = state.exitOpen;
  const seen = visible(state, state.maze.exit) || state.explored.has(state.maze.exit.x + ',' + state.maze.exit.y);
  ctx.save();
  if (!seen && state.screen === 'playing') { ctx.restore(); return; }
  const breathe = 1 + 0.10 * Math.sin(now / 420);
  const g = ctx.createRadialGradient(px, py, 2, px, py, s * 1.5 * breathe);
  g.addColorStop(0, open ? 'rgba(190,255,220,0.95)' : 'rgba(160,170,190,0.55)');
  g.addColorStop(0.55, open ? 'rgba(90,230,170,0.45)' : 'rgba(110,120,145,0.28)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(px, py, s * 1.5 * breathe, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = open ? '#baffd9' : '#9aa6ba'; ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.ellipse(px, py, s * 0.30 * breathe, s * 0.44 * breathe, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = open ? '#eafff2' : '#c7d0df';
  ctx.font = '700 ' + Math.max(11, Math.round(s * 0.42)) + 'px Georgia, serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(open ? 'EXIT' : '🔒', px, py);
  ctx.restore();
}

function drawHazards(ctx, state, now) {
  ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const flame of state.flames) {
    if (!visible(state, flame)) continue;
    const { px, py, s } = cellCenter(state, flame.x, flame.y);
    const flick = 1 + 0.16 * Math.sin(now / 90 + flame.x * 3 + flame.y);
    const g = ctx.createRadialGradient(px, py, 1, px, py, s * 0.85 * flick);
    g.addColorStop(0, 'rgba(255,236,170,0.95)'); g.addColorStop(0.45, 'rgba(255,140,50,0.75)');
    g.addColorStop(1, 'rgba(200,50,10,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(px, py, s * 0.85 * flick, 0, Math.PI * 2); ctx.fill();
    ctx.font = Math.round(s * 0.85) + 'px Georgia, serif';
    ctx.fillText(state.frozenUntil > now ? '❄' : '🔥', px, py);
  }
  for (const shadow of state.shadows) {
    if (!visible(state, shadow)) continue;
    const { px, py, s } = cellCenter(state, shadow.x, shadow.y);
    ctx.fillStyle = 'rgba(8,4,14,0.88)';
    ctx.beginPath(); ctx.ellipse(px, py + s * 0.06, s * 0.34, s * 0.42, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,120,200,0.65)'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.fillStyle = '#ff9fd0';
    ctx.beginPath(); ctx.arc(px - s * 0.12, py - s * 0.08, s * 0.055, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(px + s * 0.12, py - s * 0.08, s * 0.055, 0, Math.PI * 2); ctx.fill();
    if (state.frozenUntil > now) { ctx.font = Math.round(s * 0.7) + 'px Georgia, serif'; ctx.fillText('❄', px, py - s * 0.4); }
  }
  ctx.restore();
}

function drawParticles(ctx, state) {
  ctx.save();
  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.px, p.py, p.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawPlayer(ctx, state, now) {
  const p = state.player;
  const { s } = cellCenter(state, 0, 0);
  const { px, py } = cellCenter(state, p.renderX, p.renderY);
  const bob = Math.sin(now / 300) * s * 0.05;
  ctx.save();
  // Luma, the firefly sprite: warm body, translucent wings, held lantern.
  ctx.fillStyle = 'rgba(220,240,255,0.55)';
  const flap = Math.sin(now / 60) * 0.35;
  ctx.beginPath(); ctx.ellipse(px - s * 0.30, py - s * 0.18 + bob, s * 0.30, s * 0.13, -0.6 - flap, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(px + s * 0.30, py - s * 0.18 + bob, s * 0.30, s * 0.13, 0.6 + flap, 0, Math.PI * 2); ctx.fill();
  const body = ctx.createRadialGradient(px - s * 0.1, py - s * 0.12 + bob, 2, px, py + bob, s * 0.42);
  body.addColorStop(0, '#fff6d8'); body.addColorStop(0.6, '#ffd98a'); body.addColorStop(1, '#e8a94e');
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.arc(px, py + bob, s * 0.34, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#3a2a12';
  ctx.beginPath(); ctx.arc(px - s * 0.12, py - s * 0.05 + bob, s * 0.05, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(px + s * 0.12, py - s * 0.05 + bob, s * 0.05, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#3a2a12'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(px, py + s * 0.06 + bob, s * 0.13, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
  // The lantern itself, swinging gently at her side.
  const lx = px + s * 0.44, ly = py + s * 0.22 + Math.sin(now / 420) * s * 0.05;
  ctx.strokeStyle = '#8a6a30'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(px + s * 0.24, py + s * 0.08 + bob); ctx.lineTo(lx, ly - s * 0.2); ctx.stroke();
  ctx.fillStyle = '#ffedb8'; ctx.strokeStyle = '#b98a3c';
  roundRect(ctx, lx - s * 0.13, ly - s * 0.18, s * 0.26, s * 0.36, 4); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#ff9d3c';
  ctx.beginPath(); ctx.arc(lx, ly, s * 0.07, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawLanternGlow(ctx, state, now) {
  const { px, py, s } = cellCenter(state, state.player.renderX, state.player.renderY);
  const radius = state.lightRadius * s * (1 + 0.02 * Math.sin(now / 500));
  const g = ctx.createRadialGradient(px, py, s * 0.4, px, py, radius);
  g.addColorStop(0, 'rgba(255,224,150,0.20)');
  g.addColorStop(0.7, 'rgba(255,205,120,0.07)');
  g.addColorStop(1, 'rgba(255,205,120,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(px, py, radius, 0, Math.PI * 2); ctx.fill();
}

function drawPanel(ctx, state, now) {
  const theme = state.level.theme;
  ctx.save();
  roundRect(ctx, PANEL.x, PANEL.y + 56, PANEL.width, PANEL.height - 56, 18);
  ctx.fillStyle = 'rgba(10,12,20,0.62)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,214,150,0.22)'; ctx.lineWidth = 1.5; ctx.stroke();

  drawMinimap(ctx, state);
  const statsY = PANEL.y + 56 + 268;
  const crystals = state.pickups.filter(p => p.kind === 'crystal');
  const gotCrystals = crystals.filter(p => p.taken).length;
  const stars = state.pickups.filter(p => p.kind === 'star');
  const gotStars = stars.filter(p => p.taken).length;
  const rows = [
    ['⏱ Time', formatTime(state.elapsed) + (state.level.timeLimit ? ' / ' + formatTime(state.level.timeLimit) : '')],
    ['👣 Steps', String(state.steps)],
    ['◆ Crystals', gotCrystals + ' / ' + crystals.length + (state.exitOpen ? '  — exit open!' : '')],
    ['★ Stars', gotStars + ' / ' + stars.length],
    ['🏮 Light', state.lightRadius.toFixed(1) + (state.secretOpen ? '  — secrets open' : '')],
  ];
  ctx.textBaseline = 'middle';
  rows.forEach(([label, value], i) => {
    const y = statsY + i * 31;
    ctx.textAlign = 'left'; ctx.font = '600 19px Georgia, serif'; ctx.fillStyle = 'rgba(245,230,196,0.85)';
    ctx.fillText(label, PANEL.x + 28, y);
    ctx.textAlign = 'right'; ctx.font = '700 20px Georgia, serif';
    ctx.fillStyle = label.includes('Time') && state.level.timeLimit && state.elapsed > state.level.timeLimit - 30
      ? '#ff9a8a' : theme.accent;
    ctx.fillText(value, PANEL.x + PANEL.width - 28, y);
  });

  drawToolBelt(ctx, state, now);
  ctx.textAlign = 'left'; ctx.font = 'italic 15.5px Georgia, serif'; ctx.fillStyle = 'rgba(245,230,196,0.78)';
  wrapText(ctx, state.message || state.level.hint, PANEL.x + 28, PANEL.y + PANEL.height - 44, PANEL.width - 56, 21);
  ctx.restore();
}

function drawMinimap(ctx, state) {
  const { maze } = state;
  const box = { x: PANEL.x + 28, y: PANEL.y + 84, size: 232 };
  const s = box.size / Math.max(maze.cols, maze.rows);
  ctx.save();
  ctx.font = '700 16px Georgia, serif'; ctx.fillStyle = 'rgba(245,230,196,0.9)';
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText('Map — fills as you explore', box.x, box.y - 14);
  roundRect(ctx, box.x - 6, box.y - 6, box.size + 12, box.size + 12, 10);
  ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,214,150,0.2)'; ctx.stroke();
  for (let y = 0; y < maze.rows; y++) for (let x = 0; x < maze.cols; x++) {
    if (!state.explored.has(x + ',' + y) && state.revealUntil <= performance.now()) continue;
    const kind = maze.grid[y][x];
    ctx.fillStyle = kind === '#' ? 'rgba(210,190,150,0.55)'
      : kind === 'G' ? '#c9a24d' : kind === 'S' ? state.level.theme.accent : 'rgba(120,140,160,0.35)';
    ctx.fillRect(box.x + x * s, box.y + y * s, Math.ceil(s), Math.ceil(s));
  }
  const dot = (cell, color, r) => {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(box.x + (cell.x + 0.5) * s, box.y + (cell.y + 0.5) * s, r, 0, Math.PI * 2); ctx.fill();
  };
  if (state.explored.has(maze.exit.x + ',' + maze.exit.y) || state.revealUntil > performance.now()) {
    dot(maze.exit, state.exitOpen ? '#7dffb0' : '#aab6c8', 5);
  }
  dot(state.player, '#ffd98a', 4.5);
  // Objective compass beside the map: crystals, then the exit.
  const compassX = PANEL.x + PANEL.width - 118, compassY = box.y + 76;
  ctx.strokeStyle = 'rgba(255,214,150,0.4)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(compassX, compassY, 52, 0, Math.PI * 2); ctx.stroke();
  ctx.font = '700 14px Georgia, serif'; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(245,230,196,0.85)';
  ctx.fillText(state.exitOpen ? 'EXIT' : '◆', compassX, compassY - 66);
  const target = state.compassTarget();
  if (target) {
    const angle = Math.atan2(target.y - state.player.y, target.x - state.player.x);
    ctx.save(); ctx.translate(compassX, compassY); ctx.rotate(angle);
    ctx.fillStyle = state.exitOpen ? '#7dffb0' : '#7ae7ff';
    ctx.beginPath(); ctx.moveTo(44, 0); ctx.lineTo(16, -11); ctx.lineTo(16, 11); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  ctx.font = '15px Georgia, serif'; ctx.fillStyle = 'rgba(245,230,196,0.75)';
  ctx.fillText(state.exitOpen ? 'to the exit' : 'to a crystal', compassX, compassY + 72);
  ctx.font = '14.5px Georgia, serif'; ctx.fillStyle = 'rgba(245,230,196,0.62)';
  ctx.fillText('WASD / click to move', compassX, compassY + 104);
  ctx.fillText('Shift sprint · E portal', compassX, compassY + 126);
  ctx.fillText('P pause · M mute', compassX, compassY + 148);
  ctx.restore();
}

export const TOOL_SLOTS = ['reveal', 'haste', 'freeze', 'key'];
export function toolSlotRect(index) {
  return { x: PANEL.x + 28 + index * 136, y: PANEL.y + 56 + 268 + 5 * 31 + 2, w: 124, h: 72 };
}

function drawToolBelt(ctx, state, now) {
  ctx.save(); ctx.textBaseline = 'middle';
  TOOL_SLOTS.forEach((kind, i) => {
    const r = toolSlotRect(i);
    const count = state.inventory[kind] || 0;
    const active = (kind === 'freeze' && state.frozenUntil > now) ||
                   (kind === 'reveal' && state.revealUntil > now) ||
                   (kind === 'haste' && state.hasteUntil > now);
    roundRect(ctx, r.x, r.y, r.w, r.h, 12);
    ctx.fillStyle = active ? 'rgba(255,217,138,0.28)' : count ? 'rgba(255,255,255,0.07)' : 'rgba(255,255,255,0.03)';
    ctx.fill();
    ctx.strokeStyle = active ? '#ffd98a' : 'rgba(255,214,150,0.3)'; ctx.lineWidth = active ? 2.2 : 1.2; ctx.stroke();
    ctx.textAlign = 'center';
    ctx.font = '700 26px Georgia, serif'; ctx.fillStyle = count || active ? '#ffe9b0' : 'rgba(245,230,196,0.35)';
    ctx.fillText(TOOL_INFO[kind].glyph + ' ×' + count, r.x + r.w / 2, r.y + 24);
    ctx.font = '600 13.5px Georgia, serif'; ctx.fillStyle = 'rgba(245,230,196,0.85)';
    ctx.fillText(TOOL_INFO[kind].name, r.x + r.w / 2, r.y + 48);
    ctx.font = '12px Georgia, serif'; ctx.fillStyle = 'rgba(245,230,196,0.55)';
    ctx.fillText('[' + TOOL_INFO[kind].key + ']', r.x + r.w / 2, r.y + 64);
  });
  ctx.restore();
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '', cy = y;
  for (const word of words) {
    const trial = line ? line + ' ' + word : word;
    if (ctx.measureText(trial).width > maxWidth && line) { ctx.fillText(line, x, cy); line = word; cy += lineHeight; }
    else line = trial;
  }
  if (line) ctx.fillText(line, x, cy);
}

function dimScreen(ctx, alpha = 0.62) {
  ctx.fillStyle = 'rgba(4,6,12,' + alpha + ')'; ctx.fillRect(0, 0, 1280, 720);
}

function drawTitle(ctx, state, now) {
  dimScreen(ctx, 0.74);
  ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '90px Georgia, serif'; ctx.fillText('🏮', 640, 150 + Math.sin(now / 600) * 6);
  ctx.fillStyle = '#fbeecd'; ctx.font = '700 76px Georgia, serif';
  ctx.fillText('Lantern Hollow', 640, 252);
  ctx.font = 'italic 22px Georgia, serif'; ctx.fillStyle = 'rgba(251,238,205,0.88)';
  ctx.fillText('You are Luma, a firefly sprite. The living maze is dark —', 640, 312);
  ctx.fillText('walls exist only where your lantern light falls.', 640, 342);
  ctx.font = '19px Georgia, serif'; ctx.fillStyle = 'rgba(251,238,205,0.78)';
  const lines = [
    'Gather every ◆ crystal to wake the exit. Collect light shards to widen your lantern;',
    'hidden passages open when your light is strong enough.',
    '',
    'Move WASD / arrows · click a cell to pathfind · Shift sprint · R reveal · F freeze · E portal',
    'P pause · M mute · 6 levels: moss, ice, ember, mirrors, thorns, and the heart.',
  ];
  lines.forEach((line, i) => ctx.fillText(line, 640, 404 + i * 30));
  const pulse = 0.75 + 0.25 * Math.sin(now / 380);
  ctx.font = '700 27px Georgia, serif'; ctx.fillStyle = 'rgba(255,224,150,' + pulse.toFixed(3) + ')';
  ctx.fillText('Press Enter or click to light the lantern', 640, 606);
  if (state.best) {
    ctx.font = '17px Georgia, serif'; ctx.fillStyle = 'rgba(251,238,205,0.7)';
    ctx.fillText('Best full run: ' + formatTime(state.best.time) + ' · ' + state.best.steps + ' steps · ★ ' + state.best.stars, 640, 650);
  }
  ctx.restore();
}

function drawIntroCard(ctx, state) {
  dimScreen(ctx, 0.5);
  ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  roundRect(ctx, 340, 196, 600, 300, 22);
  ctx.fillStyle = 'rgba(12,14,24,0.92)'; ctx.fill();
  ctx.strokeStyle = state.level.theme.accent; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = state.level.theme.accent; ctx.font = '700 20px Georgia, serif';
  ctx.fillText('LEVEL ' + (state.levelIndex + 1) + ' OF 6', 640, 248);
  ctx.fillStyle = '#fbeecd'; ctx.font = '700 52px Georgia, serif';
  ctx.fillText(state.level.name, 640, 306);
  ctx.font = 'italic 20px Georgia, serif'; ctx.fillStyle = 'rgba(251,238,205,0.85)';
  ctx.fillText(state.level.story, 640, 358);
  ctx.font = '17.5px Georgia, serif'; ctx.fillStyle = 'rgba(251,238,205,0.75)';
  wrapTextCentered(ctx, state.level.hint, 640, 404, 520, 25);
  ctx.font = '700 21px Georgia, serif'; ctx.fillStyle = '#ffe08a';
  ctx.fillText('Press Enter or click to begin', 640, 466);
  ctx.restore();
}

function wrapTextCentered(ctx, text, cx, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '', cy = y;
  for (const word of words) {
    const trial = line ? line + ' ' + word : word;
    if (ctx.measureText(trial).width > maxWidth && line) { ctx.fillText(line, cx, cy); line = word; cy += lineHeight; }
    else line = trial;
  }
  if (line) ctx.fillText(line, cx, cy);
}

function drawOverlay(ctx, title, sub) {
  dimScreen(ctx, 0.6);
  ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fbeecd'; ctx.font = '700 52px Georgia, serif'; ctx.fillText(title, 640, 320);
  ctx.font = '20px Georgia, serif'; ctx.fillStyle = 'rgba(251,238,205,0.85)'; ctx.fillText(sub, 640, 386);
  ctx.restore();
}

function drawLevelDone(ctx, state) {
  dimScreen(ctx, 0.55);
  const r = state.lastResult;
  ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  roundRect(ctx, 370, 168, 540, 384, 22);
  ctx.fillStyle = 'rgba(12,14,24,0.94)'; ctx.fill();
  ctx.strokeStyle = '#7dffb0'; ctx.lineWidth = 2; ctx.stroke();
  ctx.font = '54px Georgia, serif'; ctx.fillText('✨', 640, 228);
  ctx.fillStyle = '#fbeecd'; ctx.font = '700 42px Georgia, serif';
  ctx.fillText(state.level.name + ' lit!', 640, 292);
  ctx.font = '21px Georgia, serif'; ctx.fillStyle = 'rgba(251,238,205,0.9)';
  const rows = [
    'Time  ' + formatTime(r.time) + '      Steps  ' + r.steps,
    '◆ Crystals  ' + r.crystals + ' / ' + r.crystalTotal + '      ★ Stars  ' + r.stars + ' / ' + r.starTotal,
    r.perfect ? '★ Perfect — every star found! Bonus light next level.' : 'The exit sighs shut behind you.',
  ];
  rows.forEach((row, i) => ctx.fillText(row, 640, 352 + i * 40));
  ctx.font = '700 22px Georgia, serif'; ctx.fillStyle = '#ffe08a';
  ctx.fillText(state.levelIndex >= 5 ? 'Press Enter for the ending' : 'Press Enter for the next level', 640, 500);
  ctx.restore();
}

function drawVictory(ctx, state) {
  dimScreen(ctx, 0.84);
  const t = state.totals;
  ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '76px Georgia, serif'; ctx.fillText('🏮✨🏮', 640, 140);
  ctx.fillStyle = '#fbeecd'; ctx.font = '700 60px Georgia, serif';
  ctx.fillText('The Hollow Is Lit', 640, 232);
  ctx.font = 'italic 21px Georgia, serif'; ctx.fillStyle = 'rgba(251,238,205,0.9)';
  ctx.fillText('Every corridor remembers its shape now, thanks to one small lantern.', 640, 288);
  ctx.font = '23px Georgia, serif';
  const rows = [
    'Total time  ' + formatTime(t.time) + '      Total steps  ' + t.steps,
    '◆ Crystals  ' + t.crystals + '      ★ Stars  ' + t.stars + ' / ' + t.starTotal +
      (t.stars === t.starTotal ? '  — a perfect constellation!' : ''),
    state.best ? 'Best run  ' + formatTime(state.best.time) + ' · ' + state.best.steps + ' steps' : '',
  ];
  rows.forEach((row, i) => { if (row) ctx.fillText(row, 640, 360 + i * 44); });
  ctx.font = '700 24px Georgia, serif'; ctx.fillStyle = '#ffe08a';
  ctx.fillText('Press Enter to walk the hollow again', 640, 540);
  ctx.restore();
}
