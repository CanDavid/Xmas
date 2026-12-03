export const validPin = (pin: string) => /^\d{6}$/.test(pin);
export interface PinRecord { salt: string; hash: string; failures: number; retryAt: number }
const iterations = 310000;

async function derive(pin: string, salt: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bytes = Uint8Array.from(atob(salt), char => char.charCodeAt(0));
  const result = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes, iterations }, key, 256);
  return btoa(String.fromCharCode(...new Uint8Array(result)));
}
export async function makePin(pin: string): Promise<PinRecord> {
  if (!validPin(pin)) throw new Error('El PIN debe tener seis dígitos.');
  const salt = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
  return { salt, hash: await derive(pin, salt), failures: 0, retryAt: 0 };
}
export async function verifyPin(pin: string, record: PinRecord) {
  if (!validPin(pin)) return false;
  const hash = await derive(pin, record.salt);
  let difference = hash.length ^ record.hash.length;
  for (let i = 0; i < hash.length; i++) difference |= hash.charCodeAt(i) ^ record.hash.charCodeAt(i);
  return difference === 0;
}
export function failPin(record: PinRecord, now = Date.now()): PinRecord {
  const failures = record.failures + 1;
  return { ...record, failures, retryAt: now + ([0, 0, 3, 10, 30, 60][failures] ?? 60) * 1000 };
}
export const mustSignIn = (record: PinRecord) => record.failures >= 6;
export const mustLock = (now: number, last: number, idle: number, hidden: boolean) => hidden || now - last >= idle;
export const pinKey = (user: string) => 'xmas.pin.' + user;
export function getPin(user: string): PinRecord | null {
  try {
    const value = JSON.parse(localStorage.getItem(pinKey(user)) ?? 'null') as PinRecord | null;
    return value && typeof value.salt === 'string' && typeof value.hash === 'string' && Number.isInteger(value.failures) && Number.isFinite(value.retryAt) ? value : null;
  } catch { return null; }
}
export const putPin = (user: string, record: PinRecord) => localStorage.setItem(pinKey(user), JSON.stringify(record));
