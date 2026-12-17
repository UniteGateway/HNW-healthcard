import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';
import { mkdir, readFile, unlink, writeFile } from 'fs/promises';
import { join, resolve } from 'path';
import { MAX_UPLOAD_BYTES, sniffMime, UPLOAD_MIME } from '@hnw/validation';
import { PrismaService, Tx } from '../common/prisma.service';

/**
 * Object storage adapter. Files are encrypted (AES-256-GCM, PHI key) before they leave the API, so the store never
 * holds readable medical documents. `local` writes to STORAGE_DIR for development; a cloud adapter (S3/GCS with
 * malware scanning) replaces it in production via STORAGE_PROVIDER.
 */
export interface BlobStore {
  readonly name: string;
  put(key: string, bytes: Buffer): Promise<void>;
  get(key: string): Promise<Buffer>;
  remove(key: string): Promise<void>;
}

export class LocalBlobStore implements BlobStore {
  readonly name = 'local';
  constructor(private readonly dir: string) {}
  private path(key: string) {
    if (!/^[a-z0-9_-]+$/i.test(key)) throw new Error('Bad storage key');
    return join(this.dir, key);
  }
  async put(key: string, bytes: Buffer) {
    await mkdir(this.dir, { recursive: true });
    await writeFile(this.path(key), bytes, { mode: 0o600 });
  }
  get(key: string) {
    return readFile(this.path(key));
  }
  async remove(key: string) {
    await unlink(this.path(key)).catch(() => undefined);
  }
}

export class UnconfiguredBlobStore implements BlobStore {
  constructor(readonly name: string) {}
  private fail(): never {
    throw new Error(`Storage provider "${this.name}" is not configured. Use STORAGE_PROVIDER=local.`);
  }
  put(): Promise<void> {
    this.fail();
  }
  get(): Promise<Buffer> {
    this.fail();
  }
  remove(): Promise<void> {
    this.fail();
  }
}

export const BLOB_STORE = 'BLOB_STORE';
export const blobStoreFactory = (): BlobStore => {
  const p = process.env.STORAGE_PROVIDER ?? 'local';
  if (p === 'local') return new LocalBlobStore(resolve(process.env.STORAGE_DIR ?? join(process.cwd(), '.storage')));
  return new UnconfiguredBlobStore(p);
};

function key(): Buffer {
  return Buffer.from(process.env.PHI_ENCRYPTION_KEY ?? '', 'base64');
}

export interface UploadPayload { name: string; mime: string; base64: string }

@Injectable()
export class StorageService {
  constructor(private readonly prisma: PrismaService, @Inject(BLOB_STORE) private readonly store: BlobStore) {}

  /** Validates size and real file type, encrypts and stores. Returns the StoredFile row (created in `tx` if given). */
  async save(upload: UploadPayload, owner: { userId?: string; orgId?: string }, tx?: Tx) {
    const bytes = Buffer.from(upload.base64, 'base64');
    if (!bytes.length) throw new BadRequestException('The file is empty');
    if (bytes.length > MAX_UPLOAD_BYTES) throw new BadRequestException('Files can be at most 5 MB');
    const real = sniffMime(bytes);
    if (!real || !(UPLOAD_MIME as readonly string[]).includes(real) || real !== upload.mime) throw new BadRequestException('Only PDF, PNG or JPEG files are accepted');
    return this.store_(bytes, upload.name, real, owner, tx);
  }

  /** Stores a file HNW generated itself (for example a data export). No upload type check: the content is trusted. */
  saveGenerated(bytes: Buffer, name: string, mime: string, owner: { userId?: string; orgId?: string }, tx?: Tx) {
    return this.store_(bytes, name, mime, owner, tx);
  }

  private async store_(bytes: Buffer, rawName: string, mime: string, owner: { userId?: string; orgId?: string }, tx?: Tx) {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', key(), iv);
    const ct = Buffer.concat([c.update(bytes), c.final()]);
    const storageKey = `f_${randomBytes(18).toString('hex')}`;
    await this.store.put(storageKey, Buffer.concat([iv, c.getAuthTag(), ct]));
    const name = rawName.replace(/[^\w .()-]/g, '_').slice(0, 120);
    return (tx ?? this.prisma).storedFile.create({
      data: { storageKey, name, mime, sizeBytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), ownerUserId: owner.userId, orgId: owner.orgId },
    });
  }

  async read(fileId: string) {
    const f = await this.prisma.storedFile.findUniqueOrThrow({ where: { id: fileId } });
    const blob = await this.store.get(f.storageKey);
    const d = createDecipheriv('aes-256-gcm', key(), blob.subarray(0, 12));
    d.setAuthTag(blob.subarray(12, 28));
    return { file: f, bytes: Buffer.concat([d.update(blob.subarray(28)), d.final()]) };
  }

  async remove(fileId: string) {
    const f = await this.prisma.storedFile.findUnique({ where: { id: fileId } });
    if (f) await this.store.remove(f.storageKey);
  }
}
