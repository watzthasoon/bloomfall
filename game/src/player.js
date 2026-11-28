// THE GARDENER — a box body with gravity that walks, falls and jumps over the grid.
//
// Movement is resolved one axis at a time: X, then Z, then Y. Any axis that would put
// the body inside a solid cell is rejected, which gives floors you stand on, walls you
// cannot pass and a head that bumps the ceiling. The view is first person: yaw/pitch
// come from the mouse and the eye sits near the top of the body.

const HALF_WIDTH = 0.3; // body is 0.6 wide
const HEIGHT = 1.72;
const EYE_HEIGHT = 1.52;
const WALK_SPEED = 4.8;
const JUMP_SPEED = 8.6;
const GRAVITY = 27;
const MAX_FALL = 32;
const SKIN = 1e-4; // keeps a face flush with a cell from counting as overlapping

/** Where the gardener starts: south of the Heartbloom, looking north at it. */
export const SPAWN = { x: 0, z: 9, yaw: 0 };

export function createPlayer(world) {
  const body = { x: SPAWN.x + 0.5, y: 1.05, z: SPAWN.z + 0.5, vx: 0, vy: 0, vz: 0, onGround: false };
  const look = { yaw: SPAWN.yaw, pitch: -0.06 };

  /** Whether a body-box with its feet at (x, y, z) overlaps any solid cell. */
  function overlaps(x, y, z) {
    const minX = Math.floor(x - HALF_WIDTH + SKIN);
    const maxX = Math.floor(x + HALF_WIDTH - SKIN);
    const minY = Math.floor(y + SKIN);
    const maxY = Math.floor(y + HEIGHT - SKIN);
    const minZ = Math.floor(z - HALF_WIDTH + SKIN);
    const maxZ = Math.floor(z + HALF_WIDTH - SKIN);
    for (let cy = minY; cy <= maxY; cy += 1) {
      for (let cx = minX; cx <= maxX; cx += 1) {
        for (let cz = minZ; cz <= maxZ; cz += 1) {
          if (world.solid(cx, cy, cz)) return true;
        }
      }
    }
    return false;
  }

  /** Drop the gardener onto the highest solid cell of column (x, z). */
  function spawn(x = SPAWN.x, z = SPAWN.z, yaw = SPAWN.yaw) {
    const top = world.topAt(x, z);
    body.x = x + 0.5;
    body.z = z + 0.5;
    body.y = (top === null ? 1 : top + 1) + 0.02;
    body.vx = 0;
    body.vy = 0;
    body.vz = 0;
    body.onGround = true;
    look.yaw = yaw;
    look.pitch = -0.06;
  }

  /** Apply mouse movement to the view; pitch stays short of straight up/down. */
  function turn(dx, dy) {
    look.yaw -= dx;
    look.pitch = Math.max(-1.45, Math.min(1.45, look.pitch - dy));
  }

  /**
   * Advance one fixed step. `controls` is { forward, strafe, jump }: the first two in
   * [-1, 1], jump whether Space is held.
   */
  function update(dt, controls) {
    const forward = controls.forward || 0;
    const strafe = controls.strafe || 0;
    const sin = Math.sin(look.yaw);
    const cos = Math.cos(look.yaw);
    // Forward is -z at yaw 0; strafe is +x.
    let wishX = -sin * forward + cos * strafe;
    let wishZ = -cos * forward - sin * strafe;
    const length = Math.hypot(wishX, wishZ);
    if (length > 1) {
      wishX /= length;
      wishZ /= length;
    }
    body.vx = wishX * WALK_SPEED;
    body.vz = wishZ * WALK_SPEED;

    if (controls.jump && body.onGround) {
      body.vy = JUMP_SPEED;
      body.onGround = false;
    }
    body.vy = Math.max(body.vy - GRAVITY * dt, -MAX_FALL);

    // Horizontal, axis by axis: a blocked axis just stops.
    const stepX = body.x + body.vx * dt;
    if (!overlaps(stepX, body.y, body.z)) body.x = stepX;
    const stepZ = body.z + body.vz * dt;
    if (!overlaps(body.x, body.y, stepZ)) body.z = stepZ;

    // Vertical: land on the block below, or bump the block above.
    body.onGround = false;
    const stepY = body.y + body.vy * dt;
    if (!overlaps(body.x, stepY, body.z)) {
      body.y = stepY;
    } else if (body.vy <= 0) {
      body.y = Math.floor(stepY) + 1;
      body.vy = 0;
      body.onGround = true;
    } else {
      body.y = Math.floor(stepY + HEIGHT) - HEIGHT - 0.001;
      body.vy = 0;
    }
  }

  /** The camera position: the eye near the top of the body. */
  function eye() {
    return { x: body.x, y: body.y + EYE_HEIGHT, z: body.z };
  }

  /** True once the gardener has fallen off the garden and out of sight. */
  function hasFallen() {
    return body.y < -26;
  }

  /** Unit vector the gardener is looking along. */
  function gaze() {
    const cos = Math.cos(look.pitch);
    return { x: -Math.sin(look.yaw) * cos, y: Math.sin(look.pitch), z: -Math.cos(look.yaw) * cos };
  }

  return { body, look, spawn, turn, update, eye, gaze, hasFallen, HEIGHT, HALF_WIDTH };
}
