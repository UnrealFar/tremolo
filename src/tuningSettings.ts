import { useEffect, useState } from 'react';
import { MAX_TARGET, MIN_TARGET, TUNINGS } from './tuner/music';
import type { Tuning } from './tuner/music';

const SETTINGS_KEY = 'tremolo.tuner.settings';
type TuningSettings = { tuning: Tuning; custom: number[] };

function readSettings(): TuningSettings {
  const defaults = { tuning: 'standard' as const, custom: [...TUNINGS.standard.notes] };
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? 'null') as Partial<TuningSettings> | null;
    const tuning = saved?.tuning;
    const custom = saved?.custom;
    return {
      tuning: tuning && (tuning === 'custom' || Object.hasOwn(TUNINGS, tuning)) ? tuning : defaults.tuning,
      custom: Array.isArray(custom) && custom.length === 6 && custom.every((note) => Number.isInteger(note) && note >= MIN_TARGET && note <= MAX_TARGET)
        ? custom : defaults.custom,
    };
  } catch {
    return defaults;
  }
}

export function useTuningSettings() {
  const [settings, setSettings] = useState(readSettings);
  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // The tools also work when the browser disables persistent storage.
    }
  }, [settings]);
  return [settings, setSettings] as const;
}
