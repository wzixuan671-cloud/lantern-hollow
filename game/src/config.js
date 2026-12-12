// Lantern Hollow — level definitions, themes and shared constants.
// Each level adds exactly one new idea on top of the lantern-light core,
// so difficulty grows for a reason the player can name.

export const VIEW = { width: 1280, height: 720 };
export const BOARD = { x: 36, y: 92, size: 592 };   // square maze board, left side
export const PANEL = { x: 664, y: 36, width: 580, height: 648 };

export const TOOL_INFO = {
  reveal: { key: 'R', name: 'Reveal flare', glyph: '✦', blurb: 'Flashes the whole maze into view' },
  haste:  { key: 'Shift', name: 'Haste spark', glyph: '»', blurb: 'Hold Shift to sprint while it lasts' },
  freeze: { key: 'F', name: 'Freeze bell', glyph: '❄', blurb: 'Stops flames and shadows for 6s' },
  key:    { key: 'walk', name: 'Brass key', glyph: '⚿', blurb: 'Opens one locked shortcut gate' },
};

export const LEVELS = [
  {
    name: 'Mossy Ruins', subtitle: 'Learn the lantern',
    story: 'The hollow forgot its own paths. Your lantern remembers them.',
    cols: 15, rows: 15, crystals: 2, stars: 2, shards: 3, gates: 0, secrets: 1,
    mechanic: 'none', hint: 'Walls only exist where your light falls. Gather every crystal to wake the exit.',
    theme: { bg: '#0a1410', floor: '#16241c', floorAlt: '#1a2b21', wall: '#2e4a38', wallTop: '#466b52',
             accent: '#9fe8b0', glow: '#ffd98a', fog: 'rgba(4,10,7,0.94)' },
  },
  {
    name: 'Frozen Caves', subtitle: 'Ice remembers momentum',
    story: 'Below the ruins, the dark froze mid-breath.',
    cols: 17, rows: 17, crystals: 3, stars: 2, shards: 3, gates: 1, secrets: 1,
    mechanic: 'ice', hint: 'Ice floors slide you until something stops you. Plan the landing, not the step.',
    theme: { bg: '#08111c', floor: '#14283c', floorAlt: '#183048', wall: '#2c4d6e', wallTop: '#4d7fa8',
             accent: '#a8dcff', glow: '#ffe3a3', fog: 'rgba(3,8,16,0.94)' },
  },
  {
    name: 'Ember Hall', subtitle: 'Flames patrol the dark',
    story: 'Someone lit these halls once. The fire never agreed to leave.',
    cols: 19, rows: 19, crystals: 3, stars: 3, shards: 4, gates: 1, secrets: 2,
    mechanic: 'fire', hint: 'Wandering flames burn +5s off your time. Freeze them, or slip past between patrols.',
    theme: { bg: '#170c08', floor: '#2b1a12', floorAlt: '#332016', wall: '#57331f', wallTop: '#8a5530',
             accent: '#ffb37a', glow: '#ffd98a', fog: 'rgba(14,5,2,0.94)' },
  },
  {
    name: 'Mirror Gallery', subtitle: 'Doors that answer each other',
    story: 'Every mirror here shows a corridor that is somewhere else.',
    cols: 19, rows: 19, crystals: 4, stars: 3, shards: 4, gates: 2, secrets: 2,
    mechanic: 'portals', hint: 'Paired portals trade places. Stand on one and press E — routes fold in half.',
    theme: { bg: '#100a1e', floor: '#201636', floorAlt: '#261b40', wall: '#42306e', wallTop: '#66509e',
             accent: '#cdb4ff', glow: '#ffe9b0', fog: 'rgba(8,4,18,0.94)' },
  },
  {
    name: 'Thorn Corridor', subtitle: 'Something walks with you',
    story: 'The thorns grew around a shadow. It still does its rounds.',
    cols: 21, rows: 21, crystals: 4, stars: 3, shards: 5, gates: 2, secrets: 2,
    mechanic: 'shadow', hint: 'Patrolling shadows shove you back to the last junction (+8s). Freeze, flare, or time it.',
    theme: { bg: '#120a12', floor: '#241426', floorAlt: '#2b1a2e', wall: '#47264a', wallTop: '#6e3d72',
             accent: '#ff9fd0', glow: '#ffd98a', fog: 'rgba(10,3,12,0.94)' },
  },
  {
    name: 'Heart of the Hollow', subtitle: 'Everything, against the clock',
    story: 'Light the heart before the hollow closes its hand.',
    cols: 23, rows: 23, crystals: 5, stars: 4, shards: 6, gates: 3, secrets: 3,
    mechanic: 'heart', timeLimit: 240,
    hint: 'Ice, flame, portals and shadow — and 240 seconds. Spend tools like they matter. They do.',
    theme: { bg: '#0d0f1a', floor: '#1c2036', floorAlt: '#222740', wall: '#39406e', wallTop: '#5b64a3',
             accent: '#ffe08a', glow: '#fff0b8', fog: 'rgba(5,6,16,0.94)' },
  },
];

export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}
