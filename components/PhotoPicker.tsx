"use client";
import { useRef } from "react";
import { compressImage, makeThumb } from "@/lib/client/image";
import { Btn } from "./ui";

export interface Photo {
  blob: Blob;
  thumb: Blob;
  url: string;
}

/** Opens the rear camera (or gallery) and returns a compressed photo + thumbnail. */
export function PhotoPicker({ label, onPhoto, variant = "primary", size = "xl" }: { label: string; onPhoto: (p: Photo) => void; variant?: "primary" | "secondary"; size?: "lg" | "xl" }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={ref}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          const [blob, thumb] = await Promise.all([compressImage(f), makeThumb(f)]);
          onPhoto({ blob, thumb, url: URL.createObjectURL(blob) });
        }}
      />
      <Btn size={size} variant={variant} onClick={() => ref.current?.click()}>
        {label}
      </Btn>
    </>
  );
}
