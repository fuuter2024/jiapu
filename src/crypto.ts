// 用口令加密 / 解密家谱数据（PBKDF2-SHA256 派生密钥 + AES-GCM）。浏览器和 Node 都能用。

export interface Sealed {
  v: 1;
  iter: number;
  salt: string;
  iv: string;
  data: string;
}

const ITER = 310_000;

const b64 = (u: Uint8Array): string => {
  let s = '';
  for (const c of u) s += String.fromCharCode(c);
  return btoa(s);
};
const unb64 = (s: string): Uint8Array<ArrayBuffer> => {
  const bin = atob(s);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

async function key(passcode: string, salt: Uint8Array<ArrayBuffer>, iter: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(passcode), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function seal(value: unknown, passcode: string): Promise<Sealed> {
  const salt = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16)));
  const iv = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(12)));
  const k = await key(passcode, salt, ITER);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(JSON.stringify(value)));
  return { v: 1, iter: ITER, salt: b64(salt), iv: b64(iv), data: b64(new Uint8Array(ct)) };
}

export class WrongPasscode extends Error {
  constructor() {
    super('口令不对');
  }
}

export async function open<T>(sealed: Sealed, passcode: string): Promise<T> {
  const k = await key(passcode, unb64(sealed.salt), sealed.iter);
  let plain: ArrayBuffer;
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(sealed.iv) }, k, unb64(sealed.data));
  } catch {
    throw new WrongPasscode();
  }
  return JSON.parse(new TextDecoder().decode(plain)) as T;
}
