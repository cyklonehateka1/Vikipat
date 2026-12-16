import { randomUUID } from 'crypto';
import { mkdir, unlink, writeFile } from 'fs/promises';
import { dirname, join, resolve, sep } from 'path';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { DeleteObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ARTWORK_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);

// Print files staff receive often arrive with a generic or odd type, so they are checked by extension.
const STAFF_EXTENSIONS = new Set(['.pdf', '.jpg', '.jpeg', '.png', '.webp', '.gif', '.tif', '.tiff', '.svg', '.ai', '.eps', '.psd', '.cdr', '.indd', '.zip']);

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
};

/**
 * Cloudflare R2 via the S3 API. Uploads used to land on the API container's
 * local disk, which meant a redeploy silently took every customer's artwork
 * with it — object storage keeps the files independent of the process.
 */
export function isStoredFileUrl(url: string): boolean {
  const local = (process.env.API_PUBLIC_URL || 'http://localhost:3000') + '/uploads/';
  const bucket = process.env.S3_BUCKET || 'vikipat-media';
  const remote = (process.env.S3_PUBLIC_URL || (process.env.S3_ENDPOINT ? `${process.env.S3_ENDPOINT}/${bucket}` : '')).replace(/\/$/, '');
  return url.startsWith(local) || Boolean(remote && url.startsWith(remote + '/'));
}

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private client: S3Client | null = null;

  get configured(): boolean {
    return Boolean(process.env.S3_ENDPOINT && process.env.S3_ACCESS_KEY_ID && process.env.S3_SECRET_ACCESS_KEY);
  }

  private get uploadDirectory(): string {
    return process.env.UPLOAD_DIRECTORY || 'uploads';
  }

  private get bucket(): string {
    return process.env.S3_BUCKET || 'vikipat-media';
  }

  private s3(): S3Client {
    if (!this.client) {
      this.client = new S3Client({
        endpoint: process.env.S3_ENDPOINT,
        region: process.env.S3_REGION || 'auto',
        credentials: {
          accessKeyId: process.env.S3_ACCESS_KEY_ID || '',
          secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || '',
        },
        forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== 'false',
      });
    }
    return this.client;
  }

  /**
   * The browser-facing address of a stored object. R2 buckets are served
   * through a public bucket URL or a custom domain, configured separately
   * from the S3 API endpoint used for writes.
   */
  publicUrl(key: string): string {
    const base = (process.env.S3_PUBLIC_URL || `${process.env.S3_ENDPOINT}/${this.bucket}`).replace(/\/$/, '');
    return `${base}/${key}`;
  }

  async upload(
    file: { buffer: Buffer; mimetype: string; originalname: string; size: number },
    options: { prefix: string; kind: 'image' | 'artwork' | 'staff' },
  ): Promise<{ url: string; key: string; name: string }> {
    const ext = (file.originalname.match(/\.[A-Za-z0-9]+$/)?.[0] || '').toLowerCase();
    const allowed = options.kind === 'image' ? IMAGE_TYPES : ARTWORK_TYPES;
    if (options.kind === 'staff' ? !STAFF_EXTENSIONS.has(ext) : !allowed.has(file.mimetype)) {
      if (options.kind === 'staff') throw new BadRequestException('Upload a PDF, image, AI, EPS, PSD, CDR or ZIP file');
      throw new BadRequestException(
        options.kind === 'image'
          ? 'Image must be JPG, PNG or WebP'
          : 'Artwork must be PDF, JPG, PNG or WebP',
      );
    }

    // A random key, not the customer's filename: predictable keys would let
    // anyone who works out the pattern fetch other customers' artwork.
    const extension = options.kind === 'staff' ? ext : EXTENSIONS[file.mimetype] || '';
    const key = `${options.prefix}/${randomUUID()}${extension}`;

    // Without object storage keys, files stay on this server's disk and are served from /uploads.
    if (!this.configured) {
      const target = join(this.uploadDirectory, key);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, file.buffer);
      return { url: `${(process.env.API_PUBLIC_URL || 'http://localhost:3000').replace(/\/$/, '')}/uploads/${key}`, key, name: file.originalname };
    }

    await this.s3().send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: file.buffer,
        ContentType: options.kind === 'staff' && !EXTENSIONS[file.mimetype] ? 'application/octet-stream' : file.mimetype,
        ContentLength: file.size,
        // The original name travels as metadata so production staff can still
        // see what the customer called the file.
        Metadata: { 'original-name': encodeURIComponent(file.originalname).slice(0, 180) },
      }),
    );

    return { url: this.publicUrl(key), key, name: file.originalname };
  }

  async delete(key: string): Promise<void> {
    if (!this.configured) {
      const root = resolve(this.uploadDirectory);
      const target = resolve(root, key);
      if (target.startsWith(root + sep)) await unlink(target).catch(() => undefined);
      return;
    }
    try {
      await this.s3().send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
    } catch (error) {
      // The database row is what the application reads; a stranded object is
      // not worth failing the caller over.
      this.logger.warn(`Could not delete ${key}: ${error instanceof Error ? error.message : error}`);
    }
  }
}
