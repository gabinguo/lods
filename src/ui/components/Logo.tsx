/** A CRT screen showing a diff, read through a magnifier: reviewing, like the old days.
 *  The frame follows currentColor; the screen stays dark in both themes so it reads as a screen. */
export function Logo({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className="logo" role="img" aria-label="Review like old days">
      <rect x="1.5" y="3.5" width="29" height="21" rx="3" fill="#161b22" stroke="currentColor" strokeWidth="1.6" />
      <rect x="4.5" y="7" width="10" height="2.4" rx="1.2" fill="#3fb950" />
      <rect x="4.5" y="12.3" width="13" height="2.4" rx="1.2" fill="#f85149" />
      <rect x="4.5" y="17.6" width="7" height="2.4" rx="1.2" fill="#8b949e" />
      <path d="M11 27.5h10M16 24.5v3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      {/* Each magnifier stroke is drawn twice: a screen-coloured underlay keeps it legible over the diff lines. */}
      <circle cx="21" cy="14" r="6.2" fill="none" stroke="#161b22" strokeWidth="4" />
      <circle cx="21" cy="14" r="6.2" fill="none" stroke="#58a6ff" strokeWidth="2" />
      <path d="M25.6 18.6l4 4" stroke="#161b22" strokeWidth="4.5" strokeLinecap="round" />
      <path d="M25.6 18.6l4 4" stroke="#58a6ff" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  )
}
