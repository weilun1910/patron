/**
 * Student photos: square files of about 256 px in public/people/, keyed by student id. The file names are random, so
 * nothing a founder can see before an intro (an alias, a headline, a card id) leads to a file.
 *
 * A photo goes only where the student's name already shows, so only code that returns the name may call photoOf:
 * - the student's own pages, the student chooser and the student picker (src/app/student, src/lib/directory.ts)
 * - an approved intro, through identityOf in src/intros/intros.ts, the one place a founder's view gets a name
 * - the admin page (src/server/admin.ts)
 * Never the anonymous card, a shortlist before an intro, the career office, the home page or a recording.
 * tests/private/photos.test.ts checks those views and which files import this one.
 *
 * To add a photo: save it as public/people/<random>.jpg (or .webp), add a line here, and credit it in
 * public/people/CREDITS.md.
 */
const PHOTOS: Record<string, string> = {};

/** The student's photo as a path under /people, or null for the monogram. */
export function photoOf(studentId: string): string | null {
  const file = Object.hasOwn(PHOTOS, studentId) ? PHOTOS[studentId] : undefined;
  return file ? `/people/${file}` : null;
}

/** Every photo in the list, for the test that checks the files are there. */
export function photoFiles(): string[] {
  return Object.values(PHOTOS).map((f) => `/people/${f}`);
}
