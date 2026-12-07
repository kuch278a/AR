import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { SceneAsset } from '../assets/assetAdapter';

export interface ArSceneCallbacks {
  onXrStateChange?: (isActive: boolean) => void;
  onAssetPlacedInXr?: () => void;
  onError?: (message: string) => void;
}

export class ArSceneManager {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly groundPlane: THREE.Mesh;
  private readonly gridHelper: THREE.GridHelper;
  private readonly reticle: THREE.Mesh;
  private readonly assetContainer: THREE.Group;
  private readonly assetTransformGroup: THREE.Group;
  private readonly callbacks: ArSceneCallbacks;

  private activeAsset: SceneAsset | null = null;
  private videoTexture: THREE.VideoTexture | null = null;
  private hitTestSource: XRHitTestSource | null = null;
  private hitTestRequested = false;
  private xrSession: XRSession | null = null;
  private userScale = 1.0;
  private userYawRad = 0;
  private disposed = false;

  constructor(canvas: HTMLCanvasElement, callbacks: ArSceneCallbacks = {}) {
    this.callbacks = callbacks;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.xr.enabled = true;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0f172a);

    this.camera = new THREE.PerspectiveCamera(
      55,
      Math.max(1, window.innerWidth) / Math.max(1, window.innerHeight),
      0.02,
      40
    );
    this.camera.position.set(0, 0.45, 0.95);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.target.set(0, 0.16, 0);
    this.controls.minDistance = 0.25;
    this.controls.maxDistance = 4.0;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.update();

    // Lighting
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x334155, 1.2);
    this.scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.45);
    keyLight.position.set(1.2, 2.2, 1.6);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.2;
    keyLight.shadow.camera.far = 8;
    const d = 1.2;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    this.scene.add(keyLight);

    // Shadow-receiving floor plane
    this.groundPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(6, 6),
      new THREE.ShadowMaterial({ opacity: 0.35 })
    );
    this.groundPlane.rotation.x = -Math.PI / 2;
    this.groundPlane.receiveShadow = true;
    this.scene.add(this.groundPlane);

    // Virtual tabletop grid for desktop/fallback mode
    this.gridHelper = new THREE.GridHelper(2.0, 16, 0x38bdf8, 0x334155);
    this.gridHelper.position.y = 0.001;
    this.scene.add(this.gridHelper);

    // WebXR surface reticle
    const reticleGeo = new THREE.RingGeometry(0.06, 0.085, 32).rotateX(-Math.PI / 2);
    const reticleMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
    });
    this.reticle = new THREE.Mesh(reticleGeo, reticleMat);
    this.reticle.matrixAutoUpdate = false;
    this.reticle.visible = false;
    this.scene.add(this.reticle);

    // Container holding the WebXR surface pose and a child group for user scale/yaw
    this.assetContainer = new THREE.Group();
    this.assetContainer.name = 'ActiveAssetAnchor';
    this.assetTransformGroup = new THREE.Group();
    this.assetTransformGroup.name = 'ActiveAssetUserTransform';
    this.assetContainer.add(this.assetTransformGroup);
    this.scene.add(this.assetContainer);

    window.addEventListener('resize', this.handleResize);
    this.renderer.setAnimationLoop(this.renderLoop);
  }

  setVideoBackdrop(video: HTMLVideoElement | null): void {
    if (this.videoTexture) {
      this.videoTexture.dispose();
      this.videoTexture = null;
    }

    if (video) {
      const texture = new THREE.VideoTexture(video);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.minFilter = THREE.LinearFilter;
      texture.magFilter = THREE.LinearFilter;
      this.videoTexture = texture;
      if (!this.renderer.xr.isPresenting) {
        this.scene.background = texture;
      }
    } else if (!this.renderer.xr.isPresenting) {
      this.scene.background = new THREE.Color(0x0f172a);
    }
  }

  setAsset(asset: SceneAsset | null): void {
    if (this.activeAsset) {
      this.assetTransformGroup.remove(this.activeAsset.root);
      this.activeAsset.dispose();
      this.activeAsset = null;
    }
    this.activeAsset = asset;
    if (asset) {
      this.assetTransformGroup.add(asset.root);
      this.applyUserTransform();
    }
  }

  getAsset(): SceneAsset | null {
    return this.activeAsset;
  }

  setTransform(scale: number, yawDeg: number): void {
    this.userScale = Math.max(0.2, Math.min(3.0, scale));
    this.userYawRad = THREE.MathUtils.degToRad(yawDeg);
    this.applyUserTransform();
  }

  resetPlacement(): void {
    this.userScale = 1.0;
    this.userYawRad = 0;
    this.assetContainer.position.set(0, 0, 0);
    this.assetContainer.quaternion.identity();
    this.applyUserTransform();
    if (!this.renderer.xr.isPresenting) {
      this.camera.position.set(0, 0.45, 0.95);
      this.controls.target.set(0, 0.16, 0);
      this.controls.update();
    }
  }

  async enterWebXr(overlayElement: HTMLElement): Promise<void> {
    const xr = (navigator as Navigator & { xr?: XRSystem }).xr;
    if (!xr) {
      throw new Error('WebXR is not available in this browser.');
    }
    if (this.xrSession) return;

    try {
      const session = await xr.requestSession('immersive-ar', {
        requiredFeatures: ['hit-test'],
        optionalFeatures: ['dom-overlay', 'anchors'],
        domOverlay: { root: overlayElement },
      });

      this.xrSession = session;
      this.hitTestRequested = false;
      this.hitTestSource = null;

      this.scene.background = null;
      this.gridHelper.visible = false;
      this.assetContainer.visible = false;

      session.addEventListener('select', this.handleXrSelect);
      session.addEventListener('end', this.handleXrSessionEnd);

      await this.renderer.xr.setSession(session);
      this.callbacks.onXrStateChange?.(true);
    } catch (error) {
      this.restoreNonXrBackdrop();
      const message =
        error instanceof Error ? error.message : 'Unable to start WebXR AR session.';
      this.callbacks.onError?.(message);
      throw error;
    }
  }

  async exitWebXr(): Promise<void> {
    if (this.xrSession) {
      await this.xrSession.end();
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener('resize', this.handleResize);
    this.renderer.setAnimationLoop(null);

    if (this.xrSession) {
      void this.xrSession.end().catch(() => {});
    }

    this.setAsset(null);
    this.setVideoBackdrop(null);
    this.controls.dispose();
    this.groundPlane.geometry.dispose();
    (this.groundPlane.material as THREE.Material).dispose();
    this.reticle.geometry.dispose();
    (this.reticle.material as THREE.Material).dispose();
    this.gridHelper.dispose();
    this.renderer.dispose();
  }

  private applyUserTransform(): void {
    this.assetTransformGroup.scale.setScalar(this.userScale);
    this.assetTransformGroup.rotation.set(0, this.userYawRad, 0);
  }

  private restoreNonXrBackdrop(): void {
    this.gridHelper.visible = true;
    this.reticle.visible = false;
    this.assetContainer.visible = true;
    this.assetContainer.position.set(0, 0, 0);
    this.assetContainer.quaternion.identity();
    this.scene.background = this.videoTexture ?? new THREE.Color(0x0f172a);
  }

  private readonly handleResize = (): void => {
    if (this.disposed || this.renderer.xr.isPresenting) return;
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  };

  private readonly handleXrSelect = (): void => {
    if (!this.reticle.visible || !this.xrSession) return;

    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    this.reticle.matrix.decompose(position, quaternion, scale);

    this.assetContainer.position.copy(position);
    this.assetContainer.quaternion.copy(quaternion);
    this.assetContainer.visible = true;
    this.callbacks.onAssetPlacedInXr?.();
  };

  private readonly handleXrSessionEnd = (): void => {
    if (this.hitTestSource) {
      this.hitTestSource.cancel();
      this.hitTestSource = null;
    }
    this.hitTestRequested = false;
    if (this.xrSession) {
      this.xrSession.removeEventListener('select', this.handleXrSelect);
      this.xrSession.removeEventListener('end', this.handleXrSessionEnd);
      this.xrSession = null;
    }
    this.restoreNonXrBackdrop();
    this.handleResize();
    this.callbacks.onXrStateChange?.(false);
  };

  private readonly renderLoop = (_timestamp: number, frame?: XRFrame): void => {
    if (this.disposed) return;

    if (frame && this.renderer.xr.isPresenting) {
      const referenceSpace = this.renderer.xr.getReferenceSpace();
      const session = this.renderer.xr.getSession();

      if (session && !this.hitTestRequested) {
        this.hitTestRequested = true;
        session
          .requestReferenceSpace('viewer')
          .then((viewerSpace) => session.requestHitTestSource?.({ space: viewerSpace }))
          .then((source) => {
            if (source && this.xrSession === session) {
              this.hitTestSource = source;
            }
          })
          .catch(() => {
            this.hitTestRequested = false;
          });
      }

      if (this.hitTestSource && referenceSpace) {
        const hits = frame.getHitTestResults(this.hitTestSource);
        if (hits.length > 0) {
          const pose = hits[0].getPose(referenceSpace);
          if (pose) {
            this.reticle.visible = true;
            this.reticle.matrix.fromArray(pose.transform.matrix);
          }
        } else {
          this.reticle.visible = false;
        }
      }
    } else {
      this.controls.update();
    }

    this.renderer.render(this.scene, this.camera);
  };
}
