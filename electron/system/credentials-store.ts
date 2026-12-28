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
let pendingLoad: Promise<StoredPayload | null> | null = null;

function ensureDir(): void {
  const dir = userDataDir();
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
}

function writeEncryptedFile(encrypted: Buffer): void {
  ensureDir();
  const file = credentialsFile();
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, encrypted);
  renameSync(tmp, file);
}

function maskKey(key: string | undefined): string | null {
  if (!key) return null;
  const trimmed = key.trim();
  if (!trimmed) return null;
  if (trimmed.length <= 4) return '••••';
  return `••••${trimmed.slice(-4)}`;
}

async function loadStored(): Promise<StoredPayload | null> {
  if (loaded) return stored;
  if (pendingLoad) return pendingLoad;

  pendingLoad = (async () => {
    const file = credentialsFile();
    if (!existsSync(file) || !(await safeStorage.isAsyncEncryptionAvailable())) {
      loaded = true;
      stored = null;
      return null;
    }
    try {
      const encrypted = readFileSync(file);
      const { result: decrypted, shouldReEncrypt } = await safeStorage.decryptStringAsync(encrypted);
      const parsed = JSON.parse(decrypted) as Partial<StoredPayload>;
      if (
        typeof parsed?.keyId === 'string' &&
        parsed.keyId.trim() &&
        typeof parsed?.secretKey === 'string' &&
        parsed.secretKey.trim()
      ) {
        const clean = { keyId: parsed.keyId.trim(), secretKey: parsed.secretKey.trim() };
        stored = clean;
        if (shouldReEncrypt) {
          const refreshed = await safeStorage.encryptStringAsync(JSON.stringify(clean));
          writeEncryptedFile(refreshed);
        }
      } else {
        stored = null;
      }
    } catch (error) {
      console.error('Failed to read encrypted credentials:', error);
      stored = null;
    } finally {
      loaded = true;
      pendingLoad = null;
    }
    return stored;
  })();

  return pendingLoad;
}

export async function getAlpacaCredentials(): Promise<AlpacaCredentials> {
  const saved = await loadStored();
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

export async function getCredentialsStatus(): Promise<MarketCredentialsStatus> {
  const [creds, encryptionAvailable] = await Promise.all([
    getAlpacaCredentials(),
    safeStorage.isAsyncEncryptionAvailable(),
  ]);
  return {
    stockConfigured: Boolean(creds.key && creds.secret),
    stockSource: creds.source,
    keyHint: maskKey(creds.key),
    encryptionAvailable,
  };
}

export async function saveAlpacaCredentials(
  keyId: string,
  secretKey: string
): Promise<MarketCredentialsStatus> {
  if (!(await safeStorage.isAsyncEncryptionAvailable())) {
    throw new Error(
      'Secure OS storage is unavailable on this system. Set APCA_API_KEY_ID and APCA_API_SECRET_KEY in your environment instead.'
    );
  }
  const cleanKey = keyId.trim();
  const cleanSecret = secretKey.trim();
  if (!cleanKey || !cleanSecret) {
    throw new Error('Enter both an Alpaca Key ID and Secret Key.');
  }
  const payload = JSON.stringify({ keyId: cleanKey, secretKey: cleanSecret });
  const encrypted = await safeStorage.encryptStringAsync(payload);
  writeEncryptedFile(encrypted);
  loaded = true;
  stored = { keyId: cleanKey, secretKey: cleanSecret };
  return getCredentialsStatus();
}

export async function clearAlpacaCredentials(): Promise<MarketCredentialsStatus> {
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
