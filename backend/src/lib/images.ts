const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'] as const;
type AllowedMime = (typeof ALLOWED_TYPES)[number];

const MIME_TO_EXT: Record<AllowedMime, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
};

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const SIZE_ERROR = `File too large. Maximum size is ${MAX_FILE_SIZE / 1024 / 1024}MB.`;

export class ImageUploadError extends Error {
  statusCode: number;
  constructor(message: string, statusCode: number = 400) {
    super(message);
    this.statusCode = statusCode;
    this.name = 'ImageUploadError';
  }
}

export function validateImage(file: { name: string; type: string; size: number; arrayBuffer(): Promise<ArrayBuffer> }) {
  if (!ALLOWED_TYPES.includes(file.type as AllowedMime)) {
    throw new ImageUploadError('Invalid file type. Only JPEG, PNG, GIF, and WebP images are allowed.');
  }
  if (file.size > MAX_FILE_SIZE) {
    throw new ImageUploadError(SIZE_ERROR);
  }
}

function startsWithBytes(bytes: Uint8Array, signature: number[], offset = 0): boolean {
  if (bytes.length < offset + signature.length) return false;
  return signature.every((byte, index) => bytes[offset + index] === byte);
}

/**
 * Detect the real image type from magic bytes. The browser-provided MIME type
 * and filename are attacker-controlled, so neither is trusted for the stored
 * Content-Type or the object key extension.
 */
export function sniffImageType(buffer: ArrayBuffer): string | null {
  const bytes = new Uint8Array(buffer);

  if (startsWithBytes(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (startsWithBytes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (startsWithBytes(bytes, [0x47, 0x49, 0x46, 0x38])) return 'image/gif';
  if (startsWithBytes(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWithBytes(bytes, [0x57, 0x45, 0x42, 0x50], 8)) {
    return 'image/webp';
  }

  return null;
}

function assertImageBuffer(buffer: ArrayBuffer, declaredType: string): AllowedMime {
  if (buffer.byteLength > MAX_FILE_SIZE) {
    throw new ImageUploadError(SIZE_ERROR);
  }

  const detected = sniffImageType(buffer);
  if (!detected || detected !== declaredType) {
    throw new ImageUploadError('File content does not match its declared image type.');
  }

  return detected as AllowedMime;
}

function generateFileName(mimeType: string): string {
  const ext = MIME_TO_EXT[mimeType as AllowedMime] ?? 'jpg';
  const id = crypto.randomUUID();
  return `products/${id}.${ext}`;
}

export async function uploadToR2(
  r2: R2Bucket,
  file: { name: string; type: string; size: number; arrayBuffer(): Promise<ArrayBuffer> }
): Promise<string> {
  validateImage(file);
  const buffer = await file.arrayBuffer();
  const contentType = assertImageBuffer(buffer, file.type);
  const key = generateFileName(contentType);
  await r2.put(key, buffer, {
    httpMetadata: { contentType },
    customMetadata: { originalName: file.name.slice(0, 255) },
  });
  return key;
}

export async function uploadToR2FromBuffer(
  r2: R2Bucket,
  buffer: ArrayBuffer,
  fileName: string,
  contentType: string
): Promise<string> {
  if (!ALLOWED_TYPES.includes(contentType as AllowedMime)) {
    throw new ImageUploadError('Invalid file type. Only JPEG, PNG, GIF, and WebP images are allowed.');
  }

  const detected = assertImageBuffer(buffer, contentType);
  const key = generateFileName(detected);
  await r2.put(key, buffer, {
    httpMetadata: { contentType: detected },
    customMetadata: { originalName: fileName.slice(0, 255) },
  });
  return key;
}

export async function deleteFromR2(r2: R2Bucket, key: string): Promise<void> {
  await r2.delete(key);
}

export async function deleteMultipleFromR2(r2: R2Bucket, keys: string[]): Promise<void> {
  await r2.delete(keys);
}

export function getPublicUrl(key: string): string {
  return `/images/${key}`;
}

export function extractR2Key(url: string): string | null {
  const match = url.match(/\/images\/(.+)/);
  return match ? match[1] : null;
}

export function isR2Url(url: string): boolean {
  return url?.startsWith('/images/') ?? false;
}
