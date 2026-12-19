import { MapId, RelicId } from './types';

const STORAGE_KEY = 'abismo_campaign_progress_v1';

export interface SavedProgress {
  unlockedMaps: MapId[];
  unlockedRelics: RelicId[];
  equippedRelic: RelicId | null;
}

const DEFAULT_PROGRESS: SavedProgress = {
  unlockedMaps: ['glade'],
  unlockedRelics: [],
  equippedRelic: null,
};

export function loadProgress(): SavedProgress {
  if (typeof window === 'undefined') return { ...DEFAULT_PROGRESS };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PROGRESS };
    const parsed = JSON.parse(raw) as Partial<SavedProgress>;
    const unlockedMaps: MapId[] = Array.isArray(parsed.unlockedMaps)
      ? Array.from(
          new Set(
            (['glade', ...parsed.unlockedMaps] as string[]).filter(
              (m): m is MapId => m === 'glade' || m === 'frozen_ruins'
            )
          )
        )
      : ['glade'];
    const unlockedRelics: RelicId[] = Array.isArray(parsed.unlockedRelics)
      ? Array.from(
          new Set(
            parsed.unlockedRelics.filter(
              (r): r is RelicId => r === 'glade_wings' || r === 'frost_wings'
            )
          )
        )
      : [];
    const equippedRelic: RelicId | null =
      parsed.equippedRelic && unlockedRelics.includes(parsed.equippedRelic)
        ? parsed.equippedRelic
        : unlockedRelics.length > 0
          ? unlockedRelics[unlockedRelics.length - 1]
          : null;
    return { unlockedMaps, unlockedRelics, equippedRelic };
  } catch {
    return { ...DEFAULT_PROGRESS };
  }
}

export function saveProgress(progress: SavedProgress): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // ignore storage quota errors
  }
}

export function unlockMapAndRelic(
  current: SavedProgress,
  completedMapId: MapId
): {
  next: SavedProgress;
  newlyUnlockedMap: MapId | null;
  newlyUnlockedRelic: RelicId | null;
} {
  let newlyUnlockedMap: MapId | null = null;
  let newlyUnlockedRelic: RelicId | null = null;
  const unlockedMaps = [...current.unlockedMaps];
  const unlockedRelics = [...current.unlockedRelics];

  if (completedMapId === 'glade') {
    if (!unlockedMaps.includes('frozen_ruins')) {
      unlockedMaps.push('frozen_ruins');
      newlyUnlockedMap = 'frozen_ruins';
    }
    if (!unlockedRelics.includes('glade_wings')) {
      unlockedRelics.push('glade_wings');
      newlyUnlockedRelic = 'glade_wings';
    }
  } else if (completedMapId === 'frozen_ruins') {
    if (!unlockedRelics.includes('frost_wings')) {
      unlockedRelics.push('frost_wings');
      newlyUnlockedRelic = 'frost_wings';
    }
  }

  const equippedRelic = newlyUnlockedRelic ?? current.equippedRelic;
  const next: SavedProgress = { unlockedMaps, unlockedRelics, equippedRelic };
  saveProgress(next);
  return { next, newlyUnlockedMap, newlyUnlockedRelic };
}
