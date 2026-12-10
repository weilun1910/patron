/**
 * Uploaded student photos: the file names, the types and the size Patron takes. Pure, with no student data, so both the
 * server and the edit form can use it. Which student has which photo is only in the database (students.photo_key), and
 * src/core/photos.ts is the one place that turns that into what shows.
 *
 * A photo's file name is 24 random bytes in base64url plus its type, like "Xk3vN0q...Lw.jpg". Nothing about the student
 * goes into it, so nothing a founder sees before an intro (an alias, a card id, a student id) leads to it. It changes
 * every time the photo does, so an old link stops working once the photo is changed or removed.
 */

/** What the edit form shrinks every photo to before it is sent: a centred square this many pixels wide. */
export const PHOTO_SIZE = 256;

/** The largest photo the server takes. A 256 px square is far smaller; this only stops something sent around the form. */
export const PHOTO_MAX_BYTES = 512 * 1024;

/** The largest file the edit form will open to shrink. Anything bigger is refused before it is read. */
export const PHOTO_PICK_MAX_BYTES = 20 * 1024 * 1024;

export const PHOTO_TYPES = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" } as const;
export type PhotoExt = keyof typeof PHOTO_TYPES;

/** What the file picker offers. */
export const PHOTO_ACCEPT = Object.values(PHOTO_TYPES).join(",");

const KEY = /^[A-Za-z0-9_-]{32}\.(jpg|png|webp)$/;

export function isPhotoKey(key: unknown): key is string {
  return typeof key === "string" && KEY.test(key);
}

/** A new random file name for a photo of this type. */
export function newPhotoKey(ext: PhotoExt): string {
  const bytes = new Uint8Array(24);
  globalThis.crypto.getRandomValues(bytes);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return `${btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}.${ext}`;
}

/** Where a browser asks for the photo. The route checks who is asking before it sends anything (src/app/api/photo). */
export function photoUrl(key: string): string {
  return `/api/photo/${key}`;
}

/** Where the bytes are kept: on disk under the working folder, or at the same path in a private Blob store. */
export function photoPathname(key: string): string {
  if (!isPhotoKey(key)) throw new Error("Not a photo file name.");
  return `data/photos/${key}`;
}

export function photoTypeOfKey(key: string): string {
  return PHOTO_TYPES[key.slice(key.lastIndexOf(".") + 1) as PhotoExt] ?? "application/octet-stream";
}

/**
 * The type of an image from its first bytes, or null when it isn't a JPEG, PNG or WebP. The type the browser claims is
 * never trusted: what the bytes are decides the file's type and the type it is served as.
 */
export function sniffPhoto(bytes: Uint8Array): PhotoExt | null {
  const at = (i: number, ...v: number[]) => v.every((x, j) => bytes[i + j] === x);
  if (bytes.length >= 3 && at(0, 0xff, 0xd8, 0xff)) return "jpg";
  if (bytes.length >= 8 && at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "png";
  if (bytes.length >= 12 && at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "webp";
  return null;
}
