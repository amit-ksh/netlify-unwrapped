import { useState } from "react";

const PLACEHOLDERS = [
  "repeating-linear-gradient(45deg, #e3efe7 0 10px, #f3f9f5 10px 20px)",
  "radial-gradient(circle, #f4c9d0 0 3px, transparent 3.6px) 0 0 / 18px 18px, #fbe9ec",
  "repeating-linear-gradient(90deg, #fbf0d6 0 12px, #fff8e6 12px 24px)",
];

/** The product photo, or a patterned paper placeholder when there is none (or it fails to load). */
export function ItemImage({ src, index = 0, className = "" }: { src: string | null; index?: number; className?: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = src && failedSrc !== src;
  return showImage ? (
    <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailedSrc(src)} className={`object-cover ${className}`} />
  ) : (
    <div className={`grid place-items-center text-4xl ${className}`} style={{ background: PLACEHOLDERS[index % PLACEHOLDERS.length] }} aria-hidden="true">
      🎁
    </div>
  );
}
