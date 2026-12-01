import crypto from 'node:crypto';

/** Deriva una clave independiente por propósito a partir del secreto maestro (HKDF-SHA256). */
export function deriveKey(secret, purpose) {
  return Buffer.from(crypto.hkdfSync('sha256', secret, 'nexovial', purpose, 32));
}

/** Cifra y autentica (AES-256-GCM) un objeto pequeño para guardarlo en una cookie. */
export function seal(data, key) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(data), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
}

/** Devuelve el objeto descifrado o `null` si el valor fue alterado o es inválido. */
export function unseal(value, key) {
  try {
    const buf = Buffer.from(String(value), 'base64url');
    if (buf.length < 29) return null;
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, buf.subarray(0, 12));
    decipher.setAuthTag(buf.subarray(12, 28));
    const plain = Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()]);
    return JSON.parse(plain.toString('utf8'));
  } catch {
    return null;
  }
}

export function safeEqual(a, b) {
  const A = Buffer.from(String(a ?? ''));
  const B = Buffer.from(String(b ?? ''));
  return A.length === B.length && A.length > 0 && crypto.timingSafeEqual(A, B);
}
