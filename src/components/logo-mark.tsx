/**
 * The Patron mark: a lowercase p cut like a broad-nib pen stroke, white on the ember tile.
 * The same drawing is the favicon and app icon (src/app/icon.png, apple-icon.png, favicon.ico), and the
 * source files are in docs/brand/. Size it with a class, for example `size-6` in the top bar.
 */
export function LogoMark({ className = "size-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={className}>
      <rect width="64" height="64" rx="14" fill="var(--color-ember)" />
      <path
        transform="translate(7.8 7.9) scale(.76)"
        fill="#fff"
        fillRule="evenodd"
        d="M7.8 16.3 14.6 13.8C19.1 15.9 21.8 15.8 26 12.7C31.1 8.9 35.6 6.6 41.1 6.6C50.1 6.6 56 13.6 56 23.4C56 35.7 46.6 45.3 34.4 45.3C29.9 45.3 26.4 44.3 23 42.4L23 51.9Q23 52.7 22.3 53.1L13 58.2Q12.5 58.5 11.9 58.5L11.1 58.5Q10.4 58.5 10.4 57.7L10.4 20.3ZM21.9 28.7C21.5 34.5 25.3 38.3 30.3 37.4C37.5 36.3 43 29.5 43.8 22.5C44.4 16.9 41.9 14 37.4 14.6C30 15.6 22.4 22 21.9 28.7Z"
      />
    </svg>
  );
}
