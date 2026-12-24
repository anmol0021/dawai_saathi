"use client";
// Compress photos on the phone before upload: ≤1280 px long edge, JPEG ~0.7 (≈150-250 KB).
// A 12 MP camera photo is ~4 MB — far too slow on 2G and over the free-tier body limits.

async function loadBitmap(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if ("createImageBitmap" in window) {
    try {
      return await createImageBitmap(file, { imageOrientation: "from-image" } as ImageBitmapOptions);
    } catch {
      /* fall through */
    }
  }
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

export async function compressImage(file: Blob, maxEdge = 1280, quality = 0.7): Promise<Blob> {
  const bmp = await loadBitmap(file);
  const w = "naturalWidth" in bmp ? bmp.naturalWidth : bmp.width;
  const h = "naturalHeight" in bmp ? bmp.naturalHeight : bmp.height;
  const scale = Math.min(1, maxEdge / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  let q = quality;
  let blob = await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!), "image/jpeg", q));
  while (blob.size > 300_000 && q > 0.4) {
    q -= 0.1;
    blob = await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!), "image/jpeg", q));
  }
  return blob;
}

export const makeThumb = (file: Blob) => compressImage(file, 320, 0.6);
