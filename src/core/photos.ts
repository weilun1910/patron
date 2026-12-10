/**
 * Student photos, and the one place that decides which photo shows for a student.
 *
 * Two kinds:
 * - Uploaded: the student added it on their own page (src/components/student/edit-details.tsx). The file name is random
 *   (src/core/photo-keys.ts), kept in students.photo_key, and the bytes are private: /api/photo/<file> sends them only
 *   to someone who may see the student's name. An upload wins over the list below. Removing it leaves "" in the
 *   column, which shows the initials even for a student on the list.
 * - Listed: square files of about 256 px in public/people/, keyed by student id below. The file names are random, so
 *   nothing a founder can see before an intro (an alias, a headline, a card id) leads to a file.
 *
 * A photo goes only where the student's name already shows, so only code that returns the name may call photoOf:
 * - the student's own pages, the student chooser and the student picker (src/app/student, src/lib/directory.ts)
 * - an approved intro, through identityOf in src/intros/intros.ts, the one place a founder's view gets a name
 * - the admin page (src/server/admin.ts)
 * - the photo route itself, which checks the same thing before it sends a file (src/server/student-details.ts)
 * Never the anonymous card, a shortlist before an intro, the career office, the home page or a recording.
 * tests/private/photos.test.ts checks those views and which files import this one.
 *
 * Pass the student (or their row) so an upload counts. A bare id only finds the listed photos.
 *
 * To add a listed photo: save it as public/people/<random>.jpg (or .webp), add a line here, and credit it in
 * public/people/CREDITS.md.
 */
import { isPhotoKey, photoUrl } from "./photo-keys";

// The made-up sample students: each picture is a placeholder photo of a well-known founder, credited in
// public/people/CREDITS.md. Then stu_felix, whose photo is his own and was given by him. Every other real student
// shows their initials until they upload a photo of their own.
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

/** Who a photo belongs to: an id, and the uploaded photo's file name when there is one. */
export interface PhotoOwner {
  id: string;
  photoKey?: string | null;
}

/** The student's photo: /api/photo/<file> for an upload, a path under /people for a listed one, or null for the initials. */
export function photoOf(student: string | PhotoOwner): string | null {
  const id = typeof student === "string" ? student : student.id;
  const key = typeof student === "string" ? null : student.photoKey;
  if (key === "") return null;
  if (isPhotoKey(key)) return photoUrl(key);
  const file = Object.hasOwn(PHOTOS, id) ? PHOTOS[id] : undefined;
  return file ? `/people/${file}` : null;
}

/** Every photo in the list, for the test that checks the files are there. */
export function photoFiles(): string[] {
  return Object.values(PHOTOS).map((f) => `/people/${f}`);
}
