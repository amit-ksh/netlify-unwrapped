export function RibbonDivider({ className }: { className?: string }) {
  return (
    <div className={`uw-ribbon-divider ${className ?? ""}`} role="separator">
      <svg viewBox="0 0 36 24" aria-hidden="true">
        <path d="M18 14C10 14 3 12 3 6.5 3 2 9 1 13 5c2 2 4 5 5 9Z" fill="currentColor" />
        <path d="M18 14c8 0 15-2 15-7.5C33 2 27 1 23 5c-2 2-4 5-5 9Z" fill="currentColor" opacity="0.85" />
        <path d="M18 14c-3 3-6 6-8 9M18 14c3 3 6 6 8 9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" fill="none" />
        <circle cx="18" cy="13" r="3.2" fill="#8f1d31" />
      </svg>
    </div>
  );
}
