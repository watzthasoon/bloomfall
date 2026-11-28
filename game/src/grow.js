// GROW — the twist. Soil accepts seeds. A planted seed swells through three visible
// stages over GROW_SECONDS and, once full, can be harvested into a block.
//
// A plant lives in the air cell directly above the soil it was planted in. Growth is
// time-based: sprout at 0 s, bud at 2 s, full block-plant at 4 s, ripe at 6 s.
// This module also owns the tiny WebAudio chime synth — no audio files, just oscillators.

import { TIMBER, CRYSTAL, STONEBUD } from './world.js';

/** The three seed kinds, in hotbar order (keys 1, 2, 3). */
export const SEED_KINDS = [
  { key: 'timber', name: 'Timber', block: TIMBER, color: 0xb07a3e, stem: 0x6f4a22, glow: false },
  { key: 'crystal', name: 'Crystal', block: CRYSTAL, color: 0x74e0ff, stem: 0x3c7f8e, glow: true },
  { key: 'stonebud', name: 'Stonebud', block: STONEBUD, color: 0xb4bcc4, stem: 0x5c6a50, glow: false },
];

/** Seconds from seed to harvestable block. */
export const GROW_SECONDS = 6;
/** Stage boundaries: 0 sprout, 1 bud, 2 full block-plant. */
const BUD_AT = GROW_SECONDS / 3;
const FULL_AT = (GROW_SECONDS * 2) / 3;

const key = (x, y, z) => `${x},${y},${z}`;

export function createGrow(world) {
  const plants = new Map();
  let onFull = () => {};

  /** Whether a seed can take root in the air cell (x, y, z). */
  function canPlant(x, y, z) {
    return !world.solid(x, y, z) && !plants.has(key(x, y, z));
  }

  /** Sink a seed into a cell; false when the spot is taken or blocked. */
  function plant(x, y, z, kind) {
    if (!canPlant(x, y, z)) return false;
    plants.set(key(x, y, z), { x, y, z, kind, age: 0, stage: 0, full: false });
    return true;
  }

  /** The plant in a cell, or null. */
  function at(x, y, z) {
    return plants.get(key(x, y, z)) ?? null;
  }

  /** Pull a plant out of the ground (harvest); the soil under it is untouched. */
  function remove(x, y, z) {
    return plants.delete(key(x, y, z));
  }

  /** Advance every plant's clock; announce the moment each one becomes full. */
  function update(dt) {
    for (const plant of plants.values()) {
      if (plant.full) continue;
      plant.age = Math.min(plant.age + dt, GROW_SECONDS);
      plant.stage = plant.age >= GROW_SECONDS ? 2 : plant.age >= BUD_AT ? 1 : 0;
      if (plant.age >= GROW_SECONDS) {
        plant.full = true;
        onFull(plant);
      }
    }
  }

  const each = (visit) => {
    for (const plant of plants.values()) visit(plant);
  };

  return {
    plant,
    at,
    remove,
    update,
    each,
    canPlant,
    count: () => plants.size,
    setOnFull(fn) {
      onFull = fn;
    },
  };
}

/**
 * A tiny synth for the five chime moments. The AudioContext is created on the first
 * chime, which always follows a click or keypress, so autoplay policy is satisfied.
 */
export function createChimes() {
  let ctx = null;

  function context() {
    if (!ctx) {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return null;
      ctx = new Ctor();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  /** One soft plucked note. */
  function note(freq, start, duration, type = 'sine', peak = 0.07) {
    const audio = context();
    if (!audio) return;
    const t0 = audio.currentTime + start;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain).connect(audio.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  return {
    /** Soft low blip: a seed goes into the soil. */
    plant() {
      note(392, 0, 0.12, 'sine', 0.05);
      note(523, 0.05, 0.12, 'sine', 0.03);
    },
    /** Rising two-note ping: the plant is full and ready. */
    full() {
      note(659, 0, 0.14, 'triangle', 0.05);
      note(988, 0.09, 0.2, 'triangle', 0.045);
    },
    /** Bright pluck: a harvest is collected. */
    harvest() {
      note(784, 0, 0.18, 'triangle', 0.06);
      note(1175, 0.06, 0.22, 'sine', 0.04);
    },
    /** Wooden knock: a placed block is broken again. */
    break() {
      note(220, 0, 0.1, 'square', 0.035);
      note(165, 0.04, 0.12, 'sine', 0.04);
    },
    /** Dull thud: a block settles into the garden. */
    place() {
      note(330, 0, 0.08, 'triangle', 0.05);
      note(247, 0.05, 0.14, 'sine', 0.04);
    },
  };
}
