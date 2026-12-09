# Patron - design guide for the code

The visual source of truth is the Figma file "Matching System" (page "Design guide"). This is the same guide, written for whoever is building a screen.

## The look

Startup-clean, in the family of the YC directory and Granola: a warm paper page, near-black ink, hairline borders, one orange accent, lots of space. Minimal and grown-up. No gradients, no drop shadows on cards, no emoji, no cartoon shapes.

- **Colour** (Tailwind names from `src/app/globals.css`): `paper` page, `surface` cards, `raised` inputs and floating panels, `sunken` wells and hover. `hairline` borders, `line` stronger borders. `ink`, `ink-2`, `ink-3`, `ink-4` for text from strongest to faintest.
- **Ember** (`ember`, `ember-soft`, `ember-ink`) is the brand and the one highlight on a screen. Never a button colour.
- **Moss** means verified or approved. **Slate** means an uploaded document. A **dashed grey outline** means self-described. **Rust** means decline, remove or an error.
- **Type**: Hanken Grotesk for everything. Newsreader (`font-serif`) only for the page title, once per screen, through `<Title>`. JetBrains Mono (`font-mono`) only for raw data like file paths.
- **Sizes**: `text-display`, `text-title`, `text-heading`, `text-body` (default), `text-small`, `text-label`. Headers are stronger than hints: a hint is `text-label text-ink-3` or `text-small text-ink-3`, never the same weight and size as the thing it explains.
- **Shape**: cards `rounded-card` (12), controls `rounded-control` (8), buttons and chips are pills. Cards are flat with a hairline border. Only floating panels (drawer, popover) get `shadow-float`.
- **Buttons**: the primary button is a black pill, and a screen has one. Everything else is `secondary` (outlined) or `quiet`. `approve` (moss) is only for a student saying yes. `danger` (rust text) is for remove and decline.

## The kit

Use these before writing anything new. Do not edit them from a page; add a new component next to your page instead.

- `src/components/ui.tsx` (works in server and client components): `Page`, `Card`, `Title`, `Heading`, `Eyebrow`, `Hint`, `Button`, `LinkButton`, `Pill`, `TrustChip`, `TrustDot`, `Redacted`, `LevelBar`, `Field`, `TextInput`, `TextArea`, `SampleTag`, `EmptyState`, `Divider`, `Stat`, and the helpers `cx`, `plural`, `timeAgo`, `stageWord`, `roleTypeWord`.
- `src/components/ui-client.tsx` (client only): `useAct` (run a server action, refresh, expose pending and error), `ErrorNote`, `Toggle`, `Segmented`, `SubNav`, `Drawer`, `Popover`, `Reveal` (a redaction bar that lifts), `TagInput`, `Working`, and the motion presets `settle`, `arrive`, `fade`, `stagger`, `rise`.
- `src/components/faces.tsx` (server and client): `StartupLogo` and `Avatar`, the small mark beside a startup's or a student's name. Use one of the fixed sizes: 20 in a dense line, 28 in a list row, 40 in a card header, 64 in a page header. A student's photo is only passed where their name is already shown. `RevealFace` in `src/components/face-reveal.tsx` is the photo behind a dark disc that lifts with the redaction bars.
- `src/components/use-run.ts`: `useRun(runId)` follows a profile build or a match and releases its events at a readable pace.
- `src/components/student/profile-flow.tsx`: the three-column profile view. Pass `readOnly` to show someone's profile without controls.

## Motion

Elegant and quick, never decorative.

- **Settle** (`settle`, spring 320/32) for anything that changes state in place: toggles, tabs, the drawer.
- **Arrive** (`arrive`, spring 220/26) for anything entering, with children 40 ms apart (`stagger` + `rise`).
- **Fade** (`fade`, 180 ms) for the rest.
- Nothing loops while idle. The one exception is the `.reading` sweep while Patron is reading something.
- Respect reduced motion (`useReducedMotion` from `motion/react`).
- The four moments that carry the product: reading your work (profile page), hiding a project (links retract), finding people (the pool narrows to a few cards), and the yes (redaction bars lift when a student approves).

## Words

Write the way a sharp, friendly person would say it out loud.

- Plain and specific. "Patron read 9 sources" beats "Your profile has been successfully generated".
- Sentence case everywhere. No capitals for emphasis, no tracked-out uppercase labels.
- Only the plain hyphen `-`. No en dashes, em dashes or middle dots. Separate two things with a comma, a line break or space.
- No hype words (seamless, powerful, unlock, supercharge) and no exclamation marks.
- Never show a match as a percentage. Levels are words: Not shown, Some sign, Solid, Strong.
- Say what happens next on every button: "Request intro", "Publish to startups", "Read my work".
- Icons instead of numbers for things that have no order. Numbers only for real steps.
- Sample data is always marked with `<SampleTag />`.

## What a founder may see

Before a student approves an intro, a founder sees an alias ("Candidate A"), an anonymized headline, reasons, and evidence descriptions. Names, emails, project names and links are shown as `<Redacted />` bars, and the photo as a dark disc. Founder pages only ever use the founder view types in `src/match/views.ts`; never pass a `Student`, `ProfileGraph` or `Candidate` row to a startup page unless the intro is approved and it came from `getRevealedProfile`.

## How pages get data

- Pages are server components. They call the service functions in `src/server/*.ts` directly and pass plain data to client components.
- Writes go through the server actions in `src/app/server-actions.ts`. Client components import them from `src/app/actions.ts` and call them with `useAct`. A server action returns a problem as a value instead of throwing, because a production build hides the message of a thrown error; `actions.ts` turns it back into an error so `useAct` can show it. A new action needs a line in both files.
- `params` is a Promise in this version of Next.js: `const { id } = await params`.
- There is no login. The top bar's switcher and "Viewing as" picker stand in for one.
