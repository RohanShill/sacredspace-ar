import * as THREE from 'three';
import { BEADS_PER_ROUND } from './sumeruState.js';

/**
 * Generates an organic Tulsi wood procedural texture with warm earthy grain striations.
 */
function createTulsiWoodTexture() {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#9b6434';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 180; i += 1) {
    const y = Math.random() * size;
    const h = 1 + Math.random() * 2.2;
    const shade = Math.random() > 0.5 ? 'rgba(64, 34, 14, 0.28)' : 'rgba(196, 144, 92, 0.22)';
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= size; x += 32) {
      ctx.lineTo(x, y + Math.sin(x * 0.045 + i) * 3.5);
    }
    ctx.lineTo(size, y + h);
    ctx.lineTo(0, y + h);
    ctx.closePath();
    ctx.fill();
  }

  for (let p = 0; p < 240; p += 1) {
    ctx.fillStyle = 'rgba(42, 20, 8, 0.2)';
    ctx.fillRect(Math.random() * size, Math.random() * size, 1.5, 1.5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * Creates a lathe-turned handcrafted Tulsi bead geometry with bore collars and organic ridges.
 */
function createCarvedBeadGeometry(radius = 0.009, heightRatio = 0.88) {
  const pts = [];
  const steps = 18;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const ang = t * Math.PI;
    let r = Math.sin(ang) * radius * (1 + 0.045 * Math.cos(ang * 4));
    if (i === 0 || i === steps) {
      r = radius * 0.24;
    } else if (i === 1 || i === steps - 1) {
      r = radius * 0.44;
    }
    const y = -Math.cos(ang) * radius * heightRatio;
    pts.push(new THREE.Vector2(r, y));
  }
  return new THREE.LatheGeometry(pts, 22);
}

/**
 * Builds the 3D closed CatmullRomCurve3 teardrop oval spline for the Tulsi Mala.
 */
function createMalaSpline() {
  const pts = [
    new THREE.Vector3(0.0, 0.185, -0.036),
    new THREE.Vector3(0.088, 0.115, -0.018),
    new THREE.Vector3(0.132, -0.015, 0.014),
    new THREE.Vector3(0.082, -0.145, 0.052),
    new THREE.Vector3(0.0, -0.182, 0.068),
    new THREE.Vector3(-0.082, -0.145, 0.052),
    new THREE.Vector3(-0.132, -0.015, 0.014),
    new THREE.Vector3(-0.088, 0.115, -0.018),
  ];
  return new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5);
}

/**
 * 3D Tulsi Japa Mala Renderer & Kinetic Wheel Controller
 * - 108 lathe-turned Tulsi beads oriented tangentially along the golden cord (1 InstancedMesh)
 * - Ornate carved brass lotus-crown Sumeru bead + 18-strand fanned crimson silk tassel (1 InstancedMesh)
 * - Golden active bead halo ring + smooth wheel tween + round-complete circumference ripple
 */
export function createJapaMala() {
  const group = new THREE.Group();
  group.visible = false;

  const spline = createMalaSpline();
  const woodTexture = createTulsiWoodTexture();

  // Braided golden-saffron connecting cord along the spline
  const cordGeo = new THREE.TubeGeometry(spline, 160, 0.0022, 8, true);
  const cordMat = new THREE.MeshStandardMaterial({
    color: 0xd9a143,
    roughness: 0.52,
    metalness: 0.22,
  });
  const cordMesh = new THREE.Mesh(cordGeo, cordMat);
  group.add(cordMesh);

  // 108 Carved Tulsi Beads (single InstancedMesh with per-instance glow attribute)
  const beadGeo = createCarvedBeadGeometry(0.009, 0.88);
  const glowArray = new Float32Array(BEADS_PER_ROUND);
  const glowAttr = new THREE.InstancedBufferAttribute(glowArray, 1);
  glowAttr.setUsage(THREE.DynamicDrawUsage);
  beadGeo.setAttribute('aGlow', glowAttr);

  const beadMat = new THREE.MeshStandardMaterial({
    color: 0xa46c3a,
    map: woodTexture,
    roughness: 0.54,
    metalness: 0.06,
  });

  beadMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aGlow;
        varying float vBeadGlow;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vBeadGlow = aGlow;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying float vBeadGlow;`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        vec3 warmGoldGlow = vec3(1.0, 0.74, 0.20);
        totalEmissiveRadiance += warmGoldGlow * vBeadGlow * 1.55;`
      );
  };

  const beadsMesh = new THREE.InstancedMesh(beadGeo, beadMat, BEADS_PER_ROUND);
  beadsMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(beadsMesh);

  const beadScales = new Float32Array(BEADS_PER_ROUND);
  const baseWood = new THREE.Color(0xffffff);
  const warmWood = new THREE.Color(0xe6c8a6);
  const tempColor = new THREE.Color();
  for (let i = 0; i < BEADS_PER_ROUND; i += 1) {
    beadScales[i] = 0.95 + ((i * 37) % 13) * 0.008;
    tempColor.copy(baseWood).lerp(warmWood, ((i * 19) % 10) / 10);
    beadsMesh.setColorAt(i, tempColor);
  }
  if (beadsMesh.instanceColor) beadsMesh.instanceColor.needsUpdate = true;

  // Golden Halo Ring highlighting the active chanting bead
  const haloGeo = new THREE.TorusGeometry(0.0175, 0.0014, 10, 32);
  const haloMat = new THREE.MeshBasicMaterial({
    color: 0xffdf72,
    transparent: true,
    opacity: 0.85,
  });
  const activeHalo = new THREE.Mesh(haloGeo, haloMat);
  group.add(activeHalo);

  // Enlarged Carved Sumeru (Guru) Bead + Ornate Brass Lotus Crown + Fanned Silk Tassel
  const sumeruGroup = new THREE.Group();
  group.add(sumeruGroup);

  const sumeruGeo = createCarvedBeadGeometry(0.0155, 0.96);
  const sumeruMat = new THREE.MeshStandardMaterial({
    color: 0x854e24,
    map: woodTexture,
    roughness: 0.44,
    metalness: 0.12,
    emissive: 0x241203,
  });
  const sumeruBead = new THREE.Mesh(sumeruGeo, sumeruMat);
  sumeruGroup.add(sumeruBead);

  const goldCapMat = new THREE.MeshStandardMaterial({
    color: 0xebba4c,
    roughness: 0.22,
    metalness: 0.88,
  });

  // Top finial on Sumeru
  const topFinialGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.008, 0.0125),
      new THREE.Vector2(0.012, 0.0155),
      new THREE.Vector2(0.0065, 0.018),
      new THREE.Vector2(0.0, 0.022),
    ],
    20
  );
  const topFinial = new THREE.Mesh(topFinialGeo, goldCapMat);
  sumeruGroup.add(topFinial);

  // Multi-tiered carved lotus bell collar below Sumeru
  const bellCapGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0055, -0.029),
      new THREE.Vector2(0.0095, -0.025),
      new THREE.Vector2(0.0085, -0.022),
      new THREE.Vector2(0.0145, -0.018),
      new THREE.Vector2(0.013, -0.014),
      new THREE.Vector2(0.008, -0.012),
    ],
    24
  );
  const bellCap = new THREE.Mesh(bellCapGeo, goldCapMat);
  sumeruGroup.add(bellCap);

  // 18 Fanned Silk Tassel Strands (1 InstancedMesh)
  const TASSEL_STRANDS = 18;
  const strandGeo = new THREE.CylinderGeometry(0.001, 0.0016, 0.056, 6);
  const strandMat = new THREE.MeshStandardMaterial({
    color: 0xd42c36,
    roughness: 0.62,
    metalness: 0.06,
  });
  const tasselMesh = new THREE.InstancedMesh(strandGeo, strandMat, TASSEL_STRANDS);
  const tasselDummy = new THREE.Object3D();
  for (let s = 0; s < TASSEL_STRANDS; s += 1) {
    const a = (s / TASSEL_STRANDS) * Math.PI * 2;
    const r = s % 3 === 0 ? 0.0032 : 0.006;
    const tilt = s % 3 === 0 ? 0.09 : 0.19;
    tasselDummy.position.set(Math.cos(a) * r, -0.054, Math.sin(a) * r);
    tasselDummy.rotation.set(Math.sin(a) * tilt, 0, -Math.cos(a) * tilt);
    tasselDummy.updateMatrix();
    tasselMesh.setMatrixAt(s, tasselDummy.matrix);
  }
  tasselMesh.instanceMatrix.needsUpdate = true;
  sumeruGroup.add(tasselMesh);

  // Warm key & fill lights for crisp wood-grain & brass highlights
  const malaLight = new THREE.PointLight(0xffe4aa, 1.15, 1.4, 1.4);
  malaLight.position.set(0.08, 0.12, 0.32);
  group.add(malaLight);

  const TOTAL_SLOTS = BEADS_PER_ROUND + 1;
  let activeBeadIndex = 0;
  let targetSlotOffset = 0;
  let currentSlotOffset = 0;
  let pulseProgress = 1;
  let rippleActive = false;
  let rippleProgress = 0;

  const dummy = new THREE.Object3D();
  const tempPos = new THREE.Vector3();
  const tempTangent = new THREE.Vector3();
  const yAxis = new THREE.Vector3(0, 1, 0);
  const beadQuat = new THREE.Quaternion();

  function setActiveBead(index, { immediate = false, triggerPulse = true } = {}) {
    activeBeadIndex = THREE.MathUtils.clamp(index, 0, BEADS_PER_ROUND - 1);
    targetSlotOffset = 0.5 - (activeBeadIndex + 1) / TOTAL_SLOTS;
    if (immediate) {
      currentSlotOffset = targetSlotOffset;
    }
    if (triggerPulse) {
      pulseProgress = 0;
    }
  }

  function triggerGoldenRipple() {
    rippleActive = true;
    rippleProgress = 0;
  }

  function update(elapsed, dt) {
    if (!group.visible) return;
    const clampedDt = Math.min(dt, 0.05);

    let diff = targetSlotOffset - currentSlotOffset;
    while (diff > 0.5) diff -= 1;
    while (diff < -0.5) diff += 1;
    currentSlotOffset += diff * Math.min(1, clampedDt * 12);

    if (pulseProgress < 1) {
      pulseProgress = Math.min(1, pulseProgress + clampedDt * 2.8);
    }
    const easeOutQuad = 1 - Math.pow(1 - pulseProgress, 2);

    if (rippleActive) {
      rippleProgress += clampedDt * 1.05;
      if (rippleProgress >= 1) {
        rippleActive = false;
        rippleProgress = 0;
      }
    }

    // Position Sumeru bead & keep tassel hanging naturally
    const sumeruU = (((currentSlotOffset % 1) + 1) % 1);
    spline.getPointAt(sumeruU, tempPos);
    sumeruGroup.position.copy(tempPos);
    sumeruGroup.rotation.z = Math.sin(elapsed * 2.1) * 0.035;

    // Position & orient all 108 carved Tulsi beads tangentially along the cord
    for (let i = 0; i < BEADS_PER_ROUND; i += 1) {
      const slot = i + 1;
      const u = ((((slot / TOTAL_SLOTS) + currentSlotOffset) % 1) + 1) % 1;
      spline.getPointAt(u, tempPos);
      spline.getTangentAt(u, tempTangent);
      beadQuat.setFromUnitVectors(yAxis, tempTangent);

      let glow = 0;
      let scaleBoost = 1;

      if (i === activeBeadIndex) {
        glow = 0.65 + 0.45 * easeOutQuad;
        scaleBoost = 1.32 + 0.08 * Math.sin(elapsed * 4);
        activeHalo.position.copy(tempPos);
        activeHalo.scale.setScalar(1 + 0.08 * Math.sin(elapsed * 4));
      }

      if (rippleActive) {
        const beadNorm = i / BEADS_PER_ROUND;
        const waveDist = Math.abs(beadNorm - rippleProgress);
        const wave = Math.max(0, 1 - waveDist * 8.5);
        glow = Math.max(glow, wave * 1.25);
        scaleBoost = Math.max(scaleBoost, 1 + wave * 0.28);
      }

      glowArray[i] = glow;

      dummy.position.copy(tempPos);
      dummy.quaternion.copy(beadQuat);
      dummy.scale.setScalar(beadScales[i] * scaleBoost);
      dummy.updateMatrix();
      beadsMesh.setMatrixAt(i, dummy.matrix);
    }

    beadsMesh.instanceMatrix.needsUpdate = true;
    glowAttr.needsUpdate = true;
  }

  setActiveBead(0, { immediate: true, triggerPulse: false });
  update(0, 0.016);

  return {
    object: group,
    setActiveBead,
    triggerGoldenRipple,
    update,
    dispose() {
      if (woodTexture) woodTexture.dispose();
      cordGeo.dispose();
      cordMat.dispose();
      beadGeo.dispose();
      beadMat.dispose();
      haloGeo.dispose();
      haloMat.dispose();
      sumeruGeo.dispose();
      sumeruMat.dispose();
      topFinialGeo.dispose();
      bellCapGeo.dispose();
      goldCapMat.dispose();
      strandGeo.dispose();
      strandMat.dispose();
    },
  };
}
