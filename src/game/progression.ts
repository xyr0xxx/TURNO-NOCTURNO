import type { AnimatronicVariant, SavedCampaignProgress } from './types';

export const TOTAL_NIGHTS = 5;
export const SAVE_STORAGE_KEY = 'turno_nocturno_save_v1';

/**
 * Curva oficial de agresividad (0-20) para cada animatronico a lo largo de las 5 noches.
 */
export const NIGHT_AGGRESSIVENESS_TABLE: Record<
  number,
  Record<AnimatronicVariant, number>
> = {
  1: { corvus: 6, vesper: 4, umbra: 3, skitter: 5, lumen: 6 },
  2: { corvus: 9, vesper: 7, umbra: 6, skitter: 8, lumen: 9 },
  3: { corvus: 12, vesper: 10, umbra: 10, skitter: 11, lumen: 12 },
  4: { corvus: 15, vesper: 14, umbra: 14, skitter: 14, lumen: 15 },
  5: { corvus: 18, vesper: 17, umbra: 18, skitter: 18, lumen: 19 },
};

export function clampNight(night: number): number {
  if (!Number.isFinite(night)) return 1;
  return Math.max(1, Math.min(TOTAL_NIGHTS, Math.round(night)));
}

export function getNightAggressivenessProfile(
  night: number,
): Record<AnimatronicVariant, number> {
  const n = clampNight(night);
  return { ...NIGHT_AGGRESSIVENESS_TABLE[n] };
}

export function createDefaultProgress(): SavedCampaignProgress {
  return {
    currentNight: 1,
    highestUnlockedNight: 1,
    completedNights: [],
  };
}

export function hasSavedProgress(progress: SavedCampaignProgress): boolean {
  return (
    progress.currentNight > 1 ||
    progress.highestUnlockedNight > 1 ||
    progress.completedNights.length > 0
  );
}

export function normalizeProgress(raw: unknown): SavedCampaignProgress {
  if (!raw || typeof raw !== 'object') {
    return createDefaultProgress();
  }
  const obj = raw as Partial<SavedCampaignProgress>;
  const highestUnlockedNight = clampNight(Number(obj.highestUnlockedNight ?? 1));
  const currentNight = Math.min(
    highestUnlockedNight,
    clampNight(Number(obj.currentNight ?? highestUnlockedNight)),
  );
  const completedSet = new Set<number>();
  if (Array.isArray(obj.completedNights)) {
    for (const item of obj.completedNights) {
      const n = Number(item);
      if (Number.isInteger(n) && n >= 1 && n <= TOTAL_NIGHTS) {
        completedSet.add(n);
      }
    }
  }
  return {
    currentNight,
    highestUnlockedNight,
    completedNights: Array.from(completedSet).sort((a, b) => a - b),
  };
}

export function advanceProgressOnNightWin(
  progress: SavedCampaignProgress,
  wonNight: number,
): SavedCampaignProgress {
  const safeWon = clampNight(wonNight);
  const completedSet = new Set(progress.completedNights);
  completedSet.add(safeWon);

  const nextNight = Math.min(TOTAL_NIGHTS, safeWon + 1);
  const highestUnlockedNight = Math.max(progress.highestUnlockedNight, nextNight);

  return {
    currentNight: nextNight,
    highestUnlockedNight,
    completedNights: Array.from(completedSet).sort((a, b) => a - b),
  };
}

export function loadSavedProgress(storage?: Pick<Storage, 'getItem'> | null): SavedCampaignProgress {
  try {
    const target =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    if (!target) return createDefaultProgress();
    const raw = target.getItem(SAVE_STORAGE_KEY);
    if (!raw) return createDefaultProgress();
    return normalizeProgress(JSON.parse(raw));
  } catch {
    return createDefaultProgress();
  }
}

export function saveCampaignProgress(
  progress: SavedCampaignProgress,
  storage?: Pick<Storage, 'setItem'> | null,
): SavedCampaignProgress {
  const normalized = normalizeProgress(progress);
  try {
    const target =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    if (target) {
      target.setItem(SAVE_STORAGE_KEY, JSON.stringify(normalized));
    }
  } catch {
    // Ignorar errores de cuota o modo privado
  }
  return normalized;
}

export function resetCampaignProgress(
  storage?: Pick<Storage, 'setItem'> | null,
): SavedCampaignProgress {
  return saveCampaignProgress(createDefaultProgress(), storage);
}

export const QUALITY_STORAGE_KEY = 'turno_nocturno_quality_v1';

export function loadSavedQuality(
  fallback: 'low' | 'medium' | 'high',
  storage?: Pick<Storage, 'getItem'> | null,
): 'low' | 'medium' | 'high' {
  try {
    const target =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    const raw = target?.getItem(QUALITY_STORAGE_KEY);
    if (raw === 'low' || raw === 'medium' || raw === 'high') {
      return raw;
    }
  } catch {
    // Ignore storage read errors
  }
  return fallback;
}

export function saveGraphicsQuality(
  quality: 'low' | 'medium' | 'high',
  storage?: Pick<Storage, 'setItem'> | null,
): void {
  try {
    const target =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    target?.setItem(QUALITY_STORAGE_KEY, quality);
  } catch {
    // Ignore storage write errors
  }
}
