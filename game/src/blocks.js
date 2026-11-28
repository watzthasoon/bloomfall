// BLOCKS — what the mouse and the E key do to the garden.
//
// Aiming is a grid raycast (DDA) from the eye through the voxel lattice, returning the
// cell pointed at plus the face it was entered through. From that hit:
//   E            plant the selected seed on the open top of soil or grass (costs a seed)
//   left-click   harvest a full-grown plant, or collect a grown block you placed
//   right-click  place the selected held block on the face beside an existing block
//
// The inventory and seed count live here and are read out to the HUD every frame.

import { AIR, GRASS, SOIL, TIMBER, CRYSTAL, STONEBUD } from './world.js';
import { SEED_KINDS } from './grow.js';

const REACH = 6;
const STARTING_SEEDS = 8;
const GROWN_BLOCKS = new Set([TIMBER, CRYSTAL, STONEBUD]);

/** March the grid from `origin` along `direction`; returns { x,y,z, normal, id, plant } or null. */
export function raycast(world, grow, origin, direction, maxDistance = REACH) {
  const length = Math.hypot(direction.x, direction.y, direction.z) || 1;
  const dx = direction.x / length;
  const dy = direction.y / length;
  const dz = direction.z / length;

  let x = Math.floor(origin.x);
  let y = Math.floor(origin.y);
  let z = Math.floor(origin.z);

  const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
  const stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0;
  const stepZ = dz > 0 ? 1 : dz < 0 ? -1 : 0;

  const tDeltaX = stepX ? Math.abs(1 / dx) : Infinity;
  const tDeltaY = stepY ? Math.abs(1 / dy) : Infinity;
  const tDeltaZ = stepZ ? Math.abs(1 / dz) : Infinity;
  let tMaxX = stepX > 0 ? (x + 1 - origin.x) / dx : stepX < 0 ? (x - origin.x) / dx : Infinity;
  let tMaxY = stepY > 0 ? (y + 1 - origin.y) / dy : stepY < 0 ? (y - origin.y) / dy : Infinity;
  let tMaxZ = stepZ > 0 ? (z + 1 - origin.z) / dz : stepZ < 0 ? (z - origin.z) / dz : Infinity;

  let normal = { x: 0, y: 0, z: 0 };
  let travelled = 0;

  while (travelled <= maxDistance) {
    const plant = grow.at(x, y, z);
    if (plant || world.solid(x, y, z)) {
      return { x, y, z, normal, id: plant ? -1 : world.get(x, y, z), plant };
    }
    if (tMaxX < tMaxY && tMaxX < tMaxZ) {
      travelled = tMaxX;
      x += stepX;
      tMaxX += tDeltaX;
      normal = { x: -stepX, y: 0, z: 0 };
    } else if (tMaxY < tMaxZ) {
      travelled = tMaxY;
      y += stepY;
      tMaxY += tDeltaY;
      normal = { x: 0, y: -stepY, z: 0 };
    } else {
      travelled = tMaxZ;
      z += stepZ;
      tMaxZ += tDeltaZ;
      normal = { x: 0, y: 0, z: -stepZ };
    }
    if (!Number.isFinite(travelled)) return null;
  }
  return null;
}

export function createBlocks({ world, grow, player, chimes, refresh }) {
  const held = new Map(SEED_KINDS.map((kind) => [kind.block, 0]));
  let seeds = STARTING_SEEDS;
  let selected = 0;
  let score = 0;

  const selectedKind = () => SEED_KINDS[selected];

  const aim = () => raycast(world, grow, player.eye(), player.gaze());

  /** Would a 1x1x1 cell at (x, y, z) intersect the gardener's body? */
  function blocksPlayer(x, y, z) {
    const body = player.body;
    return (
      body.x + player.HALF_WIDTH > x && body.x - player.HALF_WIDTH < x + 1 &&
      body.y + player.HEIGHT > y && body.y < y + 1 &&
      body.z + player.HALF_WIDTH > z && body.z - player.HALF_WIDTH < z + 1
    );
  }

  function give(blockId) {
    held.set(blockId, (held.get(blockId) ?? 0) + 1);
    score += 10;
  }

  /** E: plant the selected seed on the open top face of soil or grass. */
  function plant() {
    const hit = aim();
    if (!hit || hit.plant) return false;
    if (hit.id !== SOIL && hit.id !== GRASS) return false;
    if (hit.normal.y < 1) return false; // only the open top face
    if (seeds <= 0) return false;
    if (!grow.plant(hit.x, hit.y + 1, hit.z, selectedKind())) return false;
    seeds -= 1;
    chimes.plant();
    return true;
  }

  /** Left-click: harvest a full plant, or collect a grown block (never the natural ground). */
  function breakBlock() {
    const hit = aim();
    if (!hit) return false;

    if (hit.plant) {
      if (!hit.plant.full) return false; // still growing
      grow.remove(hit.x, hit.y, hit.z);
      give(hit.plant.kind.block);
      chimes.harvest();
      return true;
    }

    if (!GROWN_BLOCKS.has(hit.id)) return false;
    world.set(hit.x, hit.y, hit.z, AIR);
    give(hit.id);
    refresh();
    chimes.break();
    return true;
  }

  /** Right-click: place the selected block on the face beside an existing block. */
  function place() {
    const hit = aim();
    if (!hit || hit.plant || !world.solid(hit.x, hit.y, hit.z)) return false;
    if (!hit.normal.x && !hit.normal.y && !hit.normal.z) return false;

    const kind = selectedKind();
    if ((held.get(kind.block) ?? 0) <= 0) return false;

    const x = hit.x + hit.normal.x;
    const y = hit.y + hit.normal.y;
    const z = hit.z + hit.normal.z;
    if (world.get(x, y, z) !== AIR || grow.at(x, y, z)) return false;
    if (blocksPlayer(x, y, z)) return false;

    world.set(x, y, z, kind.block);
    held.set(kind.block, held.get(kind.block) - 1);
    score += 5;
    refresh();
    chimes.place();
    return true;
  }

  /** What the HUD needs: seeds, all held blocks, the selected kind and the score. */
  function hud() {
    let total = 0;
    const counts = SEED_KINDS.map((kind, index) => {
      const count = held.get(kind.block) ?? 0;
      total += count;
      return { key: kind.key, name: kind.name, count, selected: index === selected };
    });
    return { seeds, blocks: total, kind: selectedKind().name, selected, counts, score };
  }

  return {
    plant,
    breakBlock,
    place,
    aim,
    hud,
    select(index) {
      if (index >= 0 && index < SEED_KINDS.length) selected = index;
    },
    addSeeds(amount) {
      seeds += amount;
    },
  };
}
