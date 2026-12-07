import * as THREE from 'three';

/**
 * Animated Lotus Reticle for WebXR Hit-Test and surface placement.
 * Transitions between subtle white outline (searching) and warm glowing gold (locked surface).
 */
export function createLotusReticle() {
  const group = new THREE.Group();
  group.matrixAutoUpdate = false;
  group.visible = false;

  const innerGroup = new THREE.Group();
  group.add(innerGroup);

  const ringGeo = new THREE.RingGeometry(0.085, 0.105, 48);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const outerRing = new THREE.Mesh(ringGeo, ringMat);
  innerGroup.add(outerRing);

  const innerRingGeo = new THREE.RingGeometry(0.032, 0.042, 32);
  innerRingGeo.rotateX(-Math.PI / 2);
  const innerRingMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const innerRing = new THREE.Mesh(innerRingGeo, innerRingMat);
  innerGroup.add(innerRing);

  // 8 stylized lotus petals radiating around the reticle
  const petalShape = new THREE.Shape();
  petalShape.moveTo(0, 0);
  petalShape.quadraticCurveTo(0.022, 0.032, 0, 0.072);
  petalShape.quadraticCurveTo(-0.022, 0.032, 0, 0);
  const petalGeo = new THREE.ShapeGeometry(petalShape, 8);
  petalGeo.rotateX(-Math.PI / 2);

  const petalMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.5,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const petals = [];
  const PETAL_COUNT = 8;
  for (let i = 0; i < PETAL_COUNT; i += 1) {
    const petal = new THREE.Mesh(petalGeo, petalMat);
    const angle = (i / PETAL_COUNT) * Math.PI * 2;
    petal.rotation.y = angle;
    petal.position.set(Math.sin(angle) * 0.042, 0.002, Math.cos(angle) * 0.042);
    innerGroup.add(petal);
    petals.push(petal);
  }

  const whiteColor = new THREE.Color(0xf4f4f8);
  const goldColor = new THREE.Color(0xffc845);
  const currentColor = new THREE.Color(0xf4f4f8);
  let confidence = 0;

  return {
    object: group,
    setPoseFromMatrix(matrix) {
      group.matrix.fromArray(matrix);
    },
    setTrackingState({ visible, locked }) {
      group.visible = visible;
      group.userData.locked = Boolean(locked);
    },
    update(elapsed, dt) {
      if (!group.visible) return;
      const targetConf = group.userData.locked ? 1 : 0;
      confidence += (targetConf - confidence) * Math.min(1, dt * 8);

      currentColor.copy(whiteColor).lerp(goldColor, confidence);
      ringMat.color.copy(currentColor);
      innerRingMat.color.copy(currentColor);
      petalMat.color.copy(currentColor);

      const pulse = 1 + Math.sin(elapsed * 3.4) * (0.04 + 0.04 * confidence);
      innerGroup.scale.setScalar(pulse);
      innerGroup.rotation.y = elapsed * (0.25 + confidence * 0.35);

      ringMat.opacity = 0.55 + confidence * 0.4;
      innerRingMat.opacity = 0.4 + confidence * 0.45;
      petalMat.opacity = 0.35 + confidence * 0.5;
    },
    dispose() {
      ringGeo.dispose();
      ringMat.dispose();
      innerRingGeo.dispose();
      innerRingMat.dispose();
      petalGeo.dispose();
      petalMat.dispose();
    },
  };
}
