import { AppLockMode } from '../types';

const BIO_CRED_KEY = 'jialiushui_bio_cred_v1';
const PIN_SALT = 'jialiushui_offline_pin_v1_salt';

const RECOVERY_SALT = 'jialiushui_offline_recovery_v1_salt';
const RECOVERY_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

async function sha256OrFallback(input: string): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // fall through to deterministic offline fallback
  }
  let h1 = 0x811c9dc5;
  let h2 = 0x1000193;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `fb_${(h1 >>> 0).toString(16)}_${(h2 >>> 0).toString(16)}`;
}

/**
 * Deterministic offline PIN hash (SHA-256 via Web Crypto when available,
 * with a simple salted FNV-1a fallback for non-secure preview contexts).
 */
export async function hashAppPin(pin: string): Promise<string> {
  return sha256OrFallback(`${PIN_SALT}:${pin.trim()}`);
}

export async function verifyAppPin(pin: string, expectedHash?: string): Promise<boolean> {
  if (!expectedHash) return false;
  const computed = await hashAppPin(pin);
  return computed === expectedHash;
}

export function generateRecoveryCode(): string {
  const bytes = new Uint8Array(8);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 8; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let chars = '';
  for (let i = 0; i < 8; i++) {
    chars += RECOVERY_ALPHABET[bytes[i] % RECOVERY_ALPHABET.length];
  }
  return `JLS-${chars.slice(0, 4)}-${chars.slice(4, 8)}`;
}

export function normalizeRecoveryCode(code: string): string {
  return (code || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

export async function hashRecoveryCode(code: string): Promise<string> {
  const norm = normalizeRecoveryCode(code);
  return sha256OrFallback(`${RECOVERY_SALT}:${norm}`);
}

export async function verifyRecoveryCode(input: string, expectedHash?: string): Promise<boolean> {
  if (!expectedHash) return false;
  const norm = normalizeRecoveryCode(input);
  if (norm.length < 6) return false;
  const computed = await hashRecoveryCode(norm);
  return computed === expectedHash;
}

export function shouldRequireUnlockOnOpen(mode?: AppLockMode, pinHash?: string): boolean {
  if (!mode || mode === 'off') return false;
  return Boolean(pinHash);
}

export async function isPlatformBiometricSupported(): Promise<boolean> {
  try {
    if (
      typeof window === 'undefined' ||
      !window.PublicKeyCredential ||
      typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== 'function'
    ) {
      return false;
    }
    return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export function hasRegisteredBiometric(): boolean {
  try {
    return Boolean(localStorage.getItem(BIO_CRED_KEY));
  } catch {
    return false;
  }
}

function b64ToBuf(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return arr.buffer;
}

function bufToB64(buf: ArrayBuffer): string {
  const arr = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
  return btoa(s);
}

export async function registerBiometricUnlock(): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined' || !navigator.credentials?.create) return false;
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const userId = crypto.getRandomValues(new Uint8Array(16));
    const cred = (await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: { name: '家流水' },
        user: { id: userId, name: 'local_owner', displayName: '家流水账本主人' },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
        },
        timeout: 45000,
      },
    })) as PublicKeyCredential | null;
    if (!cred?.rawId) return false;
    localStorage.setItem(BIO_CRED_KEY, bufToB64(cred.rawId));
    return true;
  } catch {
    return false;
  }
}

export async function verifyBiometricUnlock(): Promise<boolean> {
  try {
    const rawIdB64 = localStorage.getItem(BIO_CRED_KEY);
    if (!rawIdB64 || typeof navigator === 'undefined' || !navigator.credentials?.get) return false;
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        allowCredentials: [{ id: b64ToBuf(rawIdB64), type: 'public-key' }],
        userVerification: 'required',
        timeout: 45000,
      },
    });
    return Boolean(assertion);
  } catch {
    return false;
  }
}

export function clearBiometricRegistration(): void {
  try {
    localStorage.removeItem(BIO_CRED_KEY);
  } catch {
    // ignore
  }
}

export function wipeAllLocalLedgerStorage(): void {
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('jialiushui_')) {
        toRemove.push(k);
      }
    }
    for (const k of toRemove) {
      localStorage.removeItem(k);
    }
  } catch {
    // ignore
  }
}
