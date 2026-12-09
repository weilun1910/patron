/**
 * A passcode page: the site's own (/enter) and the admin one (/admin/enter).
 *
 * The prompt is the page's opening on night. The one field stands in a raised card on the sheet, lined up under the
 * title. It is a plain form with no script, so it works before anything else has loaded. `next` is where to go
 * afterwards, when the form carries it. `wrong` is the line to show after a passcode that didn't match.
 */
import { Field, buttonClass, inputClass } from "../ui";
import { Arrive, Opening, Raised, Section } from "./index";

export function PasscodePage({ eyebrow, title, lead, note, action, next, wrong, submit }: { eyebrow?: string; title: string; lead: string; note?: string; action: string; next?: string; wrong?: string | null; submit: string }) {
  return (
    <main>
      <Opening tall eyebrow={eyebrow} title={title} lead={lead}>
        {note ? <p className="max-w-[62ch] text-small text-ink-3">{note}</p> : null}
      </Opening>
      <Section>
        <Arrive i={0}>
          <Raised className="max-w-[440px] p-6 sm:p-7">
            <form method="post" action={action} className="space-y-5">
              {next === undefined ? null : <input type="hidden" name="next" value={next} />}
              <Field label="Passcode">
                <input type="password" name="passcode" required autoFocus autoComplete="current-password" className={`${inputClass} h-11`} />
              </Field>
              {wrong ? <p className="text-small text-rust">{wrong}</p> : null}
              <button type="submit" className={buttonClass("primary", "lg")}>
                {submit}
              </button>
            </form>
          </Raised>
        </Arrive>
      </Section>
    </main>
  );
}
