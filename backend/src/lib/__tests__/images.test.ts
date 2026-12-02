import { describe, it, expect, vi } from 'vitest';
import {
  ImageUploadError,
  sniffImageType,
  uploadToR2,
  uploadToR2FromBuffer,
} from '../images.js';

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00]);
const GIF_BYTES = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]);
const WEBP_BYTES = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);
const SVG_BYTES = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>');

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

function createMockR2() {
  return { put: vi.fn().mockResolvedValue(undefined) };
}

describe('sniffImageType', () => {
  it('detects supported image formats from magic bytes', () => {
    expect(sniffImageType(toArrayBuffer(PNG_BYTES))).toBe('image/png');
    expect(sniffImageType(toArrayBuffer(JPEG_BYTES))).toBe('image/jpeg');
    expect(sniffImageType(toArrayBuffer(GIF_BYTES))).toBe('image/gif');
    expect(sniffImageType(toArrayBuffer(WEBP_BYTES))).toBe('image/webp');
  });

  it('rejects non-image content such as SVG', () => {
    expect(sniffImageType(toArrayBuffer(SVG_BYTES))).toBeNull();
  });
});

describe('uploadToR2', () => {
  it('derives the object key extension from the detected type, not the filename', async () => {
    const r2 = createMockR2();
    const file = {
      name: 'evil.svg',
      type: 'image/png',
      size: PNG_BYTES.byteLength,
      arrayBuffer: vi.fn().mockResolvedValue(toArrayBuffer(PNG_BYTES)),
    };

    const key = await uploadToR2(r2 as unknown as R2Bucket, file);

    expect(key).toMatch(/^products\/[0-9a-f-]+\.png$/);
    expect(r2.put).toHaveBeenCalledWith(
      key,
      expect.any(ArrayBuffer),
      expect.objectContaining({ httpMetadata: { contentType: 'image/png' } })
    );
  });

  it('rejects content that does not match the declared MIME type', async () => {
    const r2 = createMockR2();
    const file = {
      name: 'photo.png',
      type: 'image/png',
      size: JPEG_BYTES.byteLength,
      arrayBuffer: vi.fn().mockResolvedValue(toArrayBuffer(JPEG_BYTES)),
    };

    await expect(uploadToR2(r2 as unknown as R2Bucket, file)).rejects.toThrow(ImageUploadError);
    expect(r2.put).not.toHaveBeenCalled();
  });

  it('rejects SVG content disguised as an allowed MIME type', async () => {
    const r2 = createMockR2();
    const file = {
      name: 'logo.png',
      type: 'image/png',
      size: SVG_BYTES.byteLength,
      arrayBuffer: vi.fn().mockResolvedValue(toArrayBuffer(SVG_BYTES)),
    };

    await expect(uploadToR2(r2 as unknown as R2Bucket, file)).rejects.toThrow(ImageUploadError);
  });
});

describe('uploadToR2FromBuffer', () => {
  it('rejects buffers over the size limit', async () => {
    const r2 = createMockR2();
    const oversized = new Uint8Array(5 * 1024 * 1024 + 1);
    oversized.set(PNG_BYTES);

    await expect(
      uploadToR2FromBuffer(r2 as unknown as R2Bucket, toArrayBuffer(oversized), 'big.png', 'image/png')
    ).rejects.toThrow(ImageUploadError);
    expect(r2.put).not.toHaveBeenCalled();
  });

  it('rejects non-allowlisted content types', async () => {
    const r2 = createMockR2();

    await expect(
      uploadToR2FromBuffer(r2 as unknown as R2Bucket, toArrayBuffer(SVG_BYTES), 'logo.svg', 'image/svg+xml')
    ).rejects.toThrow(ImageUploadError);
  });
});
