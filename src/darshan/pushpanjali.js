import * as THREE from 'three';

const PETAL_COUNT = 180;
const DECAY_DURATION = 8.0; // 8-second opacity fade after settling

/**
 * Creates a slightly curled organic petal geometry for Genda (marigold) & Gulab (rose) petals.
 */
function createCurledPetalGeometry() {
  const geo = new THREE.PlaneGeometry(0.036, 0.048, 3, 4);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    // Taper base and round tip
    const ny = (y + 0.024) / 0.048; // 0..1
    const widthFactor = Math.sin(ny * Math.PI * 0.88 + 0.12);
    pos.setX(i, x * (0.35 + 0.85 * widthFactor));
    // Gentle cup curl along Z
    const curl = (x * x * 140) + Math.pow(ny - 0.45, 2) * 0.012;
    pos.setZ(i, curl);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Pushpanjali Flower Petal Shower Engine
 * Uses a single THREE.InstancedMesh (180 petals) with per-instance opacity decay.
 */
export function createPushpanjaliEngine() {
  const group = new THREE.Group();
  const geometry = createCurledPetalGeometry();

  const opacityArray = new Float32Array(PETAL_COUNT);
  const opacityAttr = new THREE.InstancedBufferAttribute(opacityArray, 1);
  opacityAttr.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('aOpacity', opacityAttr);

  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.62,
    metalness: 0.04,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
  });

  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aOpacity;
        varying float vInstanceOpacity;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vInstanceOpacity = aOpacity;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying float vInstanceOpacity;`
      )
      .replace(
        '#include <dithering_fragment>',
        `#include <dithering_fragment>
        gl_FragColor.a *= vInstanceOpacity;
        if (gl_FragColor.a < 0.005) discard;`
      );
  };

  const mesh = new THREE.InstancedMesh(geometry, material, PETAL_COUNT);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  group.add(mesh);

  // Sacred flower palette: Golden Marigold (Genda) & Velvety Crimson Rose (Gulab)
  const marigoldLight = new THREE.Color(0xffb71b);
  const marigoldDeep = new THREE.Color(0xff8c12);
  const roseCrimson = new THREE.Color(0xc81d45);
  const roseVelvet = new THREE.Color(0x9b1134);
  const tempColor = new THREE.Color();

  const petals = [];
  const dummy = new THREE.Object3D();

  for (let i = 0; i < PETAL_COUNT; i += 1) {
    const isMarigold = i % 2 === 0 || i % 5 === 0;
    if (isMarigold) {
      tempColor.copy(marigoldLight).lerp(marigoldDeep, Math.random());
    } else {
      tempColor.copy(roseCrimson).lerp(roseVelvet, Math.random());
    }
    mesh.setColorAt(i, tempColor);

    petals.push({
      active: false,
      settled: false,
      pos: new THREE.Vector3(0, -10, 0),
      vel: new THREE.Vector3(),
      rot: new THREE.Euler(),
      rotSpeed: new THREE.Vector3(),
      phase: Math.random() * Math.PI * 2,
      driftFreq: 1.5 + Math.random() * 1.8,
      driftAmp: 0.14 + Math.random() * 0.18,
      scale: 0.75 + Math.random() * 0.55,
      floorY: 0.004,
      settleTimer: 0,
      delay: 0,
    });

    dummy.position.set(0, -10, 0);
    dummy.scale.setScalar(0);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    opacityArray[i] = 0;
  }

  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  opacityAttr.needsUpdate = true;

  let hasActive = false;

  /**
   * Triggers a fresh shower of 180 flower petals from above the altar.
   */
  function triggerShower() {
    hasActive = true;
    for (let i = 0; i < PETAL_COUNT; i += 1) {
      const p = petals[i];
      const angle = Math.random() * Math.PI * 2;
      const radius = Math.sqrt(Math.random()) * 0.42;

      p.active = true;
      p.settled = false;
      p.settleTimer = 0;
      p.delay = Math.random() * 1.15; // Natural staggered release

      p.pos.set(
        Math.cos(angle) * radius,
        1.28 + Math.random() * 0.35,
        Math.sin(angle) * radius + 0.04
      );

      p.vel.set(
        (Math.random() - 0.5) * 0.16,
        -0.12 - Math.random() * 0.15,
        (Math.random() - 0.5) * 0.16
      );

      p.rot.set(
        Math.random() * Math.PI,
        Math.random() * Math.PI,
        Math.random() * Math.PI
      );
      p.rotSpeed.set(
        (Math.random() - 0.5) * 3.4,
        (Math.random() - 0.5) * 2.8,
        (Math.random() - 0.5) * 3.4
      );

      // Determine landing plane (either altar deck or surrounding floor)
      const distFromCenter = Math.hypot(p.pos.x, p.pos.z);
      if (distFromCenter < 0.22) {
        p.floorY = 0.235 + Math.random() * 0.008; // Pedestal platform around deity's feet
      } else if (distFromCenter < 0.34) {
        p.floorY = 0.095 + Math.random() * 0.006; // Middle tier
      } else {
        p.floorY = 0.004 + Math.random() * 0.005; // Physical floor
      }

      opacityArray[i] = 0;
    }
    opacityAttr.needsUpdate = true;
  }

  function update(elapsed, dt) {
    if (!hasActive) return;

    let anyAlive = false;
    const clampedDt = Math.min(dt, 0.05);

    for (let i = 0; i < PETAL_COUNT; i += 1) {
      const p = petals[i];
      if (!p.active) continue;

      if (p.delay > 0) {
        p.delay -= clampedDt;
        anyAlive = true;
        continue;
      }

      if (!p.settled) {
        // Gravity + aerodynamic drag & flutter
        p.vel.y = Math.max(p.vel.y - 0.42 * clampedDt, -0.48);
        const flutterX = Math.sin(elapsed * p.driftFreq + p.phase) * p.driftAmp;
        const flutterZ = Math.cos(elapsed * (p.driftFreq * 0.85) + p.phase) * p.driftAmp;

        p.pos.x += (p.vel.x + flutterX) * clampedDt;
        p.pos.y += p.vel.y * clampedDt;
        p.pos.z += (p.vel.z + flutterZ) * clampedDt;

        p.rot.x += p.rotSpeed.x * clampedDt;
        p.rot.y += p.rotSpeed.y * clampedDt;
        p.rot.z += p.rotSpeed.z * clampedDt;

        // Re-evaluate landing height based on drifted horizontal distance
        const dist = Math.hypot(p.pos.x, p.pos.z);
        const targetPlane = dist < 0.21 ? 0.236 : dist < 0.33 ? 0.096 : 0.005;

        if (p.pos.y <= targetPlane) {
          p.pos.y = targetPlane + Math.random() * 0.004;
          p.vel.set(0, 0, 0);
          p.settled = true;
          p.settleTimer = 0;
          // Rest fairly flat on surface
          p.rot.x = -Math.PI / 2 + (Math.random() - 0.5) * 0.25;
          p.rot.z = (Math.random() - 0.5) * 0.25;
        }

        opacityArray[i] = 0.96;
        anyAlive = true;
      } else {
        p.settleTimer += clampedDt;
        const fadeProgress = p.settleTimer / DECAY_DURATION;
        if (fadeProgress >= 1) {
          p.active = false;
          opacityArray[i] = 0;
          dummy.scale.setScalar(0);
          dummy.updateMatrix();
          mesh.setMatrixAt(i, dummy.matrix);
          continue;
        }
        // Smooth ease-out opacity decay over 8 seconds
        opacityArray[i] = 0.96 * Math.pow(1 - fadeProgress, 1.35);
        anyAlive = true;
      }

      dummy.position.copy(p.pos);
      dummy.rotation.copy(p.rot);
      dummy.scale.setScalar(p.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }

    mesh.instanceMatrix.needsUpdate = true;
    opacityAttr.needsUpdate = true;
    hasActive = anyAlive;
  }

  return {
    object: group,
    triggerShower,
    update,
    getActiveCount() {
      return petals.reduce((acc, p) => acc + (p.active ? 1 : 0), 0);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
