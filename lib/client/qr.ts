"use client";
// Decode a QR code from a strip photo entirely on the phone (jsQR, no network, no AI).
import { parseQrPayload, type QrInfo } from "@/lib/qr";

export interface QrResult extends QrInfo {
  raw: string;
}

async function imageData(blob: Blob, maxEdge: number, crop?: { x: number; y: number; w: number; h: number }) {
  const bmp = await createImageBitmap(blob);
  const sx = crop ? crop.x * bmp.width : 0;
  const sy = crop ? crop.y * bmp.height : 0;
  const sw = crop ? crop.w * bmp.width : bmp.width;
  const sh = crop ? crop.h * bmp.height : bmp.height;
  const scale = Math.min(2, maxEdge / Math.max(sw, sh));
  const c = document.createElement("canvas");
  c.width = Math.round(sw * scale);
  c.height = Math.round(sh * scale);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return ctx.getImageData(0, 0, c.width, c.height);
}

/** Returns null if no readable code. Never throws. Loaded lazily so it costs nothing on other screens. */
export async function decodeQr(blob: Blob): Promise<QrResult | null> {
  try {
    const { default: jsQR } = await import("jsqr");
    // whole photo first, then the centre zoomed in (small codes on strips)
    const attempts = [undefined, { x: 0.2, y: 0.2, w: 0.6, h: 0.6 }];
    for (const crop of attempts) {
      const img = await imageData(blob, 1200, crop);
      const code = jsQR(img.data, img.width, img.height, { inversionAttempts: "attemptBoth" });
      if (code?.data) return { ...parseQrPayload(code.data), raw: code.data };
    }
  } catch {
    /* unsupported browser or bad image: just no QR */
  }
  return null;
}
