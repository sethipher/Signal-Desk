import { app } from 'electron';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AppState, Profile } from '../../shared/types';


const userDataDir = (): string => app.getPath('userData');

const settingsFile = (): string => join(userDataDir(), 'settings.json');

export const DEFAULT_CONFIG = {
};

export const DEFAULT_STATE: AppState = {
  // config: { ...DEFAULT_CONFIG },
  activeProfileId: null,
  customProfiles: [],
  startMinimized: false,
  startWithWindows: false,
  enableDiscordRpc: true,
  enableDesktopNotifications: true,
  acceptedDisclaimer: false,
  windowBounds: null,
};

let cached: AppState | null = null;

function ensureDir(): void {
  const d = userDataDir();
  if (!existsSync(d)) mkdirSync(d, { recursive: true });
}

// function mergeConfig(loaded: Partial<TraderConfig> | undefined): TraderConfig {
//   return { ...DEFAULT_CONFIG, ...(loaded || {}) };
// }

function mergeProfile(loaded: any): Profile | null {
  if (!loaded || typeof loaded !== 'object') return null;
  if (!loaded.id || !loaded.name || !loaded.config) return null;
  return {
    id: String(loaded.id),
    name: String(loaded.name),
    description: loaded.description ? String(loaded.description) : undefined,
    createdAt: loaded.createdAt || new Date().toISOString(),
    updatedAt: loaded.updatedAt || new Date().toISOString(),
    builtin: !!loaded.builtin,
    // config: mergeConfig(loaded.config),
  };
}

function mergeState(loaded: any): AppState {
  if (!loaded || typeof loaded !== 'object') return { ...DEFAULT_STATE };
  const profiles: Profile[] = Array.isArray(loaded.customProfiles)
    ? loaded.customProfiles.map(mergeProfile).filter((p: Profile | null): p is Profile => p !== null)
    : [];
  return {
    // config: mergeConfig(loaded.config),
    activeProfileId: loaded.activeProfileId || null,
    customProfiles: profiles,
    startMinimized: !!loaded.startMinimized,
    enableDesktopNotifications: typeof loaded.enableDesktopNotifications === 'boolean'
      ? loaded.enableDesktopNotifications : true,
    startWithWindows: !!loaded.startWithWindows,
    enableDiscordRpc:
      typeof loaded.enableDiscordRpc === 'boolean' ? loaded.enableDiscordRpc : true,
    acceptedDisclaimer: !!loaded.acceptedDisclaimer,
    windowBounds: loaded.windowBounds || null,
  };
}

export function load(): AppState {
  if (cached) return cached;
  ensureDir();
  const f = settingsFile();
  if (!existsSync(f)) {
    cached = { ...DEFAULT_STATE };
    save(cached);
    return cached;
  }
  try {
    const raw = readFileSync(f, 'utf-8');
    cached = mergeState(JSON.parse(raw));
  } catch (e) {
    console.error('settings parse failed, backing up + falling back to defaults:', e);
    try {
      renameSync(f, `${f}.corrupt-${Date.now()}.bak`);
    } catch {   }
    cached = { ...DEFAULT_STATE };
  }
  return cached;
}

export function save(state: AppState): AppState {
  ensureDir();
  cached = state;
  const f = settingsFile();
  const tmp = `${f}.tmp`;
  writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf-8');
  renameSync(tmp, f);
  return state;
}

export function get(): AppState {
  return cached ?? load();
}

// export function patchConfig(patch: Partial<TraderConfig>): AppState {
//   const cur = get();
//   const next: AppState = { ...cur, config: { ...cur.config, ...patch } };
//   return save(next);
// }

// export function replaceConfig(config: TraderConfig): AppState {
//   const cur = get();
//   const next: AppState = { ...cur, config: mergeConfig(config) };
//   return save(next);
// }

export function resetConfig(): AppState {
  const cur = get();
  const next: AppState = {
    ...cur, 
    // config: { ...DEFAULT_CONFIG },
    activeProfileId: null,
  };
  return save(next);
}
