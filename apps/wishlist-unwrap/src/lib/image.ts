import { IMAGE_MAX_BYTES } from "../../shared/api";

const MAX_EDGE = 1200;

const encode = (canvas: HTMLCanvasElement, type: string, q: number) => new Promise<Blob | null>((r) => canvas.toBlob(r, type, q));

/** Downscale to <= 1200px on the long edge and encode WebP (JPEG if unsupported). Throws a short message when unusable. */
export async function prepareImage(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new Error("That's not an image.");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("Can't read that image.");
  }
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Can't read that image.");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  let blob = await encode(canvas, "image/webp", 0.82);
  if (!blob || blob.type !== "image/webp") blob = await encode(canvas, "image/jpeg", 0.85);
  if (!blob) throw new Error("Can't read that image.");
  if (blob.size > IMAGE_MAX_BYTES) throw new Error("Image is too big.");
  return blob;
}
