// THE VIEW — Three.js: warm dusk sky, fog, a low sun, and the garden drawn as flat
// blocks. Every block kind is one instanced box mesh (a flower is two small boxes), so
// the whole island costs a handful of draw calls. One block = one box with a flat
// procedural colour per kind; there are no texture files anywhere.
//
// The module also owns the title-screen orbit camera and the HUD numbers, which live in
// the page above the canvas.

import { BLOCKS } from './world.js';

const THREE = window.THREE;

const SKY_TOP = new THREE.Color(0x5c3f78);
const SKY_HORIZON = new THREE.Color(0xffb083);
const FOG_COLOR = 0xefa483;

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const NO_ROTATION = new THREE.Quaternion();

/** A big background sphere shaded from dusky purple overhead to a warm horizon. */
function makeSky() {
  const material = new THREE.ShaderMaterial({
    uniforms: { top: { value: SKY_TOP }, horizon: { value: SKY_HORIZON } },
    vertexShader: `
      varying vec3 vWorld;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      uniform vec3 top;
      uniform vec3 horizon;
      varying vec3 vWorld;
      void main() {
        float h = clamp(normalize(vWorld).y * 0.95 + 0.28, 0.0, 1.0);
        gl_FragColor = vec4(mix(horizon, top, h), 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(320, 24, 16), material);
  mesh.frustumCulled = false;
  return mesh;
}

export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(FOG_COLOR, 55, 190);
  scene.add(makeSky());

  const camera = new THREE.PerspectiveCamera(74, 1, 0.1, 700);
  camera.rotation.order = 'YXZ';

  // Dusk: a warm sky bounce plus a low golden sun throwing long shadows.
  scene.add(new THREE.HemisphereLight(0xffc9a1, 0x33213a, 0.7));

  const sun = new THREE.DirectionalLight(0xffd0a0, 1.25);
  sun.position.set(34, 46, -22);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -34;
  sun.shadow.camera.right = 34;
  sun.shadow.camera.top = 34;
  sun.shadow.camera.bottom = -34;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 140;
  sun.shadow.bias = -0.0006;
  scene.add(sun);
  scene.add(sun.target);

  // A warm bounce from below so the island's underside is not pitch black.
  const bounce = new THREE.DirectionalLight(0xff9d7a, 0.28);
  bounce.position.set(-18, -20, 14);
  scene.add(bounce);

  let island = new THREE.Group();
  scene.add(island);

  // Growing plants are not world blocks — they sit in the air cells above soil — so
  // they get their own small group, rebuilt only when a plant's stage changes.
  const plantGroup = new THREE.Group();
  scene.add(plantGroup);
  const plantMaterials = new Map();
  let plantSignature = '';

  function plantMaterial(color, glow) {
    const cacheKey = `${color}-${glow ? 1 : 0}`;
    if (!plantMaterials.has(cacheKey)) {
      plantMaterials.set(
        cacheKey,
        new THREE.MeshLambertMaterial({
          color,
          emissive: glow ? color : 0x000000,
          emissiveIntensity: glow ? 0.35 : 0,
        }),
      );
    }
    return plantMaterials.get(cacheKey);
  }

  /** Redraw the growing plants. Cheap, because it only runs when a stage flips. */
  function setPlants(plants) {
    const signature = plants.map((p) => `${p.x},${p.y},${p.z},${p.stage},${p.kind.key}`).join('|');
    if (signature === plantSignature) return;
    plantSignature = signature;
    plantGroup.clear();

    for (const plant of plants) {
      const { x, y, z, stage, kind } = plant;
      // Sprout: a small green stem. Bud: taller, tinted toward the seed's colour.
      // Full: a chunky block-plant in the seed's colour, glowing if the kind does.
      const stemHeight = stage === 0 ? 0.26 : stage === 1 ? 0.5 : 0.34;
      const headSize = stage === 0 ? 0.16 : stage === 1 ? 0.34 : 0.68;
      const headColor = stage === 0 ? 0x6fbf4a : kind.color;
      const headGlow = stage === 2 && Boolean(kind.glow);

      const stem = new THREE.Mesh(UNIT_BOX, plantMaterial(kind.stem, false));
      stem.scale.set(0.1, stemHeight, 0.1);
      stem.position.set(x + 0.5, y + stemHeight / 2, z + 0.5);
      stem.castShadow = true;
      plantGroup.add(stem);

      const head = new THREE.Mesh(UNIT_BOX, plantMaterial(headColor, headGlow));
      head.scale.set(headSize, headSize, headSize);
      head.position.set(x + 0.5, y + stemHeight + headSize / 2, z + 0.5);
      head.castShadow = true;
      plantGroup.add(head);
    }
  }

  /** Drop the old island meshes and rebuild them from the world's cells. */
  function setWorld(world) {
    scene.remove(island);
    island.traverse((node) => {
      if (node.geometry !== UNIT_BOX) node.geometry?.dispose();
      node.material?.dispose();
    });
    island = new THREE.Group();

    const byKind = new Map();
    world.eachBlock((x, y, z, id) => {
      if (!byKind.has(id)) byKind.set(id, []);
      byKind.get(id).push([x, y, z]);
    });

    const position = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const matrix = new THREE.Matrix4();
    const tint = new THREE.Color();

    for (const [id, cells] of byKind) {
      for (const part of BLOCKS[id].parts) {
        const material = part.glow
          ? new THREE.MeshLambertMaterial({ color: part.color, emissive: part.color, emissiveIntensity: 0.55 })
          : new THREE.MeshLambertMaterial({ color: part.color });
        const mesh = new THREE.InstancedMesh(UNIT_BOX, material, cells.length);
        mesh.castShadow = !part.glow;
        mesh.receiveShadow = !part.glow;

        const size = part.size ?? [1, 1, 1];
        const at = part.at ?? [0, 0, 0];
        scale.set(size[0], size[1], size[2]);

        cells.forEach(([x, y, z], i) => {
          position.set(x + 0.5 + at[0], y + 0.5 + at[1], z + 0.5 + at[2]);
          matrix.compose(position, NO_ROTATION, scale);
          mesh.setMatrixAt(i, matrix);
          if (!part.glow) {
            // A hair of per-block lightness variation stops the flat colours from banding.
            tint.setHex(part.color);
            tint.offsetHSL(0, 0, (((i * 37) % 11) / 11) * 0.055 - 0.027);
            mesh.setColorAt(i, tint);
          }
        });

        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        island.add(mesh);
      }
    }

    const heart = world.state.heartbloom;
    const heartLight = new THREE.PointLight(0xff5f9a, 1.6, 9, 2);
    heartLight.position.set(heart.x + 0.5, heart.y + 1.3, heart.z + 0.5);
    island.add(heartLight);

    const sky = world.state.skybloom;
    const skyLight = new THREE.PointLight(0x9df6ff, 5, 16, 2);
    skyLight.position.set(sky.x + 0.5, sky.y + 0.5, sky.z + 0.5);
    island.add(skyLight);

    scene.add(island);
  }

  function resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  /** Title screen: a slow orbit that keeps both the garden and the sky island in frame. */
  function aimOrbit(time) {
    const angle = time * 0.12 + 0.7;
    const radius = 38;
    camera.position.set(
      Math.sin(angle) * radius,
      16 + Math.sin(time * 0.25) * 1.6,
      Math.cos(angle) * radius,
    );
    camera.lookAt(-2, 11, 0);
  }

  /** Play: the camera rides the gardener's eyes. */
  function aimPlayer(player) {
    const eye = player.eye();
    camera.position.set(eye.x, eye.y, eye.z);
    camera.rotation.set(player.look.pitch, player.look.yaw, 0);
  }

  function draw(view) {
    if (view.mode === 'title') aimOrbit(view.time);
    else aimPlayer(view.player);
    renderer.render(scene, camera);
  }

  // ---------- HUD ----------
  const seedsEl = document.getElementById('seeds');
  const blocksEl = document.getElementById('blocks');
  const scoreEl = document.getElementById('score');
  const kindEl = document.getElementById('kind');
  const healthFillEl = document.getElementById('health-fill');
  const healthTextEl = document.getElementById('health-text');
  const slotEls = [0, 1, 2].map((index) => document.querySelector(`#pack [data-index="${index}"]`));
  const countEls = new Map(
    ['timber', 'crystal', 'stonebud'].map((key) => [key, document.getElementById(`count-${key}`)]),
  );

  function updateHud(run) {
    seedsEl.textContent = String(run.seeds);
    blocksEl.textContent = String(run.blocks);
    scoreEl.textContent = String(run.score);
    const health = Math.max(0, Math.min(100, run.health));
    healthFillEl.style.width = `${health}%`;
    healthTextEl.textContent = `${Math.round(health)}%`;
    if (kindEl) kindEl.textContent = run.kind;

    for (const entry of run.counts ?? []) {
      const countEl = countEls.get(entry.key);
      if (countEl) countEl.textContent = String(entry.count);
    }
    slotEls.forEach((slot, index) => slot?.classList.toggle('selected', index === run.selected));
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, setWorld, setPlants, updateHud, resize };
}
