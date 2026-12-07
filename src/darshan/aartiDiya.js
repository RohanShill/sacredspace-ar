import * as THREE from 'three';

/**
 * Hand-crafted brass Aarti Diya (oil lamp) with glowing flame & flickering PointLight
 * tracing a reverent clockwise Pradaksina orbital path in front of the altar.
 */
export function createAartiDiya() {
  const group = new THREE.Group();
  group.visible = false;

  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd9a13b,
    roughness: 0.26,
    metalness: 0.88,
  });

  // Pedestal foot
  const footGeo = new THREE.CylinderGeometry(0.018, 0.028, 0.022, 20);
  const foot = new THREE.Mesh(footGeo, brassMat);
  foot.position.y = 0.011;
  group.add(foot);

  // Flared brass diya bowl
  const bowlPoints = [
    new THREE.Vector2(0.008, 0.022),
    new THREE.Vector2(0.032, 0.032),
    new THREE.Vector2(0.044, 0.052),
    new THREE.Vector2(0.04, 0.055),
    new THREE.Vector2(0.024, 0.036),
    new THREE.Vector2(0.0, 0.032),
  ];
  const bowlGeo = new THREE.LatheGeometry(bowlPoints, 24);
  const bowl = new THREE.Mesh(bowlGeo, brassMat);
  group.add(bowl);

  // Handle ring on side
  const handleGeo = new THREE.TorusGeometry(0.016, 0.0035, 10, 20);
  const handle = new THREE.Mesh(handleGeo, brassMat);
  handle.position.set(0.048, 0.044, 0);
  group.add(handle);

  // Clarified butter (ghee) pool
  const oilGeo = new THREE.CircleGeometry(0.033, 20);
  oilGeo.rotateX(-Math.PI / 2);
  const oilMat = new THREE.MeshStandardMaterial({
    color: 0xf4b942,
    roughness: 0.15,
    metalness: 0.1,
    emissive: 0x3b1e00,
  });
  const oilPool = new THREE.Mesh(oilGeo, oilMat);
  oilPool.position.y = 0.044;
  group.add(oilPool);

  // Cotton wick + glowing flame (outer amber + inner bright core)
  const wickGeo = new THREE.CylinderGeometry(0.0025, 0.0035, 0.014, 8);
  const wickMat = new THREE.MeshStandardMaterial({ color: 0x2b1d12, roughness: 0.9 });
  const wick = new THREE.Mesh(wickGeo, wickMat);
  wick.position.set(-0.022, 0.05, 0);
  wick.rotation.z = 0.22;
  group.add(wick);

  const flameOuterGeo = new THREE.ConeGeometry(0.012, 0.042, 16);
  const flameOuterMat = new THREE.MeshBasicMaterial({
    color: 0xff8a1d,
    transparent: true,
    opacity: 0.85,
  });
  const flameOuter = new THREE.Mesh(flameOuterGeo, flameOuterMat);
  flameOuter.position.set(-0.025, 0.072, 0);
  group.add(flameOuter);

  const flameCoreGeo = new THREE.ConeGeometry(0.006, 0.024, 12);
  const flameCoreMat = new THREE.MeshBasicMaterial({
    color: 0xfff5c0,
  });
  const flameCore = new THREE.Mesh(flameCoreGeo, flameCoreMat);
  flameCore.position.set(-0.025, 0.066, 0);
  group.add(flameCore);

  // Dynamic flickering PointLight (1800K - 2200K warm candle spectrum)
  const flameLight = new THREE.PointLight(0xff9d3b, 0, 2.4, 1.8);
  flameLight.position.set(-0.025, 0.088, 0);
  group.add(flameLight);

  const coolFlameColor = new THREE.Color(0xffb554); // ~2200K
  const hotFlameColor = new THREE.Color(0xff7d1a);  // ~1800K

  let active = false;
  let orbitAngle = 0;
  let fade = 0;

  return {
    object: group,
    isActive() {
      return active;
    },
    setActive(next) {
      active = Boolean(next);
      if (active) {
        group.visible = true;
      }
    },
    toggle() {
      this.setActive(!active);
      return active;
    },
    update(elapsed, dt) {
      const targetFade = active ? 1 : 0;
      fade += (targetFade - fade) * Math.min(1, dt * 4.5);

      if (!active && fade < 0.01) {
        group.visible = false;
        flameLight.intensity = 0;
        return;
      }

      // Clockwise Pradaksina orbital motion in front of the deity
      orbitAngle -= dt * 1.15;
      const radiusX = 0.24;
      const radiusY = 0.16;
      const centerY = 0.56;
      const zArc = 0.34 + Math.cos(orbitAngle) * 0.07;

      group.position.set(
        Math.sin(orbitAngle) * radiusX,
        centerY + Math.cos(orbitAngle) * radiusY,
        zArc
      );
      group.rotation.y = -Math.sin(orbitAngle) * 0.25;
      group.scale.setScalar(0.85 + 0.15 * fade);

      // Flame flicker & 1800K-2200K micro-fluctuations
      const flicker =
        Math.sin(elapsed * 21.3) * 0.12 +
        Math.sin(elapsed * 37.7) * 0.08 +
        (Math.random() - 0.5) * 0.14;

      const flameScaleY = 1 + flicker * 0.35;
      const flameScaleXZ = 1 - flicker * 0.12;
      flameOuter.scale.set(flameScaleXZ, flameScaleY, flameScaleXZ);
      flameCore.scale.set(flameScaleXZ, 0.95 + flicker * 0.25, flameScaleXZ);
      flameOuter.rotation.z = Math.sin(elapsed * 14) * 0.07;

      const tempMix = THREE.MathUtils.clamp(0.5 + flicker * 1.8, 0, 1);
      flameLight.color.copy(hotFlameColor).lerp(coolFlameColor, tempMix);
      flameLight.intensity = (1.85 + flicker * 0.95) * fade;
    },
    dispose() {
      footGeo.dispose();
      bowlGeo.dispose();
      handleGeo.dispose();
      oilGeo.dispose();
      wickGeo.dispose();
      flameOuterGeo.dispose();
      flameCoreGeo.dispose();
      brassMat.dispose();
      oilMat.dispose();
      wickMat.dispose();
      flameOuterMat.dispose();
      flameCoreMat.dispose();
    },
  };
}
