import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  ImageUploadError,
  validateImage,
  sniffImageType,
  uploadToR2,
  uploadToR2FromBuffer,
  deleteFromR2,
  deleteMultipleFromR2,
  getPublicUrl,
  extractR2Key,
  isR2Url,
} from '../images.js';

interface TestFile {
  name: string;
  type: string;
  size: number;
  arrayBuffer: () => Promise<ArrayBuffer>;
}

const validFile = (overrides: Partial<TestFile> = {}): TestFile => ({
  name: 'photo.jpg',
  type: 'image/jpeg',
  size: 1024,
  arrayBuffer: async () => new ArrayBuffer(8),
  ...overrides,
});

function createFakeR2() {
  const puts: Array<{ key: string; value: unknown }> = [];
  const deletes: string[][] = [];
  const r2 = {
    put: vi.fn(async (key: string, value: unknown): Promise<void> => {
      puts.push({ key, value });
    }),
    delete: vi.fn(async (key: string | string[]): Promise<void> => {
      deletes.push(Array.isArray(key) ? key : [key]);
    }),
  };
  return { puts, deletes, r2: r2 as unknown as R2Bucket };
}

describe('images lib', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('validateImage', () => {
    it('accepts allowed types under the size limit', () => {
      for (const type of ['image/jpeg', 'image/png', 'image/gif', 'image/webp']) {
        expect(() => validateImage(validFile({ type }))).not.toThrow();
      }
    });

    it('rejects disallowed types with ImageUploadError', () => {
      try {
        validateImage(validFile({ type: 'application/pdf' }));
        expect.unreachable();
      } catch (error) {
        expect(error).toBeInstanceOf(ImageUploadError);
        expect((error as ImageUploadError).statusCode).toBe(400);
      }
    });

    it('rejects oversized files', () => {
      expect(() => validateImage(validFile({ size: 6 * 1024 * 1024 }))).toThrow(
        'File too large',
      );
    });
  });

  describe('uploadToR2', () => {
    it('validates then stores under a products/ key and returns it', async () => {
      const { puts, r2 } = createFakeR2();

      const key = await uploadToR2(
        r2,
        validFile({
          name: 'card.png',
          type: 'image/png',
          size: PNG_BYTES.byteLength,
          arrayBuffer: async () => toArrayBuffer(PNG_BYTES),
        }),
      );

      expect(key.startsWith('products/')).toBe(true);
      expect(key.endsWith('.png')).toBe(true);
      expect(puts).toHaveLength(1);
      expect(puts[0].key).toBe(key);
    });

    it('rejects invalid files before touching R2', async () => {
      const { puts, r2 } = createFakeR2();

      await expect(uploadToR2(r2, validFile({ type: 'text/plain' }))).rejects.toThrow(
        ImageUploadError,
      );
      expect(puts).toHaveLength(0);
    });
  });

  describe('uploadToR2FromBuffer', () => {
    it('stores the buffer and returns the key', async () => {
      const { puts, r2 } = createFakeR2();

      const key = await uploadToR2FromBuffer(r2, toArrayBuffer(WEBP_BYTES), 'scan.webp', 'image/webp');

      expect(key.startsWith('products/')).toBe(true);
      expect(puts[0].key).toBe(key);
    });
  });

  describe('deletion + url helpers', () => {
    it('deletes single and multiple keys', async () => {
      const { deletes, r2 } = createFakeR2();

      await deleteFromR2(r2, 'a.jpg');
      await deleteMultipleFromR2(r2, ['b.jpg', 'c.jpg']);

      expect(deletes).toEqual([['a.jpg'], ['b.jpg', 'c.jpg']]);
    });

    it('builds public urls and extracts keys', () => {
      expect(getPublicUrl('products/x.jpg')).toBe('/images/products/x.jpg');
      expect(extractR2Key('/images/products/x.jpg')).toBe('products/x.jpg');
      expect(extractR2Key('https://elsewhere/y.jpg')).toBeNull();
    });

    it('detects R2 urls', () => {
      expect(isR2Url('/images/a.jpg')).toBe(true);
      expect(isR2Url('https://cdn.example/a.jpg')).toBe(false);
      expect(isR2Url(undefined as unknown as string)).toBe(false);
    });
  });
});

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

describe('uploadToR2 content sniffing', () => {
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

describe('uploadToR2FromBuffer content sniffing', () => {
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
