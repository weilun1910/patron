"use client";

/**
 * Edit details, at the top of a student's own pages (src/app/student/[id]/layout.tsx): the small button and the panel
 * it opens. The panel changes the name, email, class year and major, adds, changes or removes the photo, and at the
 * bottom, set apart, deletes the profile.
 *
 * A photo is made small here before it is sent: the middle square of the picture, drawn at 256 px on a canvas and sent
 * as WebP (or JPEG where the browser can't make WebP). The server still checks the type and the size
 * (src/server/student-details.ts). The details use the same rules as the server (src/core/student-details.ts).
 *
 * Only the layout renders this, for the student's own real profile. A sample never gets it.
 */
import { useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { deleteStudentAction, removeStudentPhotoAction, setStudentPhotoAction, updateStudentAction } from "@/app/actions";
import { CLASS_YEARS, cleanDetails, detailsProblems, type DetailsProblem } from "@/core/student-details";
import { PHOTO_ACCEPT, PHOTO_PICK_MAX_BYTES, PHOTO_SIZE, PHOTO_TYPES } from "@/core/photo-keys";
import { Avatar } from "../faces";
import { IconPen, IconTrash, IconUpload } from "../icons";
import { forgetLastStudent, studentsChanged } from "../top-bar";
import { Button, Field, TextInput, cx } from "../ui";
import { Drawer, ErrorNote, Segmented, arrive, fade, useAct } from "../ui-client";
import { classLabel } from "@/core/anon";
import { YaleMajorList } from "./yale-majors";

export interface EditableStudent {
  id: string;
  name: string;
  email: string;
  classYear: number;
  major: string;
  photo: string | null;
}

/** What Next's `redirect()` rejects an action call with (its `isRedirectError`, which isn't a public export). */
function isRedirect(e: unknown): boolean {
  return typeof e === "object" && e !== null && "digest" in e && typeof e.digest === "string" && e.digest.startsWith("NEXT_REDIRECT");
}

const same = (a: string, b: string) => a.trim().replace(/\s+/g, " ") === b.trim().replace(/\s+/g, " ");

/** The middle square of a picture at PHOTO_SIZE, as WebP, or JPEG where the browser can't encode WebP. */
async function squarePhoto(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  try {
    const side = Math.min(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = PHOTO_SIZE;
    canvas.height = PHOTO_SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no canvas");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, PHOTO_SIZE, PHOTO_SIZE);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, PHOTO_SIZE, PHOTO_SIZE);
    const encode = (type: string, quality: number) => new Promise<Blob | null>((done) => canvas.toBlob(done, type, quality));
    const webp = await encode("image/webp", 0.86);
    if (webp?.type === "image/webp") return webp;
    const jpeg = await encode("image/jpeg", 0.88);
    if (!jpeg) throw new Error("no encoder");
    return jpeg;
  } finally {
    bitmap.close();
  }
}

export function EditDetails({ student, canDelete }: { student: EditableStudent; canDelete: boolean }) {
  const [open, setOpen] = useState(false);
  // A new key each time it opens, so the form starts from what is saved, and stays put while the panel slides away.
  const [round, setRound] = useState(0);
  return (
    <>
      <Button
        variant="quiet"
        size="sm"
        aria-haspopup="dialog"
        onClick={() => {
          setRound((n) => n + 1);
          setOpen(true);
        }}
      >
        <IconPen className="size-3.5" />
        Edit details
      </Button>
      <Drawer open={open} onClose={() => setOpen(false)} title="Your details" width={420}>
        <Panel key={round} student={student} canDelete={canDelete} onDone={() => setOpen(false)} />
      </Drawer>
    </>
  );
}

function Panel({ student, canDelete, onDone }: { student: EditableStudent; canDelete: boolean; onDone: () => void }) {
  const [name, setName] = useState(student.name);
  const [email] = useState(student.email);
  const [year, setYear] = useState(String(student.classYear));
  const [major, setMajor] = useState(student.major);
  const [tried, setTried] = useState(false);
  const [save, saving, saveError] = useAct();

  const value = cleanDetails({ name, email, classYear: year, major });
  const problems: DetailsProblem = tried ? detailsProblems(value, student.classYear) : {};
  const changed = value.name !== student.name || value.email !== student.email || value.classYear !== student.classYear || value.major !== student.major;
  const years = [...new Set<number>([...CLASS_YEARS, student.classYear])].sort().map((y) => ({ value: String(y), label: `${y} (${classLabel(y)})` }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (Object.keys(detailsProblems(value, student.classYear)).length) return;
    if (!changed) return onDone();
    save(
      () => updateStudentAction(student.id, value),
      () => {
        studentsChanged();
        onDone();
      },
    );
  };

  return (
    <div className="space-y-6">
      <PhotoRow student={student} name={value.name || student.name} />

      <form onSubmit={submit} noValidate className="space-y-4">
        <Field label="Full name">
          <TextInput value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" aria-invalid={!!problems.name} className={cx(problems.name && "border-rust")} />
          <FieldProblem>{problems.name}</FieldProblem>
        </Field>
        <Field label="Yale email" hint="Your verified sign-in email">
          <TextInput type="email" value={email} readOnly autoComplete="email" aria-invalid={!!problems.email} className={cx(problems.email && "border-rust")} />
          <FieldProblem>{problems.email}</FieldProblem>
        </Field>
        <div>
          <p className="text-small font-medium text-ink">Class year</p>
          <div className="mt-1.5">
            <Segmented value={year} onChange={setYear} options={years} size="sm" label="Class year" />
          </div>
          <FieldProblem>{problems.classYear}</FieldProblem>
        </div>
        <Field label="Major">
          <TextInput value={major} onChange={(e) => setMajor(e.target.value)} list="yale-majors-edit" autoComplete="off" aria-invalid={!!problems.major} className={cx(problems.major && "border-rust")} />
          <YaleMajorList id="yale-majors-edit" />
          <FieldProblem>{problems.major}</FieldProblem>
        </Field>
        <div className="flex items-center gap-1.5 pt-1">
          <Button type="submit" variant="primary" size="sm" disabled={saving}>
            {saving ? "Saving" : "Save details"}
          </Button>
          <Button type="button" variant="quiet" size="sm" onClick={onDone}>
            Cancel
          </Button>
        </div>
        <ErrorNote>{saveError}</ErrorNote>
      </form>

      {canDelete ? <DeleteProfile student={student} /> : null}
    </div>
  );
}

function PhotoRow({ student, name }: { student: EditableStudent; name: string }) {
  const input = useRef<HTMLInputElement>(null);
  // What the panel shows until the page catches up: the new photo, or none once removed.
  const [shown, setShown] = useState<string | null | undefined>(undefined);
  const [problem, setProblem] = useState<string | null>(null);
  const [shrinking, setShrinking] = useState(false);
  const [act, pending, error] = useAct();
  const photo = shown === undefined ? student.photo : shown;
  const busy = pending || shrinking;

  const pick = async (file: File | undefined) => {
    if (input.current) input.current.value = "";
    if (!file) return;
    setProblem(null);
    if (!(Object.values(PHOTO_TYPES) as string[]).includes(file.type)) return setProblem("Use a JPEG, PNG or WebP photo.");
    if (file.size > PHOTO_PICK_MAX_BYTES) return setProblem(`That photo is over ${PHOTO_PICK_MAX_BYTES / (1024 * 1024)} MB. Try a smaller one.`);
    let blob: Blob;
    setShrinking(true);
    try {
      blob = await squarePhoto(file);
    } catch {
      return setProblem("Patron couldn’t open that photo. Try another one.");
    } finally {
      setShrinking(false);
    }
    const form = new FormData();
    form.set("photo", blob, blob.type === "image/webp" ? "photo.webp" : "photo.jpg");
    act(
      () => setStudentPhotoAction(student.id, form),
      (r) => {
        setShown(r.photo);
        studentsChanged();
      },
    );
  };

  const remove = () => {
    setProblem(null);
    act(
      () => removeStudentPhotoAction(student.id),
      () => {
        setShown(null);
        studentsChanged();
      },
    );
  };

  return (
    <div>
      <div className="flex items-center gap-4">
        <Avatar name={name} photo={photo} size={64} />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => input.current?.click()}>
              <IconUpload className="size-3.5" />
              {busy ? "Saving photo" : photo ? "Change photo" : "Add a photo"}
            </Button>
            {photo ? (
              <Button type="button" variant="quiet" size="sm" disabled={busy} onClick={remove}>
                Remove
              </Button>
            ) : null}
          </div>
          <p className="mt-1.5 text-label text-ink-3">Startups see it only after you approve an intro.</p>
        </div>
      </div>
      <input ref={input} type="file" accept={PHOTO_ACCEPT} tabIndex={-1} aria-hidden className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
      <ErrorNote>{problem ?? error}</ErrorNote>
    </div>
  );
}

function DeleteProfile({ student }: { student: EditableStudent }) {
  const [asking, setAsking] = useState(false);
  const [typed, setTyped] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = same(typed, student.name);

  // When it works, the action sends the browser to /student, and this page goes with it, so `pending` stays.
  const remove = async () => {
    setPending(true);
    setError(null);
    try {
      await deleteStudentAction(student.id, typed);
      forgetLastStudent(student.id);
    } catch (e) {
      if (isRedirect(e)) return forgetLastStudent(student.id);
      setError(e instanceof Error ? e.message : "Something went wrong. Try again.");
      setPending(false);
    }
  };

  return (
    <section className="border-t border-hairline pt-5">
      {asking ? null : (
        <Button type="button" variant="danger" size="sm" className="-ml-3" onClick={() => setAsking(true)}>
          <IconTrash className="size-3.5" />
          Delete my profile
        </Button>
      )}
      <AnimatePresence initial={false}>
        {asking ? (
          <motion.div key="confirm" className="overflow-hidden" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0, transition: fade }} transition={arrive}>
            <p className="text-small text-ink">This deletes your profile, your sources and your photo for good. Startups you had intros with will see that you left.</p>
            <Field label="Type your name to confirm" className="mt-3">
              <TextInput value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={student.name} autoComplete="off" spellCheck={false} />
            </Field>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <Button type="button" variant="danger" size="sm" disabled={!ready || pending} onClick={remove}>
                {pending ? "Deleting" : "Delete for good"}
              </Button>
              <Button
                type="button"
                variant="quiet"
                size="sm"
                disabled={pending}
                onClick={() => {
                  setAsking(false);
                  setTyped("");
                  setError(null);
                }}
              >
                Keep my profile
              </Button>
            </div>
            <ErrorNote>{error}</ErrorNote>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </section>
  );
}

function FieldProblem({ children }: { children?: string }) {
  if (!children) return null;
  return <span className="mt-1.5 block text-label text-rust">{children}</span>;
}
