import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

/**
 * Checks whether WebXR immersive-ar is supported on the current browser/device.
 */
export async function checkWebXRSupport() {
  if (typeof navigator === 'undefined' || !navigator.xr) {
    return false;
  }
  try {
    return await navigator.xr.isSessionSupported('immersive-ar');
  } catch {
    return false;
  }
}

/**
 * Creates the Fallback 3D Sanctuary floor & sky backdrop used when WebXR is unavailable
 * (desktop browsers or devices without ARCore).
 */
export function createFallbackEnvironment() {
  const group = new THREE.Group();

  // Polished dark-ivory digital marble temple floor
  const floorGeo = new THREE.CircleGeometry(4.5, 64);
  floorGeo.rotateX(-Math.PI / 2);
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0x1a1e2e,
    roughness: 0.24,
    metalness: 0.18,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.receiveShadow = true;
  floor.name = 'FallbackFloor';
  group.add(floor);

  // Subtle inlaid golden mandala rings on the floor
  const ringRadii = [0.46, 0.72, 1.35];
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xd4a243,
    transparent: true,
    opacity: 0.28,
    side: THREE.DoubleSide,
  });
  ringRadii.forEach((r) => {
    const rGeo = new THREE.RingGeometry(r - 0.004, r + 0.004, 64);
    rGeo.rotateX(-Math.PI / 2);
    const ring = new THREE.Mesh(rGeo, ringMat);
    ring.position.y = 0.002;
    group.add(ring);
  });

  // Meditative twilight dome
  const skyGeo = new THREE.SphereGeometry(18, 32, 24);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTop: { value: new THREE.Color(0x070a14) },
      uHorizon: { value: new THREE.Color(0x161d33) },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uTop;
      uniform vec3 uHorizon;
      varying vec3 vWorldPos;
      void main() {
        float h = normalize(vWorldPos).y;
        float t = clamp(h * 1.4, 0.0, 1.0);
        gl_FragColor = vec4(mix(uHorizon, uTop, t), 1.0);
      }
    `,
  });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  group.add(sky);

  return {
    object: group,
    floorMesh: floor,
    dispose() {
      floorGeo.dispose();
      floorMat.dispose();
      ringMat.dispose();
      skyGeo.dispose();
      skyMat.dispose();
    },
  };
}

/**
 * Manages either an active WebXR immersive-ar session (with hit-test & dom-overlay)
 * or a smooth OrbitControls 3D Sanctuary fallback.
 */
export class SpatialRuntime {
  constructor(renderer, camera, overlayElement) {
    this.renderer = renderer;
    this.camera = camera;
    this.overlayElement = overlayElement;

    this.xrSession = null;
    this.hitTestSource = null;
    this.refSpace = null;
    this.viewerSpace = null;
    this.isAR = false;

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.minDistance = 0.45;
    this.controls.maxDistance = 3.6;
    this.controls.target.set(0, 0.42, 0);
    this.camera.position.set(0, 0.72, 1.38);
    this.controls.update();

    this.latestHitMatrix = new THREE.Matrix4();
    this.hasHit = false;
  }

  async startARSession({ onSelect, onEnd }) {
    if (!navigator.xr) {
      throw new Error('WebXR unavailable');
    }

    const sessionInit = {
      requiredFeatures: ['local-floor'],
      optionalFeatures: ['hit-test', 'dom-overlay', 'anchors'],
    };

    if (this.overlayElement) {
      sessionInit.domOverlay = { root: this.overlayElement };
    }

    const session = await navigator.xr.requestSession('immersive-ar', sessionInit);
    this.xrSession = session;
    this.isAR = true;
    this.controls.enabled = false;

    this.renderer.xr.enabled = true;
    this.renderer.xr.setReferenceSpaceType('local-floor');
    await this.renderer.xr.setSession(session);

    this.refSpace = await session.requestReferenceSpace('local-floor');
    this.viewerSpace = await session.requestReferenceSpace('viewer');

    if (typeof session.requestHitTestSource === 'function') {
      try {
        this.hitTestSource = await session.requestHitTestSource({ space: this.viewerSpace });
      } catch {
        this.hitTestSource = null;
      }
    }

    if (onSelect) {
      session.addEventListener('select', onSelect);
    }

    session.addEventListener('end', () => {
      this.cleanupAR();
      if (onEnd) onEnd();
    });

    return session;
  }

  cleanupAR() {
    if (this.hitTestSource) {
      try {
        this.hitTestSource.cancel();
      } catch {
        // Ignore
      }
    }
    this.hitTestSource = null;
    this.xrSession = null;
    this.refSpace = null;
    this.viewerSpace = null;
    this.isAR = false;
    this.hasHit = false;
    this.renderer.xr.enabled = false;
    this.controls.enabled = true;
  }

  async endARSession() {
    if (this.xrSession) {
      await this.xrSession.end();
    }
  }

  /**
   * Updates hit-test pose during WebXR frames. Returns true if a valid surface hit was detected.
   */
  updateHitTest(frame) {
    this.hasHit = false;
    if (!frame || !this.hitTestSource || !this.refSpace) return false;

    const results = frame.getHitTestResults(this.hitTestSource);
    if (results.length > 0) {
      const pose = results[0].getPose(this.refSpace);
      if (pose) {
        this.latestHitMatrix.fromArray(pose.transform.matrix);
        this.hasHit = true;
        return true;
      }
    }
    return false;
  }

  /**
   * Configures OrbitControls framing smoothly when switching between Darshan & Japa in fallback mode.
   */
  frameFallbackMode(mode) {
    if (this.isAR) return;
    if (mode === 'japa') {
      this.controls.maxPolarAngle = Math.PI * 0.78;
      this.controls.minDistance = 0.35;
      this.controls.maxDistance = 1.4;
      this.camera.position.set(0, 0.04, 0.58);
      this.controls.target.set(0, -0.02, 0);
    } else {
      this.controls.maxPolarAngle = Math.PI * 0.49;
      this.controls.minDistance = 0.55;
      this.controls.maxDistance = 3.6;
      this.camera.position.set(0, 0.72, 1.38);
      this.controls.target.set(0, 0.42, 0);
    }
    this.controls.update();
  }

  updateControls() {
    if (!this.isAR && this.controls.enabled) {
      this.controls.update();
    }
  }
}
