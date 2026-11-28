// THE WORLD — block kinds and the floating garden.
//
// A block is one integer grid cell: the cell (x, y, z) fills the cube x..x+1, y..y+1,
// z..z+1. Cells are kept in a sparse Map keyed "x,y,z" so new blocks can appear at
// runtime without a dense volume.
//
// The garden is a wobble-edged disc of grass over soil over stone, roughly 28 blocks
// across, with flowers scattered on top, a glowing Heartbloom at the centre and a
// small Skybloom island hanging SKY_HEIGHT blocks above the grass — the goal.

export const AIR = 0;
export const GRASS = 1;
export const SOIL = 2;
export const STONE = 3;
export const FLOWER = 4;
export const HEARTBLOOM = 5;
export const SKYBLOOM = 6;
export const TIMBER = 7;
export const CRYSTAL = 8;
export const STONEBUD = 9;

/**
 * Every block kind. `solid` decides whether it holds the player up. `parts` are the
 * flat-coloured boxes drawn inside the cell — no textures anywhere: `color`, optional
 * `size` and centre `at` offset, and `glow` for self-lit, unlit parts.
 */
export const BLOCKS = [
  { name: 'air', solid: false, parts: [] },
  { name: 'grass', solid: true, parts: [{ color: 0x5f8f3c }] },
  { name: 'soil', solid: true, parts: [{ color: 0x7a5235 }] },
  { name: 'stone', solid: true, parts: [{ color: 0x6d727a }] },
  {
    name: 'flower',
    solid: false,
    parts: [
      { color: 0x4b7c36, size: [0.1, 0.44, 0.1], at: [0, -0.26, 0] },
      { color: 0xf07fa4, size: [0.4, 0.24, 0.4], at: [0, 0.07, 0] },
    ],
  },
  { name: 'heartbloom', solid: true, parts: [{ color: 0xff4f92, glow: true }] },
  { name: 'skybloom', solid: false, parts: [{ color: 0x9df6ff, size: [0.88, 0.88, 0.88], glow: true }] },
  { name: 'timber', solid: true, parts: [{ color: 0x9a6636 }] },
  { name: 'crystal', solid: true, parts: [{ color: 0x6fd8f2, glow: true }] },
  { name: 'stonebud', solid: true, parts: [{ color: 0x9aa1a9 }] },
];

/** The garden's layers, top first. Grass at y = 0 means the standing surface is y = 1. */
const GARDEN_LAYERS = [
  { y: 0, radius: 13.5, kind: GRASS },
  { y: -1, radius: 12.8, kind: SOIL },
  { y: -2, radius: 11.2, kind: SOIL },
  { y: -3, radius: 9.0, kind: STONE },
  { y: -4, radius: 6.2, kind: STONE },
  { y: -5, radius: 3.1, kind: STONE },
];

/** How high the goal island floats above the garden's surface. */
const SKY_HEIGHT = 18;
const SKY_LAYERS = [
  { y: SKY_HEIGHT, radius: 3.4, kind: GRASS },
  { y: SKY_HEIGHT - 1, radius: 2.7, kind: SOIL },
  { y: SKY_HEIGHT - 2, radius: 1.9, kind: STONE },
];

/** Tiny deterministic PRNG (mulberry32) so one seed always regrows the same garden. */
function makeRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createWorld(seed = 1) {
  const cells = new Map();
  const key = (x, y, z) => `${x},${y},${z}`;

  const get = (x, y, z) => cells.get(key(x, y, z)) ?? AIR;
  const solid = (x, y, z) => BLOCKS[get(x, y, z)].solid;

  function set(x, y, z, id) {
    if (id === AIR) cells.delete(key(x, y, z));
    else cells.set(key(x, y, z), id);
  }

  /** Small edge wobble so the island reads as a garden, not a disc. */
  function wobble(x, z, phase) {
    return Math.sin(x * 0.55 + phase) * 0.45 + Math.cos(z * 0.7 - phase * 0.6) * 0.45;
  }

  function stampLayers(layers, phase) {
    for (const layer of layers) {
      const reach = Math.ceil(layer.radius) + 1;
      for (let x = -reach; x <= reach; x += 1) {
        for (let z = -reach; z <= reach; z += 1) {
          const dist = Math.hypot(x + 0.5, z + 0.5) + wobble(x, z, phase) * 0.85;
          if (dist <= layer.radius) set(x, layer.y, z, layer.kind);
        }
      }
    }
  }

  function scatterFlowers(random) {
    for (let i = 0; i < 20; i += 1) {
      const angle = random() * Math.PI * 2;
      const radius = 2.4 + Math.sqrt(random()) * 10.6;
      const x = Math.round(Math.cos(angle) * radius);
      const z = Math.round(Math.sin(angle) * radius);
      if (get(x, 0, z) !== GRASS || get(x, 1, z) !== AIR) continue;
      set(x, 1, z, FLOWER);
    }
  }

  function generate() {
    cells.clear();
    const random = makeRandom(seed);
    const phase = random() * Math.PI * 2;
    stampLayers(GARDEN_LAYERS, phase);
    stampLayers(SKY_LAYERS, phase * 1.7);
    scatterFlowers(random);
    set(0, 1, 0, HEARTBLOOM); // the garden's glowing heart
    set(0, SKY_HEIGHT + 1, 0, SKYBLOOM); // the goal, resting on the sky island
  }

  /** Highest solid cell in a column, or null when the column is empty. */
  function topAt(x, z) {
    for (let y = 42; y >= -9; y -= 1) if (solid(x, y, z)) return y;
    return null;
  }

  /** Visit every block as (x, y, z, id). */
  function eachBlock(visit) {
    for (const [cell, id] of cells) {
      const [x, y, z] = cell.split(',').map(Number);
      visit(x, y, z, id);
    }
  }

  generate();

  return {
    seed,
    size: 28,
    skyHeight: SKY_HEIGHT,
    state: {
      heartbloom: { x: 0, y: 1, z: 0 },
      skybloom: { x: 0, y: SKY_HEIGHT + 1, z: 0 },
    },
    get,
    set,
    solid,
    topAt,
    eachBlock,
    generate,
  };
}
