import type { GraphicsQuality } from './types';

export interface AdaptiveResolutionSnapshot {
  fps: number;
  resolutionScale: number;
}

/**
 * Controlador de resolucion adaptativa para Android y moviles:
 * Monitorea el tiempo de fotograma suavizado y ajusta dinamicamente la escala
 * de resolucion (DPR) para mantener 60 FPS sin caidas bruscas ni oscilaciones.
 */
export class AdaptiveResolutionController {
  private resolutionScale = 1.0;
  private windowElapsed = 0;
  private windowFrames = 0;
  private highFpsStreakSeconds = 0;
  private lowFpsStreakSeconds = 0;
  private lastMeasuredFps = 60;

  private readonly minScaleByQuality: Record<GraphicsQuality, number> = {
    low: 0.72,
    medium: 0.72,
    high: 0.75,
  };

  reset(scale = 1.0): void {
    this.resolutionScale = Math.max(0.65, Math.min(1.0, scale));
    this.windowElapsed = 0;
    this.windowFrames = 0;
    this.highFpsStreakSeconds = 0;
    this.lowFpsStreakSeconds = 0;
    this.lastMeasuredFps = 60;
  }

  getScale(): number {
    return this.resolutionScale;
  }

  getMeasuredFps(): number {
    return this.lastMeasuredFps;
  }

  /**
   * Registra un frame y devuelve `true` si la escala de resolucion cambio.
   */
  recordFrame(
    rawDt: number,
    quality: GraphicsQuality,
    isSoftwareGl: boolean,
  ): { changed: boolean; scale: number; fps: number } {
    if (isSoftwareGl || !Number.isFinite(rawDt) || rawDt <= 0 || rawDt > 0.25) {
      return {
        changed: false,
        scale: this.resolutionScale,
        fps: this.lastMeasuredFps,
      };
    }

    this.windowElapsed += rawDt;
    this.windowFrames += 1;

    if (this.windowElapsed < 1.0) {
      return {
        changed: false,
        scale: this.resolutionScale,
        fps: this.lastMeasuredFps,
      };
    }

    const avgFps = this.windowFrames / this.windowElapsed;
    this.lastMeasuredFps = Math.round(avgFps);
    const windowDuration = this.windowElapsed;
    this.windowElapsed = 0;
    this.windowFrames = 0;

    const minScale = this.minScaleByQuality[quality];
    let changed = false;

    if (avgFps < 48) {
      this.lowFpsStreakSeconds += windowDuration;
      this.highFpsStreakSeconds = 0;
      if (this.lowFpsStreakSeconds >= 1.5 && this.resolutionScale > minScale) {
        const nextScale = Math.max(minScale, Number((this.resolutionScale - 0.14).toFixed(2)));
        if (nextScale !== this.resolutionScale) {
          this.resolutionScale = nextScale;
          changed = true;
        }
        this.lowFpsStreakSeconds = 0;
      }
    } else if (avgFps >= 57) {
      this.highFpsStreakSeconds += windowDuration;
      this.lowFpsStreakSeconds = 0;
      if (this.highFpsStreakSeconds >= 4.0 && this.resolutionScale < 1.0) {
        const nextScale = Math.min(1.0, Number((this.resolutionScale + 0.08).toFixed(2)));
        if (nextScale !== this.resolutionScale) {
          this.resolutionScale = nextScale;
          changed = true;
        }
        this.highFpsStreakSeconds = 0;
      }
    } else {
      this.lowFpsStreakSeconds = Math.max(0, this.lowFpsStreakSeconds - windowDuration * 0.5);
      this.highFpsStreakSeconds = Math.max(0, this.highFpsStreakSeconds - windowDuration * 0.5);
    }

    return {
      changed,
      scale: this.resolutionScale,
      fps: this.lastMeasuredFps,
    };
  }
}

export function computeEffectivePixelRatio(options: {
  devicePixelRatio: number;
  maxPresetPixelRatio: number;
  resolutionScale: number;
  isSoftwareGl: boolean;
}): number {
  if (options.isSoftwareGl) return 1;
  const dpr = Number.isFinite(options.devicePixelRatio) && options.devicePixelRatio > 0
    ? options.devicePixelRatio
    : 1;
  const capped = Math.min(dpr, options.maxPresetPixelRatio);
  const scale = Math.max(0.6, Math.min(1.0, options.resolutionScale));
  return Number(Math.max(0.65, capped * scale).toFixed(2));
}
