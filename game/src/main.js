// BOOT + THE LOOP.
//
// The title screen orbits the garden. Clicking play locks the mouse, drops the
// gardener on the grass and starts a fixed-step simulation (1/60 s). Each frame also
// drains the one-shot actions (E, left/right click, 1/2/3), ticks plant growth and
// pushes the HUD numbers.
//
// The Heartbloom is the gardener's lifeline: falling off the island costs it health
// and returns the gardener to the grass, and it slowly reknits while you stand on the
// garden.

import { createWorld } from './world.js';
import { createPlayer } from './player.js';
import { createInput } from './input.js';
import { createRenderer } from './render.js';
import { createGrow, createChimes } from './grow.js';
import { createBlocks } from './blocks.js';

const STEP = 1 / 60;
const FALL_COST = 25;
const HEART_REGEN = 2.5; // health per second

const params = new URLSearchParams(window.location.search);
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 7;

const canvas = document.getElementById('game');
const titleEl = document.getElementById('title');
const playButton = document.getElementById('play');
const hudEl = document.getElementById('hud');

const world = createWorld(seed);
const player = createPlayer(world);
const renderer = createRenderer(canvas);
const input = createInput(canvas);
const grow = createGrow(world);
const chimes = createChimes();

const blocks = createBlocks({
  world,
  grow,
  player,
  chimes,
  refresh: () => renderer.setWorld(world),
});

grow.setOnFull(() => chimes.full());

player.spawn();

const run = { seeds: 8, blocks: 0, health: 100, score: 0, kind: 'Timber', selected: 0, counts: [] };

renderer.setWorld(world);

let mode = 'title';
let startedAt = performance.now();

function start() {
  if (mode === 'play') return;
  mode = 'play';
  startedAt = performance.now();
  titleEl.classList.add('hidden');
  hudEl.hidden = false;
  input.lock();
}

playButton.addEventListener('click', (event) => {
  event.stopPropagation();
  start();
});

// Clicking the world after Esc grabs the mouse again.
canvas.addEventListener('pointerdown', () => {
  if (mode === 'play' && !input.locked()) input.lock();
});

/** One frame's worth of E / click / hotbar actions. */
function handleActions() {
  for (const action of input.takeActions()) {
    if (action === 'plant') blocks.plant();
    else if (action === 'break') blocks.breakBlock();
    else if (action === 'place') blocks.place();
    else if (action === 'seed0') blocks.select(0);
    else if (action === 'seed1') blocks.select(1);
    else if (action === 'seed2') blocks.select(2);
  }
}

/** Health floor insurance: the gardener who walks off the edge comes back to the grass. */
function checkFall() {
  if (!player.hasFallen()) return;
  player.spawn();
  run.health = Math.max(0, run.health - FALL_COST);
  chimes.break();
}

const plants = [];
function collectPlants() {
  plants.length = 0;
  grow.each((plant) => plants.push(plant));
}

let last = performance.now();
let accumulator = 0;

function frame(now) {
  requestAnimationFrame(frame);

  const elapsed = Math.min((now - last) / 1000, 0.1);
  last = now;

  const look = input.takeLook();
  if (mode === 'play') {
    player.turn(look.dx, look.dy);
    handleActions();
  }

  accumulator += elapsed;
  while (accumulator >= STEP) {
    if (mode === 'play') {
      player.update(STEP, input.move());
      grow.update(STEP);
      checkFall();
      run.health = Math.min(100, run.health + HEART_REGEN * STEP);
    }
    accumulator -= STEP;
  }

  collectPlants();
  renderer.setPlants(plants);

  const hud = blocks.hud();
  run.seeds = hud.seeds;
  run.blocks = hud.blocks;
  run.kind = hud.kind;
  run.selected = hud.selected;
  run.counts = hud.counts;
  run.score = hud.score;

  renderer.draw({ mode, time: (now - startedAt) / 1000, player });
  renderer.updateHud(run);
}

renderer.updateHud(run);
requestAnimationFrame(frame);
