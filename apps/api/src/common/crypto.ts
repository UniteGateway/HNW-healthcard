import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';

/**
 * Application-layer AES-256-GCM encryption for patient-identifiable data (BookingPatientInfo).
 * Key comes from PHI_ENCRYPTION_KEY (32 bytes, base64). Key rotation: bump keyVersion and keep old keys readable.
 */
function key(): Buffer {
  const raw = process.env.PHI_ENCRYPTION_KEY;
  if (!raw) throw new Error('PHI_ENCRYPTION_KEY is not configured');
  const k = Buffer.from(raw, 'base64');
  if (k.length !== 32) throw new Error('PHI_ENCRYPTION_KEY must be 32 bytes (base64)');
  return k;
}

export function encryptJson(value: unknown): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const ct = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv, tag, ct].map((b) => b.toString('base64')).join('.');
}

export function decryptJson<T = unknown>(payload: string): T {
  const [iv, tag, ct] = payload.split('.').map((p) => Buffer.from(p, 'base64'));
  const decipher = createDecipheriv('aes-256-gcm', key(), iv);
  decipher.setAuthTag(tag);
  return JSON.parse(Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8')) as T;
}

/** One-way hash for IPs in audit logs (no raw IPs stored). */
export const hashIp = (ip?: string | null) =>
  ip ? createHash('sha256').update(`${process.env.JWT_SECRET ?? ''}:${ip}`).digest('hex').slice(0, 24) : null;

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
