// Maze generation and pathfinding for Lantern Hollow.
// A seeded recursive-backtracker carves a perfect maze, then a few extra
// walls are knocked through so routes can loop — wrong turns cost time,
// not the whole run. Locked gates and secret passages are placed on real
// shortcut walls afterwards.

export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return function next() {
    state ^= state << 13; state >>>= 0;
    state ^= state >> 17;
    state ^= state << 5; state >>>= 0;
    return state / 4294967296;
  };
}

export const DIRS = [
  { dx: 0, dy: -1, name: 'up' },
  { dx: 1, dy: 0, name: 'right' },
  { dx: 0, dy: 1, name: 'down' },
  { dx: -1, dy: 0, name: 'left' },
];

const keyOf = (x, y) => x + ',' + y;

// Cell kinds: '#' wall, '.' floor, 'G' locked gate, 'S' secret passage.
export function generateMaze(level, seed) {
  const { cols, rows } = level;
  const rng = makeRng(seed);
  const grid = Array.from({ length: rows }, () => Array(cols).fill('#'));
  const stack = [[1, 1]];
  grid[1][1] = '.';
  while (stack.length) {
    const [cx, cy] = stack[stack.length - 1];
    const options = [];
    for (const d of DIRS) {
      const nx = cx + d.dx * 2, ny = cy + d.dy * 2;
      if (nx > 0 && ny > 0 && nx < cols - 1 && ny < rows - 1 && grid[ny][nx] === '#') {
        options.push([nx, ny, cx + d.dx, cy + d.dy]);
      }
    }
    if (!options.length) { stack.pop(); continue; }
    const [nx, ny, wx, wy] = options[Math.floor(rng() * options.length)];
    grid[wy][wx] = '.'; grid[ny][nx] = '.';
    stack.push([nx, ny]);
  }
  // Knock through a handful of walls to create loops and shortcuts.
  const loops = Math.floor(cols * rows / 55);
  for (let i = 0, tries = 0; i < loops && tries < loops * 30; tries++) {
    const x = 1 + Math.floor(rng() * (cols - 2));
    const y = 1 + Math.floor(rng() * (rows - 2));
    if (grid[y][x] !== '#') continue;
    const horiz = grid[y][x - 1] === '.' && grid[y][x + 1] === '.';
    const vert = grid[y - 1][x] === '.' && grid[y + 1][x] === '.';
    if (horiz !== vert) { grid[y][x] = '.'; i++; }
  }
  const start = { x: 1, y: 1 };
  const exit = farthestCell(grid, cols, rows, start);
  placeSpecialWalls(grid, cols, rows, rng, 'G', level.gates || 0);
  placeSpecialWalls(grid, cols, rows, rng, 'S', level.secrets || 0);
  return { grid, cols, rows, start, exit, rng };
}

// Gates and secrets sit on walls joining two floors: opening one is a
// genuine shortcut, never decoration.
function placeSpecialWalls(grid, cols, rows, rng, kind, count) {
  const candidates = [];
  for (let y = 1; y < rows - 1; y++) for (let x = 1; x < cols - 1; x++) {
    if (grid[y][x] !== '#') continue;
    const horiz = grid[y][x - 1] === '.' && grid[y][x + 1] === '.';
    const vert = grid[y - 1][x] === '.' && grid[y + 1][x] === '.';
    if (horiz !== vert) candidates.push([x, y]);
  }
  shuffle(candidates, rng);
  for (let i = 0; i < Math.min(count, candidates.length); i++) {
    const [x, y] = candidates[i];
    grid[y][x] = kind;
  }
}

export function shuffle(list, rng) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

// passable(x, y) decides what counts as open for this search.
export function bfsPath(cols, rows, from, to, passable) {
  if (from.x === to.x && from.y === to.y) return [];
  const prev = new Map([[keyOf(from.x, from.y), null]]);
  const queue = [from];
  while (queue.length) {
    const cur = queue.shift();
    for (const d of DIRS) {
      const nx = cur.x + d.dx, ny = cur.y + d.dy;
      const k = keyOf(nx, ny);
      if (prev.has(k) || !passable(nx, ny)) continue;
      prev.set(k, cur);
      if (nx === to.x && ny === to.y) {
        const path = [];
        let node = { x: nx, y: ny };
        while (node && !(node.x === from.x && node.y === from.y)) {
          path.unshift(node); node = prev.get(keyOf(node.x, node.y));
        }
        return path;
      }
      queue.push({ x: nx, y: ny });
    }
  }
  return null;
}

export function bfsDistances(cols, rows, from, passable) {
  const dist = new Map([[keyOf(from.x, from.y), 0]]);
  const queue = [from];
  while (queue.length) {
    const cur = queue.shift();
    const d0 = dist.get(keyOf(cur.x, cur.y));
    for (const d of DIRS) {
      const nx = cur.x + d.dx, ny = cur.y + d.dy;
      const k = keyOf(nx, ny);
      if (dist.has(k) || !passable(nx, ny)) continue;
      dist.set(k, d0 + 1); queue.push({ x: nx, y: ny });
    }
  }
  return dist;
}

function farthestCell(grid, cols, rows, start) {
  const dist = bfsDistances(cols, rows, start, (x, y) =>
    x >= 0 && y >= 0 && x < cols && y < rows && grid[y][x] === '.');
  let best = start, bestD = -1;
  for (const [k, d] of dist) {
    if (d > bestD) { bestD = d; const [x, y] = k.split(',').map(Number); best = { x, y }; }
  }
  return best;
}

// Pick spread-out floor cells for pickups: far from start, far from each
// other, never on the exit. Returns fewer only if the maze is tiny.
export function scatterCells(maze, count, rng, reserved) {
  const { grid, cols, rows, start, exit } = maze;
  const dist = bfsDistances(cols, rows, start, (x, y) =>
    x >= 0 && y >= 0 && x < cols && y < rows && grid[y][x] === '.');
  const pool = [];
  for (const [k, d] of dist) {
    const [x, y] = k.split(',').map(Number);
    if (d < 5 || (x === exit.x && y === exit.y) || reserved.has(k)) continue;
    pool.push({ x, y, d });
  }
  shuffle(pool, rng);
  pool.sort((a, b) => b.d - a.d);
  const chosen = [];
  for (const cell of pool) {
    if (chosen.length >= count) break;
    if (chosen.some(c => Math.abs(c.x - cell.x) + Math.abs(c.y - cell.y) < 5)) continue;
    chosen.push({ x: cell.x, y: cell.y });
    reserved.add(keyOf(cell.x, cell.y));
  }
  for (const cell of pool) {           // relax spacing if still short
    if (chosen.length >= count) break;
    if (reserved.has(keyOf(cell.x, cell.y))) continue;
    chosen.push({ x: cell.x, y: cell.y });
    reserved.add(keyOf(cell.x, cell.y));
  }
  return chosen;
}
