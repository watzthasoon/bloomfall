// INPUT — keyboard and mouse, nothing else.
//
// WASD (or the arrow keys) walk, Space jumps, the mouse looks while the pointer is
// locked to the canvas. Mouse deltas are queued by the event handlers and drained once
// per frame by the main loop. If pointer lock is refused or released, dragging still
// turns the view, so the game never traps the player.

const SENSITIVITY = 0.0022;

/** Keys the loop reads as state rather than as a one-shot action. */
const HELD_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'Space',
]);

/** One-shot keys: planting and the seed hotbar. */
const ACTION_KEYS = new Map([
  ['KeyE', 'plant'],
  ['Digit1', 'seed0'],
  ['Digit2', 'seed1'],
  ['Digit3', 'seed2'],
]);

export function createInput(canvas) {
  const held = new Set();
  const pending = { dx: 0, dy: 0 };
  const actions = [];
  let dragging = false;

  function addLook(dx, dy) {
    pending.dx += dx * SENSITIVITY;
    pending.dy += dy * SENSITIVITY;
  }

  window.addEventListener('keydown', (event) => {
    if (ACTION_KEYS.has(event.code)) {
      if (!event.repeat) actions.push(ACTION_KEYS.get(event.code));
      event.preventDefault();
      return;
    }
    if (!HELD_KEYS.has(event.code)) return;
    held.add(event.code);
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => held.delete(event.code));
  window.addEventListener('blur', () => held.clear());
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  canvas.addEventListener('pointerdown', (event) => {
    // With the mouse locked a click is a game action; otherwise it starts a drag and
    // the main loop uses the same click to take pointer lock.
    if (document.pointerLockElement === canvas) {
      actions.push(event.button === 2 ? 'place' : 'break');
      return;
    }
    dragging = true;
  });
  window.addEventListener('pointerup', () => {
    dragging = false;
  });
  canvas.addEventListener('pointermove', (event) => {
    if (document.pointerLockElement === canvas || dragging) {
      addLook(event.movementX || 0, event.movementY || 0);
    }
  });

  return {
    /** Ask for pointer lock; a refusal is not fatal. */
    lock() {
      const request = canvas.requestPointerLock?.();
      if (request && typeof request.catch === 'function') request.catch(() => {});
    },
    /** Whether the game currently has the mouse. */
    locked() {
      return document.pointerLockElement === canvas;
    },
    /** Take the queued mouse movement and clear it. */
    takeLook() {
      const delta = { dx: pending.dx, dy: pending.dy };
      pending.dx = 0;
      pending.dy = 0;
      return delta;
    },
    /** Drain the one-shot actions (plant / seed selection / break / place). */
    takeActions() {
      return actions.splice(0, actions.length);
    },
    /** Walking state: forward/strafe in [-1, 1], jump while Space is held. */
    move() {
      const forward =
        (held.has('KeyW') || held.has('ArrowUp') ? 1 : 0) -
        (held.has('KeyS') || held.has('ArrowDown') ? 1 : 0);
      const strafe =
        (held.has('KeyD') || held.has('ArrowRight') ? 1 : 0) -
        (held.has('KeyA') || held.has('ArrowLeft') ? 1 : 0);
      return { forward, strafe, jump: held.has('Space') };
    },
  };
}
