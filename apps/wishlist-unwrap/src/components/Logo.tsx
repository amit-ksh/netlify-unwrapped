export function GiftMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect x="12" y="26" width="40" height="26" rx="4" fill="#b3263e" />
      <rect x="9" y="19" width="46" height="11" rx="4" fill="#c72f49" />
      <rect x="28" y="19" width="8" height="33" fill="#f0c35a" />
      <path d="M32 19c-8 0-14-3-12-8 2-4 9-2 12 8Zm0 0c8 0 14-3 12-8-2-4-9-2-12 8Z" fill="#f0c35a" />
      <path d="M9 22c3-5 8-5 11-3 3-3 8-3 11 0 3-3 9-3 12 0 3-2 8-1 12 3v2H9Z" fill="#fff" />
    </svg>
  );
}
