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
// The made-up sample students: each picture is a placeholder photo of a well-known founder, credited in
// public/people/CREDITS.md. Then stu_felix, whose photo is his own and was given by him. Every other real student
// has no photo and shows their initials.
const PHOTOS: Record<string, string> = {
  stu_felix: "1k0c85hz.jpg",
  "stu_brayden-sterling": "ietr5a09.jpg",
  "stu_celeste-nakamura": "yy61dppg.jpg",
  "stu_daniel-oyelaran": "wv97mvig.jpg",
  "stu_hugo-marchetti": "12ejm0d7.jpg",
  "stu_kai-brennan": "286fi6cf.jpg",
  "stu_lena-fischbach": "fkclr8bu.jpg",
  "stu_margo-ellison": "iwxincq6.jpg",
  "stu_noor-halvorsen": "8jovdxev.jpg",
  "stu_omar-haddad": "1fiw3bxo.jpg",
  "stu_rachel-dunmore": "2ai6k8co.jpg",
  "stu_tobias-wren": "zu7l8wwz.jpg",
};

/** The student's photo as a path under /people, or null for the monogram. */
export function photoOf(studentId: string): string | null {
  const file = Object.hasOwn(PHOTOS, studentId) ? PHOTOS[studentId] : undefined;
  return file ? `/people/${file}` : null;
}

/** Every photo in the list, for the test that checks the files are there. */
export function photoFiles(): string[] {
  return Object.values(PHOTOS).map((f) => `/people/${f}`);
}
