import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';

/**
 * Generates a procedural warm ivory marble texture with delicate golden-grey veining.
 */
function createMarbleTexture() {
  if (typeof document === 'undefined') return null;
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#f7f1e7');
  grad.addColorStop(0.5, '#efe6d8');
  grad.addColorStop(1, '#f4ecdf');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 40; i += 1) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 40 + Math.random() * 90;
    const rad = ctx.createRadialGradient(x, y, 2, x, y, r);
    rad.addColorStop(0, 'rgba(218, 202, 180, 0.14)');
    rad.addColorStop(1, 'rgba(218, 202, 180, 0)');
    ctx.fillStyle = rad;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  for (let v = 0; v < 16; v += 1) {
    ctx.beginPath();
    let vx = Math.random() * size;
    let vy = Math.random() * size;
    ctx.moveTo(vx, vy);
    for (let s = 0; s < 14; s += 1) {
      vx += (Math.random() - 0.35) * 44;
      vy += (Math.random() - 0.45) * 44;
      ctx.lineTo(vx, vy);
    }
    ctx.strokeStyle = v % 4 === 0 ? 'rgba(196, 159, 92, 0.18)' : 'rgba(155, 146, 134, 0.16)';
    ctx.lineWidth = 0.8 + Math.random() * 1.4;
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

/**
 * Helper: builds a smoothly tapered curved limb (arm/leg) along a 3D CatmullRomCurve3.
 */
function createTaperedLimbGeometry(points, radiusFn, tubularSegments = 24, radialSegments = 14) {
  const curve = new THREE.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  const P = new THREE.Vector3();
  const N = new THREE.Vector3();
  const vertex = new THREE.Vector3();
  const normal = new THREE.Vector3();

  for (let i = 0; i <= tubularSegments; i += 1) {
    const t = i / tubularSegments;
    curve.getPointAt(t, P);
    N.copy(frames.normals[i]);
    const B = frames.binormals[i];
    const r = radiusFn(t);

    for (let j = 0; j <= radialSegments; j += 1) {
      const v = (j / radialSegments) * Math.PI * 2;
      const sin = Math.sin(v);
      const cos = -Math.cos(v);

      normal.x = cos * N.x + sin * B.x;
      normal.y = cos * N.y + sin * B.y;
      normal.z = cos * N.z + sin * B.z;
      normal.normalize();

      vertex.x = P.x + r * normal.x;
      vertex.y = P.y + r * normal.y;
      vertex.z = P.z + r * normal.z;

      positions.push(vertex.x, vertex.y, vertex.z);
      normals.push(normal.x, normal.y, normal.z);
      uvs.push(j / radialSegments, t);
    }
  }

  for (let j = 1; j <= tubularSegments; j += 1) {
    for (let i = 1; i <= radialSegments; i += 1) {
      const a = (radialSegments + 1) * (j - 1) + (i - 1);
      const b = (radialSegments + 1) * j + (i - 1);
      const c = (radialSegments + 1) * j + i;
      const d = (radialSegments + 1) * (j - 1) + i;
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setIndex(indices);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return geo;
}

/**
 * Helper: builds a sculpted pleated Pitambara dhoti skirt using sinusoidal folds.
 */
function createPleatedDhotiGeometry() {
  const radialSegs = 48;
  const heightSegs = 16;
  const geo = new THREE.CylinderGeometry(0.048, 0.068, 0.135, radialSegs, heightSegs, false);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const angle = Math.atan2(z, x);
    const ny = 1 - (y + 0.0675) / 0.135; // 0 at waist -> 1 at hem
    const pleat = Math.sin(angle * 11) * 0.0048 * ny;
    const flare = Math.pow(ny, 1.35) * 0.012;
    const r = Math.hypot(x, z);
    if (r > 0.001) {
      const scale = (r + pleat + flare) / r;
      pos.setX(i, x * scale);
      pos.setZ(i, z * scale);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Helper: builds an articulated sculpted hand holding the flute.
 */
function createSculptedHand(skinMat, goldMat, side = 1) {
  const hand = new THREE.Group();

  // Palm
  const palm = new THREE.Mesh(new THREE.SphereGeometry(0.0125, 12, 10), skinMat);
  palm.scale.set(0.9, 0.72, 1.15);
  hand.add(palm);

  // 4 curled fingers gracefully touching the flute
  for (let f = 0; f < 4; f += 1) {
    const finger = new THREE.Mesh(new THREE.CapsuleGeometry(0.0028, 0.012, 4, 8), skinMat);
    finger.position.set((f - 1.5) * 0.0045 * side, 0.007, 0.006);
    finger.rotation.x = 0.75;
    hand.add(finger);
  }

  // Thumb
  const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.003, 0.01, 4, 8), skinMat);
  thumb.position.set(-0.008 * side, -0.003, 0.008);
  thumb.rotation.z = 0.6 * side;
  hand.add(thumb);

  // Golden Kankana (wrist bangle)
  const bangle = new THREE.Mesh(new THREE.TorusGeometry(0.013, 0.0025, 8, 20), goldMat);
  bangle.rotation.x = Math.PI / 2;
  bangle.position.y = -0.012;
  hand.add(bangle);

  return hand;
}

/**
 * Builds a richly sculpted, anatomically graceful Lord Krishna Murti
 * in classic Tribhanga pose with pleated Pitambara, Vanamala garland,
 * Uttariya shawl, ornate Mukuta with Mor Pankh, and Venu flute.
 */
function createProceduralKrishnaMurti(goldMat) {
  const murti = new THREE.Group();
  murti.name = 'ProceduralKrishnaMurti';

  // Sculptural Neelamegha-Shyama finish (velvety satin, not plastic/metallic)
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0x223e6b,
    roughness: 0.62,
    metalness: 0.04,
  });

  const pitambaraMat = new THREE.MeshStandardMaterial({
    color: 0xf2aa22,
    roughness: 0.44,
    metalness: 0.16,
  });

  const sashMat = new THREE.MeshStandardMaterial({
    color: 0xd96b27,
    roughness: 0.48,
    metalness: 0.12,
  });

  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x11131a,
    roughness: 0.55,
    metalness: 0.08,
  });

  const lotusMat = new THREE.MeshStandardMaterial({
    color: 0xe66d8c,
    roughness: 0.46,
    metalness: 0.05,
  });

  const rubyMat = new THREE.MeshStandardMaterial({
    color: 0xc91838,
    emissive: 0x3b040e,
    roughness: 0.2,
    metalness: 0.35,
  });

  const emeraldMat = new THREE.MeshStandardMaterial({
    color: 0x0f8a5f,
    emissive: 0x032619,
    roughness: 0.25,
    metalness: 0.3,
  });

  // 1. Multi-layered Bloomed Lotus Peetha
  const peethaBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.082, 0.098, 0.026, 28),
    goldMat
  );
  peethaBase.position.y = 0.013;
  peethaBase.castShadow = true;
  murti.add(peethaBase);

  const petalShape = new THREE.Shape();
  petalShape.moveTo(0, 0);
  petalShape.quadraticCurveTo(0.02, 0.018, 0, 0.042);
  petalShape.quadraticCurveTo(-0.02, 0.018, 0, 0);
  const lotusPetalGeo = new THREE.ExtrudeGeometry(petalShape, {
    depth: 0.004,
    bevelEnabled: true,
    bevelThickness: 0.002,
    bevelSize: 0.002,
    bevelSegments: 2,
  });

  for (let i = 0; i < 14; i += 1) {
    const a = (i / 14) * Math.PI * 2;
    const p = new THREE.Mesh(lotusPetalGeo, lotusMat);
    p.position.set(Math.sin(a) * 0.072, 0.018, Math.cos(a) * 0.072);
    p.rotation.y = a;
    p.rotation.x = 1.05;
    p.castShadow = true;
    murti.add(p);
  }

  // 2. Sculpted Tribhanga Legs, Feet & Anklets (Nupura)
  // Left standing leg (supporting hip sway)
  const leftLegGeo = createTaperedLimbGeometry(
    [
      new THREE.Vector3(-0.022, 0.22, 0.0),
      new THREE.Vector3(-0.024, 0.135, 0.004),
      new THREE.Vector3(-0.018, 0.042, 0.005),
    ],
    (t) => THREE.MathUtils.lerp(0.024, 0.012, t)
  );
  const leftLeg = new THREE.Mesh(leftLegGeo, pitambaraMat);
  leftLeg.castShadow = true;
  murti.add(leftLeg);

  // Right gracefully bent & crossed leg
  const rightLegGeo = createTaperedLimbGeometry(
    [
      new THREE.Vector3(0.022, 0.22, 0.004),
      new THREE.Vector3(0.026, 0.14, 0.032),
      new THREE.Vector3(-0.012, 0.052, 0.038),
    ],
    (t) => THREE.MathUtils.lerp(0.023, 0.0115, t)
  );
  const rightLeg = new THREE.Mesh(rightLegGeo, pitambaraMat);
  rightLeg.castShadow = true;
  murti.add(rightLeg);

  // Bare lotus feet + golden anklets
  const footGeo = new THREE.SphereGeometry(0.015, 14, 12);
  footGeo.scale(0.85, 0.52, 1.55);

  const leftFoot = new THREE.Mesh(footGeo, skinMat);
  leftFoot.position.set(-0.018, 0.034, 0.014);
  leftFoot.rotation.y = -0.12;
  murti.add(leftFoot);

  const rightFoot = new THREE.Mesh(footGeo, skinMat);
  rightFoot.position.set(-0.018, 0.042, 0.044);
  rightFoot.rotation.y = 0.45;
  rightFoot.rotation.x = 0.28;
  murti.add(rightFoot);

  const ankletGeo = new THREE.TorusGeometry(0.013, 0.0024, 8, 18);
  const leftAnklet = new THREE.Mesh(ankletGeo, goldMat);
  leftAnklet.rotation.x = Math.PI / 2;
  leftAnklet.position.set(-0.018, 0.046, 0.006);
  const rightAnklet = new THREE.Mesh(ankletGeo, goldMat);
  rightAnklet.rotation.x = Math.PI / 2;
  rightAnklet.position.set(-0.012, 0.056, 0.038);
  murti.add(leftAnklet, rightAnklet);

  // 3. Pleated Pitambara Dhoti, Waistband (Mekhala) & Front Patka Sash
  const dhoti = new THREE.Mesh(createPleatedDhotiGeometry(), pitambaraMat);
  dhoti.position.set(0.006, 0.215, 0.004);
  dhoti.rotation.z = -0.05;
  dhoti.castShadow = true;
  murti.add(dhoti);

  // Central pleated front drape (Patka)
  const patkaCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.008, 0.275, 0.048),
    new THREE.Vector3(0.005, 0.19, 0.068),
    new THREE.Vector3(0.0, 0.11, 0.062),
  ]);
  const patka = new THREE.Mesh(
    new THREE.TubeGeometry(patkaCurve, 18, 0.013, 8, false),
    sashMat
  );
  patka.scale.set(1.35, 1, 0.45);
  patka.castShadow = true;
  murti.add(patka);

  // Jeweled Golden Waistband (Kamarbandh)
  const waistBelt = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.0075, 12, 32), goldMat);
  waistBelt.rotation.x = Math.PI / 2;
  waistBelt.rotation.y = -0.06;
  waistBelt.position.set(0.008, 0.274, 0.004);
  murti.add(waistBelt);

  const beltClasp = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 10, 10), rubyMat);
  beltClasp.position.set(0.008, 0.274, 0.052);
  murti.add(beltClasp);

  // 4. Sculpted Upper Torso & Neck (LatheGeometry for smooth anatomical silhouette)
  const torsoProfile = [
    new THREE.Vector2(0.036, 0.0),    // Waist
    new THREE.Vector2(0.034, 0.028),  // Narrow waist curve
    new THREE.Vector2(0.043, 0.068),  // Ribcage
    new THREE.Vector2(0.054, 0.112),  // Chest/pec breadth
    new THREE.Vector2(0.050, 0.136),  // Shoulder slope
    new THREE.Vector2(0.022, 0.152),  // Collarbone taper
    new THREE.Vector2(0.017, 0.175),  // Graceful neck
    new THREE.Vector2(0.018, 0.192),  // Neck top
  ];
  const torsoGeo = new THREE.LatheGeometry(torsoProfile, 28);
  const torso = new THREE.Mesh(torsoGeo, skinMat);
  torso.scale.set(1.06, 1.0, 0.78); // Broad shoulders, natural depth
  torso.position.set(0.002, 0.268, 0.0);
  torso.rotation.z = 0.075; // Gentle Tribhanga counter-lean
  torso.castShadow = true;
  murti.add(torso);

  // Rounded anatomical shoulder caps
  const shoulderGeo = new THREE.SphereGeometry(0.022, 16, 14);
  const leftShoulder = new THREE.Mesh(shoulderGeo, skinMat);
  leftShoulder.position.set(-0.052, 0.396, 0.002);
  const rightShoulder = new THREE.Mesh(shoulderGeo, skinMat);
  rightShoulder.position.set(0.042, 0.402, 0.002);
  murti.add(leftShoulder, rightShoulder);

  // Golden armlets (Keyura / Bajuband)
  const armletGeo = new THREE.TorusGeometry(0.017, 0.0028, 8, 18);
  const leftArmlet = new THREE.Mesh(armletGeo, goldMat);
  leftArmlet.position.set(-0.062, 0.36, 0.012);
  leftArmlet.rotation.set(1.1, 0.2, 0.4);
  const rightArmlet = new THREE.Mesh(armletGeo, goldMat);
  rightArmlet.position.set(0.054, 0.365, 0.012);
  rightArmlet.rotation.set(1.1, -0.2, -0.4);
  murti.add(leftArmlet, rightArmlet);

  // 5. Sacred Necklaces, Kaustubha Mani, Uttariya Shawl & Vanamala Garland
  const choker = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.0042, 10, 26), goldMat);
  choker.position.set(-0.008, 0.422, 0.006);
  choker.rotation.x = Math.PI * 0.46;
  murti.add(choker);

  const hara = new THREE.Mesh(new THREE.TorusGeometry(0.037, 0.0045, 10, 28), goldMat);
  hara.position.set(-0.006, 0.396, 0.014);
  hara.rotation.x = Math.PI * 0.38;
  murti.add(hara);

  const kaustubha = new THREE.Mesh(new THREE.OctahedronGeometry(0.0085, 1), rubyMat);
  kaustubha.position.set(-0.005, 0.368, 0.044);
  murti.add(kaustubha);

  // Vanamala (long flower garland reaching below the knees)
  const vanamalaCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.036, 0.408, 0.014),
    new THREE.Vector3(-0.044, 0.31, 0.042),
    new THREE.Vector3(-0.025, 0.19, 0.058),
    new THREE.Vector3(0.006, 0.138, 0.062),
    new THREE.Vector3(0.032, 0.195, 0.055),
    new THREE.Vector3(0.034, 0.315, 0.042),
    new THREE.Vector3(0.024, 0.412, 0.014),
  ]);
  const vanamalaBase = new THREE.Mesh(
    new THREE.TubeGeometry(vanamalaCurve, 44, 0.0065, 8, false),
    emeraldMat
  );
  vanamalaBase.castShadow = true;
  murti.add(vanamalaBase);

  // Sculpted marigold/rose blossoms studded along the Vanamala
  const blossomGeo = new THREE.SphereGeometry(0.0085, 8, 8);
  const blossomColors = [0xffb829, 0xe84868, 0xfff6dc];
  for (let b = 0; b <= 20; b += 1) {
    const pt = vanamalaCurve.getPointAt(b / 20);
    const mat = b % 3 === 0 ? pitambaraMat : b % 3 === 1 ? lotusMat : new THREE.MeshStandardMaterial({ color: blossomColors[2], roughness: 0.5 });
    const flower = new THREE.Mesh(blossomGeo, mat);
    flower.position.copy(pt);
    murti.add(flower);
  }

  // Flowing Uttariya (saffron-gold silk shoulder shawl)
  const uttariyaCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.052, 0.408, -0.012),
    new THREE.Vector3(-0.058, 0.33, 0.025),
    new THREE.Vector3(-0.072, 0.25, 0.022),
    new THREE.Vector3(-0.088, 0.175, 0.005),
  ]);
  const uttariya = new THREE.Mesh(
    new THREE.TubeGeometry(uttariyaCurve, 22, 0.011, 8, false),
    sashMat
  );
  uttariya.scale.set(1.2, 1, 0.45);
  murti.add(uttariya);

  // 6. Sculpted Head, Serene Lotus Face, Hair Curls & Ornate Mukuta Crown
  const headGroup = new THREE.Group();
  headGroup.position.set(-0.011, 0.468, 0.006);
  headGroup.rotation.z = -0.11;
  headGroup.rotation.y = 0.09;
  murti.add(headGroup);

  // Cranium & soft jawline
  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.041, 26, 22), skinMat);
  headMesh.scale.set(0.88, 1.04, 0.94);
  headMesh.castShadow = true;
  headGroup.add(headMesh);

  // Subtle nose bridge
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.0048, 0.014, 10), skinMat);
  nose.rotation.x = Math.PI * 0.32;
  nose.position.set(0, -0.003, 0.039);
  headGroup.add(nose);

  // Gentle smiling lips
  const lipsMat = new THREE.MeshStandardMaterial({ color: 0x8f3a4a, roughness: 0.45 });
  const lips = new THREE.Mesh(new THREE.TorusGeometry(0.0072, 0.0022, 6, 14, Math.PI), lipsMat);
  lips.rotation.z = Math.PI;
  lips.position.set(0, -0.014, 0.0365);
  headGroup.add(lips);

  // Lotus Eyes (sclera + dark iris + subtle eyebrow arches)
  const scleraMat = new THREE.MeshBasicMaterial({ color: 0xf9f3e6 });
  const irisMat = new THREE.MeshBasicMaterial({ color: 0x10131c });
  const browMat = new THREE.MeshBasicMaterial({ color: 0x0b0d14 });

  [-1, 1].forEach((side) => {
    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(side * 0.0135, 0.0045, 0.036);
    eyeGroup.rotation.y = side * 0.28;

    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.0048, 10, 10), scleraMat);
    sclera.scale.set(1.35, 0.72, 0.42);
    eyeGroup.add(sclera);

    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.0029, 10, 10), irisMat);
    iris.scale.set(1, 1, 0.5);
    iris.position.z = 0.0014;
    eyeGroup.add(iris);

    const brow = new THREE.Mesh(
      new THREE.TorusGeometry(0.007, 0.001, 6, 12, Math.PI * 0.78),
      browMat
    );
    brow.position.set(0, 0.0045, 0.001);
    brow.rotation.z = Math.PI * 0.11;
    eyeGroup.add(brow);

    headGroup.add(eyeGroup);
  });

  // Vaishnava Urdhva Pundra Tilak
  const tilakMat = new THREE.MeshBasicMaterial({ color: 0xfbf4dc });
  const tilakLeft = new THREE.Mesh(new THREE.BoxGeometry(0.002, 0.013, 0.002), tilakMat);
  tilakLeft.position.set(-0.0022, 0.016, 0.0372);
  const tilakRight = new THREE.Mesh(new THREE.BoxGeometry(0.002, 0.013, 0.002), tilakMat);
  tilakRight.position.set(0.0022, 0.016, 0.0372);
  const tilakTulsi = new THREE.Mesh(new THREE.SphereGeometry(0.0024, 8, 8), rubyMat);
  tilakTulsi.position.set(0, 0.009, 0.0378);
  headGroup.add(tilakLeft, tilakRight, tilakTulsi);

  // Curly Alaka hair locks framing forehead, temples, and back of head
  const curlGeo = new THREE.SphereGeometry(0.011, 10, 10);
  for (let c = 0; c < 14; c += 1) {
    const a = (c / 14) * Math.PI * 2;
    if (Math.cos(a) > 0.72) continue; // Keep forehead/face open
    const curl = new THREE.Mesh(curlGeo, hairMat);
    curl.position.set(Math.sin(a) * 0.036, 0.008 - Math.abs(Math.cos(a)) * 0.018, Math.cos(a) * 0.035);
    headGroup.add(curl);
  }
  const backHair = new THREE.Mesh(new THREE.SphereGeometry(0.038, 16, 14), hairMat);
  backHair.position.set(0, 0.006, -0.012);
  headGroup.add(backHair);

  // Makara Kundala (golden circular earrings)
  [-1, 1].forEach((side) => {
    const earring = new THREE.Mesh(new THREE.TorusGeometry(0.009, 0.0022, 8, 18), goldMat);
    earring.position.set(side * 0.037, -0.008, 0.004);
    earring.rotation.y = Math.PI / 2;
    headGroup.add(earring);
  });

  // Ornate Multi-tiered Jeweled Mukuta (Crown)
  const crownGroup = new THREE.Group();
  crownGroup.position.y = 0.028;
  headGroup.add(crownGroup);

  const crownProfile = [
    new THREE.Vector2(0.039, 0.0),
    new THREE.Vector2(0.041, 0.012),
    new THREE.Vector2(0.034, 0.024),
    new THREE.Vector2(0.036, 0.032),
    new THREE.Vector2(0.025, 0.048),
    new THREE.Vector2(0.014, 0.065),
    new THREE.Vector2(0.004, 0.082),
    new THREE.Vector2(0.0, 0.088),
  ];
  const mukuta = new THREE.Mesh(new THREE.LatheGeometry(crownProfile, 24), goldMat);
  mukuta.castShadow = true;
  crownGroup.add(mukuta);

  // Crown jewel headband studs
  for (let g = 0; g < 8; g += 1) {
    const ga = (g / 8) * Math.PI * 2;
    const gem = new THREE.Mesh(
      new THREE.SphereGeometry(0.0038, 8, 8),
      g % 2 === 0 ? rubyMat : emeraldMat
    );
    gem.position.set(Math.sin(ga) * 0.0405, 0.011, Math.cos(ga) * 0.0405);
    crownGroup.add(gem);
  }

  // Graceful Mor Pankh (Peacock Feather) curving from the Mukuta
  const featherGroup = new THREE.Group();
  featherGroup.position.set(0.014, 0.072, 0.004);
  featherGroup.rotation.z = -0.36;
  featherGroup.rotation.x = -0.14;
  crownGroup.add(featherGroup);

  const quillCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.006, 0.032, -0.003),
    new THREE.Vector3(0.014, 0.065, -0.005),
  ]);
  const quill = new THREE.Mesh(new THREE.TubeGeometry(quillCurve, 12, 0.0016, 6, false), goldMat);
  featherGroup.add(quill);

  const plumeOuter = new THREE.Mesh(
    new THREE.CircleGeometry(0.026, 22),
    new THREE.MeshStandardMaterial({
      color: 0x0f916e,
      emissive: 0x052e23,
      roughness: 0.35,
      metalness: 0.32,
      side: THREE.DoubleSide,
    })
  );
  plumeOuter.scale.set(0.76, 1.25, 1);
  plumeOuter.position.set(0.014, 0.066, -0.005);
  featherGroup.add(plumeOuter);

  const plumeMid = new THREE.Mesh(
    new THREE.CircleGeometry(0.0145, 18),
    new THREE.MeshStandardMaterial({
      color: 0x185ec2,
      emissive: 0x061b47,
      roughness: 0.25,
      metalness: 0.45,
      side: THREE.DoubleSide,
    })
  );
  plumeMid.scale.set(0.8, 1.15, 1);
  plumeMid.position.set(0.014, 0.067, -0.003);
  featherGroup.add(plumeMid);

  const plumeEye = new THREE.Mesh(
    new THREE.CircleGeometry(0.0062, 14),
    new THREE.MeshBasicMaterial({ color: 0xf8cc48, side: THREE.DoubleSide })
  );
  plumeEye.position.set(0.014, 0.068, -0.002);
  featherGroup.add(plumeEye);

  // 7. Articulated Arms, Hands & Golden Transverse Flute (Venu)
  // Left arm: shoulder -> relaxed elbow -> forearm sweeping smoothly up & across to hold flute
  const leftHandPos = new THREE.Vector3(0.024, 0.439, 0.059);
  const leftArmGeo = createTaperedLimbGeometry(
    [
      new THREE.Vector3(-0.052, 0.396, 0.002),
      new THREE.Vector3(-0.076, 0.335, 0.025),
      new THREE.Vector3(-0.036, 0.382, 0.054),
      leftHandPos,
    ],
    (t) => THREE.MathUtils.lerp(0.0155, 0.0098, t)
  );
  const leftArm = new THREE.Mesh(leftArmGeo, skinMat);
  leftArm.castShadow = true;
  murti.add(leftArm);

  const leftHand = createSculptedHand(skinMat, goldMat, -1);
  leftHand.position.copy(leftHandPos);
  leftHand.rotation.set(0.4, 0.15, -0.35);
  murti.add(leftHand);

  // Right arm: shoulder -> bent elbow -> forearm rising neatly to the outer flute
  const rightHandPos = new THREE.Vector3(0.073, 0.428, 0.066);
  const rightArmGeo = createTaperedLimbGeometry(
    [
      new THREE.Vector3(0.042, 0.402, 0.002),
      new THREE.Vector3(0.084, 0.342, 0.024),
      new THREE.Vector3(0.088, 0.385, 0.054),
      rightHandPos,
    ],
    (t) => THREE.MathUtils.lerp(0.0155, 0.0098, t)
  );
  const rightArm = new THREE.Mesh(rightArmGeo, skinMat);
  rightArm.castShadow = true;
  murti.add(rightArm);

  const rightHand = createSculptedHand(skinMat, goldMat, 1);
  rightHand.position.copy(rightHandPos);
  rightHand.rotation.set(0.45, -0.2, 0.32);
  murti.add(rightHand);

  // Golden Transverse Flute (Venu) touching gently at lips (x=-0.01, y=0.452, z=0.058)
  const fluteGroup = new THREE.Group();
  fluteGroup.position.set(0.044, 0.436, 0.062);
  fluteGroup.rotation.z = Math.PI / 2 - 0.22;
  fluteGroup.rotation.y = -0.18;
  murti.add(fluteGroup);

  const fluteBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0042, 0.0048, 0.225, 16),
    goldMat
  );
  fluteBody.castShadow = true;
  fluteGroup.add(fluteBody);

  // Decorative flute gold bands & tip finial
  [-0.105, -0.04, 0.05, 0.105].forEach((fy) => {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.0052, 0.0012, 6, 14), goldMat);
    band.rotation.x = Math.PI / 2;
    band.position.y = fy;
    fluteGroup.add(band);
  });

  // Pearl & ruby hanging flute end ornament
  const fluteDrop = new THREE.Mesh(new THREE.SphereGeometry(0.0045, 8, 8), rubyMat);
  fluteDrop.position.set(0.006, -0.118, 0);
  fluteGroup.add(fluteDrop);

  return murti;
}

/**
 * Builds the three-tiered marble pedestal, golden Prabhavali archway with Tejas halo,
 * dynamic lighting rig, ground shadow catcher, and dual-mode Murti.
 */
export function createConsecratedAltar() {
  const root = new THREE.Group();
  root.visible = false;

  const marbleTexture = createMarbleTexture();
  const marbleMat = new THREE.MeshStandardMaterial({
    color: 0xf7f2ea,
    map: marbleTexture,
    roughness: 0.32,
    metalness: 0.05,
  });

  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xe2af42,
    roughness: 0.25,
    metalness: 0.85,
  });

  // 1. Contact-hardening floor shadow catcher
  const shadowGeo = new THREE.CircleGeometry(0.72, 48);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.ShadowMaterial({ opacity: 0.36 });
  const shadowCatcher = new THREE.Mesh(shadowGeo, shadowMat);
  shadowCatcher.position.y = 0.001;
  shadowCatcher.receiveShadow = true;
  root.add(shadowCatcher);

  // 2. Three-tiered marble pedestal with golden architectural mouldings
  const tier1 = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.39, 0.06, 36), marbleMat);
  tier1.position.y = 0.03;
  tier1.castShadow = true;
  tier1.receiveShadow = true;
  root.add(tier1);

  const tier1Trim = new THREE.Mesh(new THREE.TorusGeometry(0.365, 0.008, 10, 48), goldMat);
  tier1Trim.rotation.x = Math.PI / 2;
  tier1Trim.position.y = 0.06;
  root.add(tier1Trim);

  const tier2 = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.31, 0.075, 36), marbleMat);
  tier2.position.y = 0.0975;
  tier2.castShadow = true;
  tier2.receiveShadow = true;
  root.add(tier2);

  const tier2Trim = new THREE.Mesh(new THREE.TorusGeometry(0.282, 0.007, 10, 44), goldMat);
  tier2Trim.rotation.x = Math.PI / 2;
  tier2Trim.position.y = 0.135;
  root.add(tier2Trim);

  // Tier 3: Central Simhasana platform
  const tier3 = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.21, 0.095, 32), marbleMat);
  tier3.position.y = 0.1825;
  tier3.castShadow = true;
  tier3.receiveShadow = true;
  root.add(tier3);

  const tier3TopRim = new THREE.Mesh(new THREE.TorusGeometry(0.192, 0.007, 10, 40), goldMat);
  tier3TopRim.rotation.x = Math.PI / 2;
  tier3TopRim.position.y = 0.23;
  root.add(tier3TopRim);

  // Four corner miniature brass temple finials on Tier 2
  for (let i = 0; i < 4; i += 1) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.015, 0.055, 12), goldMat);
    post.position.set(Math.cos(a) * 0.245, 0.16, Math.sin(a) * 0.245);
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.015, 12, 10), goldMat);
    finial.position.set(Math.cos(a) * 0.245, 0.192, Math.sin(a) * 0.245);
    root.add(post, finial);
  }

  // 3. Ornate Golden Prabhavali Archway & Glowing Sunburst Halo (Tejas)
  const prabhavali = new THREE.Group();
  prabhavali.position.set(0, 0.23, -0.105);
  root.add(prabhavali);

  [-0.21, 0.21].forEach((px) => {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.44, 16), goldMat);
    pillar.position.set(px, 0.22, 0);
    pillar.castShadow = true;
    prabhavali.add(pillar);

    const capital = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 10), goldMat);
    capital.position.set(px, 0.44, 0);
    prabhavali.add(capital);
  });

  const archOuter = new THREE.Mesh(
    new THREE.TorusGeometry(0.21, 0.016, 14, 48, Math.PI),
    goldMat
  );
  archOuter.position.y = 0.44;
  archOuter.castShadow = true;
  prabhavali.add(archOuter);

  const archInner = new THREE.Mesh(
    new THREE.TorusGeometry(0.18, 0.007, 10, 44, Math.PI),
    goldMat
  );
  archInner.position.y = 0.44;
  prabhavali.add(archInner);

  for (let i = 0; i <= 12; i += 1) {
    const theta = (i / 12) * Math.PI;
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 10), goldMat);
    orb.position.set(Math.cos(theta) * 0.232, 0.44 + Math.sin(theta) * 0.232, 0);
    prabhavali.add(orb);
  }

  const crest = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.075, 16), goldMat);
  crest.position.set(0, 0.695, 0);
  prabhavali.add(crest);

  const tejasGroup = new THREE.Group();
  tejasGroup.position.set(0, 0.47, 0.012);
  prabhavali.add(tejasGroup);

  const tejasMat = new THREE.MeshBasicMaterial({
    color: 0xffd269,
    transparent: true,
    opacity: 0.4,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const tejasDisc = new THREE.Mesh(new THREE.CircleGeometry(0.115, 32), tejasMat);
  tejasGroup.add(tejasDisc);

  const rayGeo = new THREE.ConeGeometry(0.008, 0.06, 6);
  for (let r = 0; r < 16; r += 1) {
    const angle = (r / 16) * Math.PI * 2;
    const ray = new THREE.Mesh(rayGeo, tejasMat);
    ray.position.set(Math.cos(angle) * 0.125, Math.sin(angle) * 0.125, 0);
    ray.rotation.z = angle - Math.PI / 2;
    tejasGroup.add(ray);
  }

  // 4. Murti Container + Dual-Mode Asset Pipeline (./models/krishna.glb or sculpted Murti)
  const murtiSlot = new THREE.Group();
  murtiSlot.position.y = 0.23;
  root.add(murtiSlot);

  const proceduralMurti = createProceduralKrishnaMurti(goldMat);
  murtiSlot.add(proceduralMurti);

  // Divine Aura PointLight radiating softly from the altar
  const auraLight = new THREE.PointLight(0xffcf70, 1.15, 2.2, 1.6);
  auraLight.position.set(0, 0.64, 0.22);
  root.add(auraLight);

  let activeAssetMode = 'procedural';
  let currentMurtiObject = proceduralMurti;

  function applyLoadedModel(model) {
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const targetHeight = 0.56;
    const maxFootprint = 0.36; // Fits cleanly on Simhasana (0.38m) & inside Prabhavali (0.42m)
    const scale = Math.min(
      targetHeight / Math.max(size.y, 0.001),
      maxFootprint / Math.max(size.x, size.z, 0.001)
    );

    const wrapper = new THREE.Group();
    model.scale.setScalar(scale);
    model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
    model.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
    wrapper.add(model);

    if (currentMurtiObject) {
      murtiSlot.remove(currentMurtiObject);
    }
    murtiSlot.add(wrapper);
    currentMurtiObject = wrapper;
    activeAssetMode = 'glb';
  }

  function createConfiguredLoader() {
    const loader = new GLTFLoader();
    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath('./draco/');
    loader.setDRACOLoader(dracoLoader);
    return { loader, dracoLoader };
  }

  function openModelDB() {
    if (typeof indexedDB === 'undefined') return Promise.resolve(null);
    return new Promise((resolve) => {
      try {
        const req = indexedDB.open('sacredspace_models_v1', 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('models')) {
            db.createObjectStore('models');
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  async function saveGlbToDB(buffer) {
    const db = await openModelDB();
    if (!db) return;
    return new Promise((resolve) => {
      const tx = db.transaction('models', 'readwrite');
      tx.objectStore('models').put(buffer, 'krishna_custom_glb');
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  }

  async function loadGlbFromDB() {
    const db = await openModelDB();
    if (!db) return null;
    return new Promise((resolve) => {
      const tx = db.transaction('models', 'readonly');
      const req = tx.objectStore('models').get('krishna_custom_glb');
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  }

  async function loadCustomGlbFromBuffer(arrayBuffer, { persist = true } = {}) {
    const { loader, dracoLoader } = createConfiguredLoader();
    try {
      const gltf = await new Promise((resolve, reject) => {
        loader.parse(arrayBuffer, '', resolve, reject);
      });
      applyLoadedModel(gltf.scene);
      if (persist) {
        await saveGlbToDB(arrayBuffer);
      }
      return true;
    } finally {
      dracoLoader.dispose();
    }
  }

  async function tryLoadCustomDracoModel() {
    // 1. Prefer user-saved local .glb from IndexedDB if present
    try {
      const savedBuffer = await loadGlbFromDB();
      if (savedBuffer && savedBuffer.byteLength > 0) {
        await loadCustomGlbFromBuffer(savedBuffer, { persist: false });
        return;
      }
    } catch {
      // Fall through to repo model check
    }

    // 2. Otherwise check ./models/krishna.glb in the project repository
    if (typeof fetch === 'undefined') return;
    try {
      const head = await fetch('./models/krishna.glb', { method: 'HEAD' });
      const contentType = head.headers.get('content-type') || '';
      if (!head.ok || contentType.includes('text/html')) return;

      const { loader, dracoLoader } = createConfiguredLoader();
      try {
        const gltf = await loader.loadAsync('./models/krishna.glb');
        applyLoadedModel(gltf.scene);
      } finally {
        dracoLoader.dispose();
      }
    } catch {
      // Gracefully stay on sculpted procedural Murti when krishna.glb is absent
    }
  }

  tryLoadCustomDracoModel();

  return {
    object: root,
    getAssetMode() {
      return activeAssetMode;
    },
    loadCustomGlbFromBuffer,
    update(elapsed) {
      if (!root.visible) return;
      tejasGroup.rotation.z = elapsed * 0.12;
      const pulse = 1 + Math.sin(elapsed * 2.1) * 0.04;
      tejasGroup.scale.setScalar(pulse);
      auraLight.intensity = 1.1 + Math.sin(elapsed * 2.5) * 0.14;
    },
    dispose() {
      if (marbleTexture) marbleTexture.dispose();
      marbleMat.dispose();
      goldMat.dispose();
      shadowGeo.dispose();
      shadowMat.dispose();
      tejasMat.dispose();
    },
  };
}
