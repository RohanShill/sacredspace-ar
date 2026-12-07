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

  ctx.fillStyle = '#8d5b34';
  ctx.fillRect(0, 0, size, size);

  // Organic wood-grain striations
  for (let i = 0; i < 160; i += 1) {
    const y = Math.random() * size;
    const h = 1 + Math.random() * 2.5;
    const shade = Math.random() > 0.5 ? 'rgba(62, 34, 15, 0.24)' : 'rgba(182, 134, 86, 0.2)';
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= size; x += 32) {
      ctx.lineTo(x, y + Math.sin(x * 0.04 + i) * 3.5);
    }
    ctx.lineTo(size, y + h);
    ctx.lineTo(0, y + h);
    ctx.closePath();
    ctx.fill();
  }

  // Subtle natural pore speckles
  for (let p = 0; p < 240; p += 1) {
    ctx.fillStyle = 'rgba(44, 22, 10, 0.18)';
    ctx.fillRect(Math.random() * size, Math.random() * size, 1.5, 1.5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * Builds the 3D closed CatmullRomCurve3 teardrop oval spline for the Tulsi Mala.
 * Index u = 0.5 sits at the lower foreground focal point; u = 0.0 is the upper apex.
 */
function createMalaSpline() {
  const pts = [
    new THREE.Vector3(0.0, 0.19, -0.04),    // 0.00 Apex (top)
    new THREE.Vector3(0.088, 0.115, -0.02),
    new THREE.Vector3(0.132, -0.015, 0.015),
    new THREE.Vector3(0.082, -0.145, 0.055),
    new THREE.Vector3(0.0, -0.185, 0.072),  // 0.50 Foreground focal point
    new THREE.Vector3(-0.082, -0.145, 0.055),
    new THREE.Vector3(-0.132, -0.015, 0.015),
    new THREE.Vector3(-0.088, 0.115, -0.02),
  ];
  return new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5);
}

/**
 * 3D Tulsi Japa Mala Renderer & Kinetic Wheel Controller
 * - 108 Tulsi beads in a single THREE.InstancedMesh with per-instance emissive glow
 * - Ornate Sumeru (Guru) bead with golden cap & hanging silk tassel (1 InstancedMesh)
 * - Smooth spline-based wheel tween & golden round-completion circumference ripple
 */
export function createJapaMala() {
  const group = new THREE.Group();
  group.visible = false;

  const spline = createMalaSpline();
  const woodTexture = createTulsiWoodTexture();

  // Subtle connecting cord along the spline
  const cordGeo = new THREE.TubeGeometry(spline, 140, 0.0016, 6, true);
  const cordMat = new THREE.MeshStandardMaterial({
    color: 0xc29246,
    roughness: 0.7,
    metalness: 0.15,
  });
  const cordMesh = new THREE.Mesh(cordGeo, cordMat);
  group.add(cordMesh);

  // 108 Chanting Beads (single InstancedMesh with custom per-instance glow attribute)
  const beadGeo = new THREE.SphereGeometry(0.0086, 16, 14);
  const glowArray = new Float32Array(BEADS_PER_ROUND);
  const glowAttr = new THREE.InstancedBufferAttribute(glowArray, 1);
  glowAttr.setUsage(THREE.DynamicDrawUsage);
  beadGeo.setAttribute('aGlow', glowAttr);

  const beadMat = new THREE.MeshStandardMaterial({
    color: 0x9b663a,
    map: woodTexture,
    roughness: 0.56,
    metalness: 0.08,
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
        vec3 warmGoldGlow = vec3(1.0, 0.72, 0.18);
        totalEmissiveRadiance += warmGoldGlow * vBeadGlow * 1.45;`
      );
  };

  const beadsMesh = new THREE.InstancedMesh(beadGeo, beadMat, BEADS_PER_ROUND);
  beadsMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(beadsMesh);

  // Organic subtle per-bead wood tint & slight size variation
  const beadScales = new Float32Array(BEADS_PER_ROUND);
  const baseWood = new THREE.Color(0xffffff);
  const warmWood = new THREE.Color(0xe6c8a6);
  const tempColor = new THREE.Color();
  for (let i = 0; i < BEADS_PER_ROUND; i += 1) {
    beadScales[i] = 0.94 + ((i * 37) % 13) * 0.01;
    tempColor.copy(baseWood).lerp(warmWood, ((i * 19) % 10) / 10);
    beadsMesh.setColorAt(i, tempColor);
  }
  if (beadsMesh.instanceColor) beadsMesh.instanceColor.needsUpdate = true;

  // Enlarged Sumeru (Guru) Bead + Golden Cap + Silk Tassel
  const sumeruGroup = new THREE.Group();
  group.add(sumeruGroup);

  const sumeruGeo = new THREE.SphereGeometry(0.0138, 22, 18);
  const sumeruMat = new THREE.MeshStandardMaterial({
    color: 0x7a4822,
    map: woodTexture,
    roughness: 0.42,
    metalness: 0.15,
    emissive: 0x2b1704,
  });
  const sumeruBead = new THREE.Mesh(sumeruGeo, sumeruMat);
  sumeruGroup.add(sumeruBead);

  const goldCapMat = new THREE.MeshStandardMaterial({
    color: 0xe6b447,
    roughness: 0.24,
    metalness: 0.88,
  });
  const capRing = new THREE.Mesh(new THREE.TorusGeometry(0.0115, 0.0024, 10, 24), goldCapMat);
  capRing.rotation.x = Math.PI / 2;
  capRing.position.y = -0.006;
  sumeruGroup.add(capRing);

  const capCone = new THREE.Mesh(new THREE.ConeGeometry(0.0105, 0.018, 16), goldCapMat);
  capCone.rotation.x = Math.PI;
  capCone.position.y = -0.018;
  sumeruGroup.add(capCone);

  // Silk Tassel strands rendered in 1 InstancedMesh
  const TASSLE_STRANDS = 14;
  const strandGeo = new THREE.CylinderGeometry(0.0009, 0.0014, 0.056, 6);
  const strandMat = new THREE.MeshStandardMaterial({
    color: 0xd9383a, // Sacred vermilion silk
    roughness: 0.65,
    metalness: 0.08,
  });
  const tasselMesh = new THREE.InstancedMesh(strandGeo, strandMat, TASSLE_STRANDS);
  const tasselDummy = new THREE.Object3D();
  for (let s = 0; s < TASSLE_STRANDS; s += 1) {
    const a = (s / TASSLE_STRANDS) * Math.PI * 2;
    const r = 0.003 + (s % 2) * 0.0025;
    tasselDummy.position.set(Math.cos(a) * r, -0.05, Math.sin(a) * r);
    tasselDummy.rotation.set(Math.sin(a) * 0.09, 0, -Math.cos(a) * 0.09);
    tasselDummy.updateMatrix();
    tasselMesh.setMatrixAt(s, tasselDummy.matrix);
  }
  tasselMesh.instanceMatrix.needsUpdate = true;
  sumeruGroup.add(tasselMesh);

  // Soft warm spotlight illuminating the foreground focal bead
  const malaLight = new THREE.PointLight(0xffdf9e, 0.85, 1.2, 1.5);
  malaLight.position.set(0, -0.08, 0.25);
  group.add(malaLight);

  // Animation state
  // Total 109 slots along closed loop: slot 0 = Sumeru, slots 1..108 = beads 0..107
  const TOTAL_SLOTS = BEADS_PER_ROUND + 1;
  let activeBeadIndex = 0;
  let targetSlotOffset = 0;
  let currentSlotOffset = 0;
  let pulseProgress = 1; // 0..1 ease-out quadratic glow ramp
  let rippleActive = false;
  let rippleProgress = 0;

  const dummy = new THREE.Object3D();
  const tempPos = new THREE.Vector3();

  function setActiveBead(index, { immediate = false, triggerPulse = true } = {}) {
    activeBeadIndex = THREE.MathUtils.clamp(index, 0, BEADS_PER_ROUND - 1);
    // Place activeBeadIndex (slot = activeBeadIndex + 1) at foreground u = 0.5
    // u_slot(s) = ((s / TOTAL_SLOTS) + offset) mod 1
    // Want (activeBeadIndex + 1)/TOTAL_SLOTS + offset = 0.5 => offset = 0.5 - (activeBeadIndex + 1)/TOTAL_SLOTS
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

    // Smooth angular wheel tween along the 3D spline
    // Wrap delta cleanly along shortest circular path
    let diff = targetSlotOffset - currentSlotOffset;
    while (diff > 0.5) diff -= 1;
    while (diff < -0.5) diff += 1;
    currentSlotOffset += diff * Math.min(1, clampedDt * 12);

    // Ease-out quadratic ramp for active bead glow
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

    // Position Sumeru bead (slot 0)
    const sumeruU = (((currentSlotOffset % 1) + 1) % 1);
    spline.getPointAt(sumeruU, tempPos);
    sumeruGroup.position.copy(tempPos);
    // Keep tassel gently swaying under gravity
    sumeruGroup.rotation.z = Math.sin(elapsed * 2.2) * 0.03;

    // Position 108 Tulsi beads (slots 1..108)
    for (let i = 0; i < BEADS_PER_ROUND; i += 1) {
      const slot = i + 1;
      const u = ((((slot / TOTAL_SLOTS) + currentSlotOffset) % 1) + 1) % 1;
      spline.getPointAt(u, tempPos);

      let glow = 0;
      let scaleBoost = 1;

      if (i === activeBeadIndex) {
        glow = 0.55 + 0.45 * easeOutQuad;
        scaleBoost = 1.18 + 0.08 * Math.sin(elapsed * 4);
      }

      if (rippleActive) {
        const beadNorm = i / BEADS_PER_ROUND;
        const waveDist = Math.abs(beadNorm - rippleProgress);
        const wave = Math.max(0, 1 - waveDist * 8.5);
        glow = Math.max(glow, wave * 1.25);
        scaleBoost = Math.max(scaleBoost, 1 + wave * 0.26);
      }

      glowArray[i] = glow;

      dummy.position.copy(tempPos);
      dummy.scale.setScalar(beadScales[i] * scaleBoost);
      dummy.rotation.set(i * 0.4, elapsed * 0.15 + i * 0.2, 0);
      dummy.updateMatrix();
      beadsMesh.setMatrixAt(i, dummy.matrix);
    }

    beadsMesh.instanceMatrix.needsUpdate = true;
    glowAttr.needsUpdate = true;

    // Subtle meditative breathing float
    group.position.y += Math.sin(elapsed * 1.4) * 0.00018;
  }

  // Initialize at Bead 0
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
      sumeruGeo.dispose();
      sumeruMat.dispose();
      goldCapMat.dispose();
      strandGeo.dispose();
      strandMat.dispose();
    },
  };
}
