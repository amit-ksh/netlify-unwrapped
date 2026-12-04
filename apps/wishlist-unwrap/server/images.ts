import { getStore } from "@netlify/blobs";
import { IMAGE_MAX_BYTES, IMAGE_TYPES } from "../shared/api.ts";

type ImageType = (typeof IMAGE_TYPES)[number];

export interface ImageStore {
  set(key: string, data: ArrayBuffer, options: {
    metadata: { contentType: ImageType; slug: string };
    onlyIfNew: true;
  }): Promise<{ modified: boolean }>;
  getWithMetadata(key: string, options: { type: "arrayBuffer" }): Promise<{
    data: ArrayBuffer;
    metadata: Record<string, unknown>;
  } | null>;
}

export function getImageStore(): ImageStore {
  return getStore({ name: "item-images", consistency: "strong" });
}

const imageKey = "[A-Za-z0-9_-]{22}\\.(jpg|png|webp)";
export const imageKeyPattern = new RegExp(`^${imageKey}$`);
export const imageUrlPattern = new RegExp(`^/api/images/${imageKey}$`);

export function isImageType(value: unknown): value is ImageType {
  return IMAGE_TYPES.some((type) => type === value);
}

const formats = {
  "image/jpeg": { extension: "jpg", signature: Buffer.from("ffd8ff", "hex") },
  "image/png": { extension: "png", signature: Buffer.from("89504e470d0a1a0a", "hex") },
  "image/webp": { extension: "webp", signature: Buffer.from("RIFF") },
} satisfies Record<ImageType, { extension: string; signature: Buffer }>;
const webpBrand = Buffer.from("WEBP");

export function imageExtension(data: ArrayBuffer, type: ImageType) {
  const bytes = Buffer.from(data);
  const { extension, signature } = formats[type];
  if (!bytes.subarray(0, signature.length).equals(signature)) return null;
  if (type === "image/webp" && !bytes.subarray(8, 12).equals(webpBrand)) return null;
  return extension;
}

export async function readImageBytes(request: Request) {
  if (!request.body) return new ArrayBuffer(0);
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > IMAGE_MAX_BYTES) {
        void reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const data = new ArrayBuffer(size);
  const bytes = new Uint8Array(data);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return data;
}
