import * as THREE from 'three';
import { BUILDING_MAP_CONFIG } from './mapConfig';
import type { CameraFeedId } from './types';
import { clampOfficeYaw, dampValue } from './gameState';

const _lookTarget = new THREE.Vector3();

/**
 * Controla la camara sentada en primera persona de la oficina (con limites de giro)
 * y las 8 camaras fijas CCTV definidas en BUILDING_MAP_CONFIG.
 */
export class CameraSystem {
  readonly camera: THREE.PerspectiveCamera;
  private readonly baseEyePos = new THREE.Vector3(0, 1.32, 0.85);
  private shakeTrauma = 0;
  private titleTourTime = 0;
  private currentPitch = -0.05;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(64, aspect, 0.08, 55);
    this.camera.position.copy(this.baseEyePos);
    this.camera.rotation.order = 'YXZ';
  }

  resize(width: number, height: number): void {
    const safeH = Math.max(1, height);
    this.camera.aspect = width / safeH;
    this.camera.updateProjectionMatrix();
  }

  addShake(amount: number): void {
    this.shakeTrauma = Math.min(1, this.shakeTrauma + amount);
  }

  updateTitlePan(dt: number): void {
    this.titleTourTime += dt;
    const swayYaw = Math.sin(this.titleTourTime * 0.28) * 0.48;
    const bobY = Math.sin(this.titleTourTime * 0.8) * 0.012;
    this.camera.position.set(
      this.baseEyePos.x + Math.sin(this.titleTourTime * 0.22) * 0.05,
      this.baseEyePos.y + bobY,
      this.baseEyePos.z,
    );
    this.camera.rotation.set(-0.06, swayYaw, 0, 'YXZ');
  }

  updateGameplayCamera(options: {
    dt: number;
    yaw: number;
    monitorOpen: boolean;
    activeCamera: CameraFeedId;
    attackState?: {
      position: [number, number, number];
      progress: number;
      variant: 'corvus' | 'vesper' | 'umbra' | 'skitter' | 'lumen';
    } | null;
  }): void {
    const { dt, yaw, monitorOpen, activeCamera, attackState } = options;

    this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.4);
    const shakeSq = this.shakeTrauma * this.shakeTrauma;
    const shakeX = (Math.random() * 2 - 1) * 0.025 * shakeSq;
    const shakeY = (Math.random() * 2 - 1) * 0.025 * shakeSq;

    if (attackState) {
      const p = Math.max(0, Math.min(1, attackState.progress));
      const zoomEase = 1 - Math.pow(1 - p, 2.2);
      const targetFov =
        attackState.variant === 'umbra'
          ? 34
          : attackState.variant === 'skitter'
            ? 38
            : 36;
      const nextFov = 64 - (64 - targetFov) * zoomEase;
      if (Math.abs(this.camera.fov - nextFov) > 0.2) {
        this.camera.fov = nextFov;
        this.camera.updateProjectionMatrix();
      }

      const eyeFocusY =
        attackState.variant === 'skitter'
          ? 1.24
          : attackState.variant === 'umbra'
            ? 1.66
            : attackState.variant === 'vesper'
              ? 1.28
              : 1.52;

      const camShakeX = (Math.random() * 2 - 1) * 0.048;
      const camShakeY = (Math.random() * 2 - 1) * 0.045;
      const pushZ = 0.78 - zoomEase * 0.28;
      this.camera.position.set(
        this.baseEyePos.x + camShakeX,
        1.42 + camShakeY,
        pushZ,
      );
      _lookTarget.set(
        attackState.position[0],
        attackState.position[1] + eyeFocusY,
        attackState.position[2],
      );
      this.camera.lookAt(_lookTarget);
      const rollAmp = attackState.variant === 'vesper' ? 0.14 : 0.08;
      this.camera.rotation.z += Math.sin(performance.now() * 0.05) * rollAmp;
      return;
    }

    if (monitorOpen) {
      const node = BUILDING_MAP_CONFIG[activeCamera];
      const camCfg = node.camera!;
      this.camera.position.set(camCfg.position[0], camCfg.position[1], camCfg.position[2]);
      // Camara fija montada en la esquina con micro-vibracion mecanica realista
      const t = performance.now() * 0.001;
      const microJitterX = Math.sin(t * 2.7) * 0.008;
      const microJitterY = Math.cos(t * 1.9) * 0.005;
      _lookTarget.set(
        camCfg.lookAt[0] + microJitterX,
        camCfg.lookAt[1] + microJitterY,
        camCfg.lookAt[2],
      );
      this.camera.lookAt(_lookTarget);
      if (this.camera.fov !== camCfg.fov) {
        this.camera.fov = camCfg.fov;
        this.camera.updateProjectionMatrix();
      }
      return;
    }

    if (this.camera.fov !== 64) {
      this.camera.fov = 64;
      this.camera.updateProjectionMatrix();
    }

    const clampedYaw = clampOfficeYaw(yaw);
    const targetPitch = -0.065 + Math.abs(clampedYaw) * 0.035;
    this.currentPitch = dampValue(this.currentPitch, targetPitch, 10, dt);

    const breatheY = Math.sin(performance.now() * 0.0014) * 0.006;
    this.camera.position.set(
      this.baseEyePos.x + shakeX * 0.35,
      this.baseEyePos.y + breatheY + shakeY * 0.35,
      this.baseEyePos.z,
    );
    this.camera.rotation.set(
      this.currentPitch + shakeY,
      clampedYaw + shakeX,
      0,
      'YXZ',
    );
  }
}
