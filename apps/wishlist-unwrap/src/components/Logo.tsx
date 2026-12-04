export function GiftMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect x="12" y="26" width="40" height="26" rx="4" fill="#1f4d3a" />
      <rect x="9" y="19" width="46" height="11" rx="4" fill="#265c46" />
      <rect x="28" y="19" width="8" height="33" fill="#b3263e" />
      <path d="M32 19c-8 0-14-3-12-8 2-4 9-2 12 8Zm0 0c8 0 14-3 12-8-2-4-9-2-12 8Z" fill="#d9a441" />
    </svg>
  );
}
