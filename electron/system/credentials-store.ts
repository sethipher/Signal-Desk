import { app, safeStorage } from 'electron';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { MarketCredentialsStatus } from '../../shared/types';

export interface AlpacaCredentials {
  key?: string;
  secret?: string;
  source: 'settings' | 'env' | 'none';
}

interface StoredPayload {
  keyId: string;
  secretKey: string;
}

const userDataDir = (): string => app.getPath('userData');
const credentialsFile = (): string => join(userDataDir(), 'credentials.bin');

let loaded = false;
let stored: StoredPayload | null = null;

function ensureDir(): void {
  const dir = userDataDir();
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
}

function maskKey(key: string | undefined): string | null {
  if (!key) return null;
  const trimmed = key.trim();
  if (!trimmed) return null;
  if (trimmed.length <= 4) return '••••';
  return `••••${trimmed.slice(-4)}`;
}

function loadStored(): StoredPayload | null {
  if (loaded) return stored;
  loaded = true;
  const file = credentialsFile();
  if (!existsSync(file) || !safeStorage.isEncryptionAvailable()) {
    stored = null;
    return null;
  }
  try {
    const encrypted = readFileSync(file);
    const decrypted = safeStorage.decryptString(encrypted);
    const parsed = JSON.parse(decrypted) as Partial<StoredPayload>;
    if (
      typeof parsed?.keyId === 'string' &&
      parsed.keyId.trim() &&
      typeof parsed?.secretKey === 'string' &&
      parsed.secretKey.trim()
    ) {
      stored = { keyId: parsed.keyId.trim(), secretKey: parsed.secretKey.trim() };
    } else {
      stored = null;
    }
  } catch (error) {
    console.error('Failed to read encrypted credentials:', error);
    stored = null;
  }
  return stored;
}

export function getAlpacaCredentials(): AlpacaCredentials {
  const saved = loadStored();
  if (saved) {
    return { key: saved.keyId, secret: saved.secretKey, source: 'settings' };
  }
  const envKey = process.env.APCA_API_KEY_ID?.trim();
  const envSecret = process.env.APCA_API_SECRET_KEY?.trim();
  if (envKey && envSecret) {
    return { key: envKey, secret: envSecret, source: 'env' };
  }
  return { source: 'none' };
}

export function getCredentialsStatus(): MarketCredentialsStatus {
  const creds = getAlpacaCredentials();
  return {
    stockConfigured: Boolean(creds.key && creds.secret),
    stockSource: creds.source,
    keyHint: maskKey(creds.key),
    encryptionAvailable: safeStorage.isEncryptionAvailable(),
  };
}

export function saveAlpacaCredentials(keyId: string, secretKey: string): MarketCredentialsStatus {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error(
      'Secure OS storage is unavailable on this system. Set APCA_API_KEY_ID and APCA_API_SECRET_KEY in your environment instead.'
    );
  }
  const cleanKey = keyId.trim();
  const cleanSecret = secretKey.trim();
  if (!cleanKey || !cleanSecret) {
    throw new Error('Enter both an Alpaca Key ID and Secret Key.');
  }
  ensureDir();
  const payload = JSON.stringify({ keyId: cleanKey, secretKey: cleanSecret });
  const encrypted = safeStorage.encryptString(payload);
  const file = credentialsFile();
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, encrypted);
  renameSync(tmp, file);
  loaded = true;
  stored = { keyId: cleanKey, secretKey: cleanSecret };
  return getCredentialsStatus();
}

export function clearAlpacaCredentials(): MarketCredentialsStatus {
  const file = credentialsFile();
  if (existsSync(file)) {
    try {
      rmSync(file, { force: true });
    } catch (error) {
      console.error('Failed to remove encrypted credentials:', error);
      throw new Error('Could not remove saved API keys.');
    }
  }
  loaded = true;
  stored = null;
  return getCredentialsStatus();
}
