# Patron - design guide for the code

The [Mineral Paper frame](https://www.figma.com/design/IhPwYV5PJPMJDdyG6nArpn/Matching-System?node-id=70-258) in Matching System sets the colours for the pilot, dashboards and walkthrough. The original Blue and Copper and Film Light frames are available for comparison. The app keeps Mallory and Yale 2024 or YaleNew, with the fallbacks listed below. Use JetBrains Mono for raw data.

## The look

Use dark ink on cool paper (`#f1f4f5`). Keep the logo Yale Blue and use copper to show which tab is open. Minimal and grown-up. No gradients, no glow, no frosted glass, no emoji, no cartoon shapes.

Inner pages use "the mix", which Felix chose on 9 Dec 2026. A page opens on the dark ground with its title in white. A paper sheet comes up over it with a round corner. On the paper, the things you can act on are raised cards. The film at the top of the demo has a dark of its own, a warm charcoal, and "The film" below says why.

There are two kinds of page, and the first thing to decide is which one you are building. A page that tells a story (the home page, the privacy page) is grand: each section is its own place with its own ground, a heading large enough to own it and big serif numerals. A page someone works in (everything a student, a founder or the career office opens to get something done) is a tool: a short night header that names where you are, and then a dense working page on the first screen. "Tool pages" below is the rule for those, and most inner pages are tools.

- **Colour** (Tailwind names from `src/app/globals.css`): `paper` is the page, `floor` a step below it, `surface` flat cards, `raised` raised cards, inputs and floating panels, `sunken` wells and hover. `hairline` borders, `line` stronger borders. `ink`, `ink-2`, `ink-3`, `ink-4` for text from strongest to faintest.
- **Night** (`bg-night`, `#18232d`) is the dark ground of every dashboard and inner page. The story page at `/demo` has its own film and Mineral Paper colours, described below. Put the class `night` on a dark block and the ink, border and surface tokens re-point to their light-on-dark values, so the same classes work inside it. `day` puts them back for something that stays lit on the dark: a menu, a drawer, a sample screen. Text on an ink fill uses `on-ink` (`text-on-ink`) and text on a moss fill uses `on-moss`. Both turn dark on night, where those fills are the light ones. Don't write `text-paper` or `text-white` for them.
- Use **mineral blue** (`ember`, `#446785`) for links and focus rings. A switch uses it when on and goes back to `line` when off. Use `ember-soft` (`#e1eaf1`) behind the selected name in a menu. The darker `ember-ink` (`#2f4e69`) keeps the words on that background easy to read.
- **Copper** (`copper`, `#974919`) marks the active tab and the current step in the demo. On a dark background it turns apricot (`#ffb875`). Use `copper-soft` (`#f7eadd`) behind a quote and `copper-ink` (`#7a3a12`) for emphasis on that tint.
- The sign-in page gives each role a white card with a copper icon and a charcoal label. Hovering or focusing on a role adds a light copper tint. A graphite panel beside the three choices opens the demo without signing in. It moves below the choices on a phone.
- **Moss** means a student's yes, or evidence Patron read itself. Don't spend it on a status every row shares. If every startup in a list is verified, say so once for the list and mark only the one that isn't. **Slate** means an uploaded document. A **dashed grey outline** means self-described. **Rust** means decline, remove or an error.
- **Shape**: cards `rounded-card` (12), controls `rounded-control` (8), buttons and chips are pills, and the sheet's corner is `rounded-t-sheet` (28).
- The **primary button** uses dark ink (`ink`, `#192634`). Keep it to one per screen. On night the pill turns light with dark type. Sign-in and confirmation use the copper `signIn` button. Everything else is `secondary` (outlined) or `quiet`. `approve` (moss) is only for a student saying yes. `danger` (rust text) is for remove and decline.

## Type

Mallory is the preferred sans serif. Arial is the fallback when Mallory is unavailable. JetBrains Mono (`font-mono`) is used for raw data like file paths.

Yale 2024 or YaleNew (`font-serif`, weight 400, never italic) is for the page title, section and panel headings, and the numerals of a page that tells a story. They come from the kit (`<Opening>`, `<SectionHeading>`, `<Numeral>`, `<Count>`, and on a tool page `<Strip>`, `<Head>`, `<Panel>` and `<PanelHead>`), so a page never writes `font-serif` itself. Card titles, names in a list, buttons, quotes and the numbers in a stat tile stay in the sans.

| Class | Size / line | On a phone | Used for |
| --- | --- | --- | --- |
| `text-hero` | 60 / 64 | | The home page's headline. Nowhere else. |
| `text-display` | 48 / 54 | 36 / 42 | The title of a page that tells a story, in `<Opening>`. |
| `text-chapter` | 36 / 42 | 30 / 36 | A section's heading on a page that tells a story, in `<SectionHeading>`. A tool page's title in `<Strip>`. |
| `text-numeral-lg` | 88 / 88 | 64 / 64 | Counts on a page that tells a story, in the section they are the point of. Never on a tool page. |
| `text-numeral` | 64 / 64 | 44 / 44 | Counts anywhere else on a page that tells a story. Never on a tool page. |
| `text-title` | 30 / 36 | | On a tool page: the page's title in `<Head>`, the name in a layout's compact `<Opening>`, and the number in a stat tile (sans, semibold). |
| `text-statement` | 24 / 32 | 20 / 28 | The one sentence a card or a section is about, in `<Statement>` (sans). A panel's heading on a tool page, in `<Panel>` and `<PanelHead>` (serif). |
| `text-lead` | 17 / 27 | | The line under a title or a section heading. |
| `text-heading` | 18 / 26 | | A card's title. Sans, semibold. |
| `text-body` | 15 / 23 | | Everything else. |
| `text-small`, `text-label` | 13 / 19, 12 / 16 | | Hints, chips, captions. |

Headers are stronger than hints: a hint is `text-label text-ink-3` or `text-small text-ink-3`, never the same weight and size as the thing it explains. `<Title>` is what pages used before the kit. A page that hasn't moved yet keeps it.

## Surfaces

From the lowest to the highest:

- **Night**: the dark ground. The top bar, a page's opening, and at most one more section on a long page.
- **Floor** (`<Section tone="floor">`): a step below the paper, where a set of raised cards stands. The section right under an opening is paper, because the sheet is paper, so the floor never comes first.
- **Paper** (`<Section>`): where you read.
- **Raised** (`<Raised>`, `<RaisedLink>`): white, with a soft shadow in place of a border. For something you can act on or open: a card in a chooser, a candidate, a role, a source you can switch off, a form. A card that is itself a link rises a little under the pointer (`lift`).
- **Well** (`<Well>`): cut into the card it is in. For something kept and read, not acted on: a quote from someone's work, a file path, a record.
- **Card foot** (`<CardFoot>`): a strip a step below the card, across its bottom edge, for the few facts kept with it, like a stage or a date, or for the one question the card ends on, like "Would you interview them?" under a candidate. It is the last thing in the card.
- **Smoked** (`<Smoked>`): a panel on night. Raised cards don't go on night.
- **Flat card** (`<Card>`, hairline border, no shadow): a note you only read, like "What happens next" or an empty state.
- **Floating** (drawer, popover): `shadow-float`, and always lit, also when opened from the dark.

Choosing between them: if you can act on it or open it, it is raised. If it is quoted or recorded, it is a well inside the card it belongs to. If it is neither, it probably doesn't need a box, so put it on the paper. No raised card inside a raised card, and no well straight on the floor.

## Where the dark goes

- **The top bar** is night on every inner page. It follows the route (`barTone` in `src/components/kit/bar-tone.ts`), so a new page gets it without doing anything. The home page keeps its own bar.
- **The opening** of a page: its title, one line under it, a few facts as chips, and a count or two at most.
- **Once more, at most**, on a long page: `<Section tone="night">` for the one thing the page is about. Not as a footer, and not to break up a list. A short page has none.
- **Not on night**: a form, long reading or a table. Buttons, chips and level bars all work there.
- **Lit on night**: logos and photos, which keep their own colours anywhere without a wrapper, and every menu and drawer.

## The film

The story page at `/demo` (the home page in the rest of this guide) opens on Felix's footage, and the footage is warm. In the original pilot, night was navy. The footage looked like it was sitting in a blue frame, and Felix said the two tints "just clash so much". So the story page has a dark of its own, `--color-film` (`#1a1611`), a warm charcoal. It is the film swatch in the "Patron Blue and Copper / Design guide" frame.

- `--color-film` is set in `src/components/home/home.css` on `html:has(.hv2-page)`. Only the story page has `.hv2-page`, so `/demo/student`, `/demo/startup`, `/demo/ocs` and every signed-in page stay on night.
- The film panel and the ground behind it use this charcoal. Below the film, the two dark bands use graphite. The film hero has a cool tone of its own, and "The film hero's glass" below covers it.
- On the bands below the film, `--hv2-cast` is a blue-black (`#0d151c`). Inside the film hero the cast is `#06080a`.
- The greys for type on the film are paper mixed toward the film, at 90, 80 and 70 percent paper for `ink-2`, `ink-3` and `ink-4`. Each is about as light as the night grey it replaces, and the charcoal is a little darker than night, so no text lost contrast.
- The footage is left as it was. The filter on `.hv2-film-shot` is the grade, and it didn't change. Neither did the film's size or its framing. Only what sits over the footage and around it changed.
- Copper stays apricot (`#ffb875`) on the film and the logo stays Yale Blue. Links and focus rings stay blue, apart from a role door in the film hero, whose focus ring is copper (see below).

### The film hero's glass

This covers the film hero on `/demo`. Felix found saturated blue buttons on the film "too much and too inelegant", and asked for a little blue or copper in the ambiance so the highlighted parts make sense. So the doors stay smoked glass, and the blue is only in small details. The Figma source is the [Patron Film Light demo guide in the Matching System file](https://www.figma.com/design/IhPwYV5PJPMJDdyG6nArpn/Matching-System?node-id=65-383), with the hero at node `65:184` and the role component set at `65:183`.

- The glass is `--hv2-smoke` (`#131820`). It is 52 percent on the two doors, 58 percent on the picture and 48 percent on the top bar while the bar is over the film. A door under the pointer or the keyboard is `#222932` at 60 percent. The blur is the same as before.
- The detail colour is `--hv2-mineral` (`#a9c0d4`), a pale mineral blue. The edge of the picture and the hairline under the bar use it at 20 percent. A door's edge uses it at 34 percent, and at 78 percent on hover and focus.
- A door's person or building icon is mineral. Its arrow is mineral at 70 percent, and at full strength on hover and focus. The small arrows on the links are mineral too. The words stay white.
- A door with keyboard focus also gets a 2px copper outline (`#ffb875`), 2px away from its edge.
- The film's shade keeps its three gradients and takes `#0e131a`. The lift on the blacks is `#1c2633` at 24 percent. The grade on the footage, its brightness, saturation and blur are the same as before.
- The glass casts `#06080a` at 60 percent, and white words on the film cast it at 40 percent. The ivory line inside the top of the glass stays.
- In the four steps, a finished step has a mineral ring at 78 percent and a full mineral icon, and the rail drawn down from it is mineral at 78 percent. A waiting step has a mineral ring at 34 percent and an icon at 70 percent. Only the step lit right now is copper, so the picture ends with copper on the last step alone. With reduced motion it opens that way.
- Below 640px the student stays in frame above the headline. The campus shot stays sharp, with the same crop on the still for reduced motion. The student and hiring links share one row. The short walkthrough, Yale OCS and recorded runs are just below the film on paper. There a finished step is slate and the current step is copper.

### Mineral Paper below the film

The light bands use the same colours as the dashboards in `src/app/globals.css`. The palette includes cool paper (`#f1f4f5`) and mist (`#e7edf1`), with mineral blue links (`#446785`) and copper on the active step. The dark bands and the footer use graphite (`#18232d`). The top bar follows the band underneath it.

To check it, open `/demo` and scroll from the hero to the end. Do it again at phone width, and once more with reduced motion on, where the film holds on its still.

- There is no navy on the page. Look at the top bar over the film, the glass panel, the two doors, both dark bands and the ground under the last one.
- There is no blue strip behind the top bar. The phone bar has the Patron mark and Sign in on one row. It darkens as the headline scrolls under it. In a demo dashboard the role links and the account switch share a second row, even with an intro pending.
- Nothing flashes blue when one scene gives way to the next. The film panel's own ground is the charcoal, so a frame that arrives late shows charcoal.
- The bar takes the tone of the ground under it in the same frame, with no fade on its labels.
- The white headline, the line under it and the three links stay readable over the brightest frames, like the sky in the campus shot.
- `/demo/student`, `/demo/startup` and `/demo/ocs` still open on night.

## The kit

Use these before writing anything new. Do not edit them from a page; add a new component next to your page instead.

- `src/components/kit` (works in server and client components) is the frame of an inner page: `Opening`, `BackLink`, `Section`, `SectionHeading`, `Statement`, `Lead`, `Raised`, `RaisedLink`, `raisedClass`, `CardFoot`, `Well`, `Smoked`, `Numeral`, `Count`, the entrances `Arrive`, `Rule`, `Mark` and `Seen`, and `barTone`. "Building a page" below says when to reach for each.
- `src/components/kit/tool.tsx` (server and client) is the frame of a tool page: `Strip`, `Board`, `Head`, `About`, `Subject`, `Panel`, `PanelHead`, `Stats` and `Tile`. "Tool pages" below says how they fit together.
- `src/components/ui.tsx` (works in server and client components): `Page`, `Card`, `Title`, `Heading`, `Eyebrow`, `Hint`, `Button`, `LinkButton`, `Pill`, `TrustChip`, `TrustDot`, `Redacted`, `LevelBar`, `Field`, `TextInput`, `TextArea`, `SampleTag`, `EmptyState`, `Divider`, `Stat`, and the helpers `cx`, `plural`, `timeAgo`, `stageWord`, `roleTypeWord`.
- `src/components/ui-client.tsx` (client only): `useAct` (run a server action, refresh, expose pending and error), `ErrorNote`, `Toggle`, `Segmented`, `SubNav`, `Drawer`, `Popover`, `Reveal` (a redaction bar that lifts), `TagInput`, `Working`, and the motion presets `settle`, `arrive`, `fade`, `stagger`, `rise`.
- `src/components/faces.tsx` (server and client): `StartupLogo` and `Avatar`, the small mark beside a startup's or a student's name. Use one of the fixed sizes: 20 in a dense line, 28 in a list row, 40 in a card header, 64 in a page's opening. A student's photo is only passed where their name is already shown. `RevealFace` in `src/components/face-reveal.tsx` is the photo behind a dark disc that lifts with the redaction bars.
- `src/components/use-run.ts`: `useRun(runId)` follows a profile build or a match and releases its events at a readable pace.
- `src/components/student/profile-flow.tsx`: the three-column profile view. Pass `readOnly` to show someone's profile without controls.

## Tool pages

A page a student, a founder or the career office works in is a tool. Felix said it twice on 9 Dec 2026, about the career office page ("i want yale OCS layout to be reverted to more of a still beautiful but functional dashboard") and about the profile and startup pages ("looks too much like an about page instead of a beautiful dashboard / utility page"), and then set the level: "not all the way back, but somewhere in between". So a tool page keeps the night header and the paper sheet, and everything grand comes off it. Night openings a screen tall, chapter-size headings with a lead paragraph, large numerals and sections as places are for the home page and other pages that tell a story.

What a tool page is:

- **A night header that names where you are, and no more.** On a page of its own (the choosers, the career office page) it is `<Strip title line aside>`: the title, one line and a short note, about 130px tall. Under a layout (a startup's pages, a student's pages) the layout draws it once for all its pages with `<Opening part="section" navAt="foot">`: the way back in `eyebrow` (`<BackLink>`), the logo or photo and the name, and the tabs at the foot, on the sheet's edge. The startup layout passes `compact`, which sets the logo at 40 and the name at title size.
- **The work starts on the first screen.** Everything on the sheet goes in one `<Board>`. At 1440 by 900 the thing someone opened the page for (the list, the picker and the top of the first reading, the form) is on screen before any scrolling.
- **One header row for the page.** Under a layout, the board starts with `<Head title aside>`: the page's title at title size (this is the page's h1), its chips as children, and its actions at the right. `back` is the link one step up, like "All roles". A page whose first panel already names it, like a startup's Roles tab, skips `<Head>` and gives that panel `as="h1"`.
- **Numbers are stat tiles.** `<Tile title stats>` holds one to three numbers in the sans at title size, each with a label under it. `accent` puts one number in copper. A row of tiles is `grid gap-3` or `gap-4`. `<Stats>` is the same numbers without the card, for the foot of another card. No `<Count>` or `<Numeral>` on a tool page.
- **Sections are panels in a grid.** `<Panel title hint aside>` is a raised card with its heading in the serif at statement size, one line under it, and a count or one action at the right. The words give way first, so the action stays beside the title while there is room. `flush` is for a list or a table that runs to the panel's edges. A part of the board that is not a card, like the shortlist's picker and reading, takes a bare `<PanelHead>` so it is headed the same way. No `<Section>` and no `<SectionHeading>` on a tool page, and never a full-width band per list item.
- **Dense and legible.** Rows are 40 to 48px for one line and about 56px for two. Use two or three columns, a rail of about 340px for facts, and `lg:sticky` for the thing you pick from while you read. On a phone a row of tiles becomes one card of short rows when four tiles would fill the screen.
- **Beautiful through craft.** Raised cards and wells, hairlines, one aligned grid, tabular numerals, one count in copper, good hover and focus, and entrances that run once. A tool page is calm, and it is still made on purpose.

A tool whose tabs are its whole header (admin) draws the strip once, in its layout: `<Strip part="section" title="Admin" nav={<SubNav />}>`. The tabs sit at the strip's foot, under the title, so they never move from page to page. Each page under it is a `<Board>` that starts working straight away. A list page opens with `<About title>`: one small line saying what the list is, with its count or its filters at the right. The active tab already names the page, so the `h1` is for screen readers unless the page isn't a tab, where `show` puts it on the sheet. A page about one student or one startup opens with `<Subject>`: the mark, the name as the `h1`, its tags and facts, what you can do to it at the right, and its counts along the foot as `<Stats>`. Lists are one raised table with column headings from 1280px up and stacked rows below that (`src/components/admin/rows.tsx`).

```tsx
// A page under /startup/[id]. The layout has already drawn the night header and the tabs.
<main>
  <Board>
    <Head back={{ href: `/startup/${id}`, label: "All roles" }} title={role.title} aside={<Button>Search again</Button>}>
      {/* a few facts as chips */}
    </Head>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Tile title="Sent to you" stats={[{ value: 2, label: "Cleared the bar on the work itself", accent: true }]} />
      ...
    </div>
    <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
      <Panel title="Roles" hint="One line that says what the panel shows." aside={<Button>Post a role</Button>} flush>
        ...
      </Panel>
      <Panel title="Your startup">...</Panel>
    </div>
  </Board>
</main>
```

The role page, the startup home and the career office page are the worked examples. On the role page a finished search is `<MatchFunnel look="strip">`, four tiles in a row, and the whole funnel with its dots is one click away behind "How the search went".

## Building a page

This part is for a page that tells a story: one that is read from the top down, like the privacy page. A page someone works in follows "Tool pages" above.

A page is an opening and then a short stack of sections inside one `<main>`. Nothing else sits at the top level, and there is no `<Page>` wrapper around them.

```tsx
<main>
  <Opening title="How Patron handles your data" lead="One line that says what the page is for." />
  <Section>
    <SectionHeading lead="One line that says what this section is for.">What Patron reads</SectionHeading>
    ...
  </Section>
  <Section tone="floor">
    <SectionHeading>What a startup sees</SectionHeading>
    <Raised className="mt-8 p-6">...</Raised>
  </Section>
</main>
```

**How the page opens**

- A page of its own that is read from the top down (the privacy page): `<Opening title lead>` on night. Add `tall` when it is a page someone lands on from the top bar.
- A page someone works in is a tool page, and it opens the way "Tool pages" says: a `<Strip>` when it is a page of its own, and nothing of its own under a layout that has already drawn the header.
- A page under `/startup/[id]` or `/student/[id]`: the layout's opening already shows whose pages these are (the logo or photo, the name, the way back and the tabs at the foot), so the page brings no opening. It starts on the sheet with its own title row.
- `tone="paper"` puts the title on the sheet instead. Keep it for a page with almost nothing to announce. A form still opens on night, with the form in a raised card on the sheet.
- A page that is only one short statement ("That page isn't here", an error, the database notice, an edit link opening) is a `<PlainPage>` from `src/components/kit/plain.tsx`. It has no opening: the statement stands on the sheet a third of the way down, with one line under it and its buttons, and no box.
- A passcode page is a `<PasscodePage>` from `src/components/kit/gate.tsx`: the prompt on night and the one field in a raised card on the sheet.
- The opening holds the title, one `lead` line, a few chips as children, and a count or two in `aside`. Actions go on the sheet, in the first section's `SectionHeading aside`.
- A layout's own notices (the view-only line, the owner's edit link) go in the opening's `notes` slot.

**Sections**

- The first section is paper. After that, two neighbours never share a ground: paper, then floor, then paper. Use the floor for the section that holds the page's set of raised cards.
- Every section starts with a `<SectionHeading>`, and its `lead` is one plain line saying what the section is for. Its `aside` is the section's one action. The one exception is a page that is a single list its opening already names, like a chooser: the list starts the section.
- `tight` is for the first section under a layout's opening and for a short section. `narrow` is a 760 column for a form or for reading.
- Once a page uses the kit, everything in it is inside a `<Section>`. The layout's page column steps aside for a kit page, so loose content would run edge to edge. A page that hasn't moved yet keeps working in the column as it is.

**Headings**

- The page: `<Opening title>` (display).
- A section: `<SectionHeading>` (chapter).
- A card: `<Heading>` or `text-heading font-semibold`, in the sans.
- The one sentence a card is about, like a candidate's headline: `<Statement>`.

**Counts**

- `<Count value label>` is a numeral with what it counts under it. `hint` is a second line, and `note` is a reason when the count needs one.
- `size="lg"` in the section the numbers are the point of, like the search funnel. The default size in an opening's `aside`.
- `rule` stands the numeral on a hairline. Pass each count's share of the largest in its row and the row reads as a narrowing.
- `accent` puts the result in copper. Use it once per screen.
- These are for a page that tells a story. On a tool page a count is a `<Tile>`.
- The search funnel is its own piece, `<MatchFunnel>` in `src/components/startup`. The default, `look="card"`, is the boxed one with a row per step and the dots: the home page's, and the role page's while a search runs. `look="strip"` is a finished search on the role page: four stat tiles in a row, or one card of four short rows on a phone. When a count on a page already has its numeral in a section, leave it out of the opening's `aside`.

**Entrances**

- The kit's headings, leads and numerals already come in. For your own content wrap it in `<Arrive i={n}>`. `i` is its place in the order: the heading is 0, the lead 1, your content from 2. In a grid use `i={2 + index}`, and stop counting at about 6.
- `<Rule>` is a hairline that draws from the left. `<Mark>` draws the copper wash across a kept quote, once on a screen.
- On a role page, use copper for the final count at the top. Further down, highlight the first quote a student has let the founder read. Keep “Waiting for their reply” in blue so it still reads as a status.
- A `<Section>` below the fold holds its entrances until it scrolls into view. A `<Seen>` does the same for a block that isn't a section.
- Don't fade server-rendered content in with `motion` and `initial={{ opacity: 0 }}`. It hides the content until the script has run. `motion` is for things that change state after that.

**Things that trip people up**

- There is no class merging. `className` on a kit piece is for spacing and layout only: never a background, a border, a shadow or a text size. If you need another look, add a variant to the kit.
- A text field (`inputClass`, `<TextInput>`, `<TextArea>`) is its own focus ring: focused, its border turns blue and thickens to 2px, and the page's ring is off for it. Don't add an outline or a ring to one.
- A field with no border of its own, like a requirement line in the role editor, gives the focus ring to the card it is in: `<Raised on={writing}>`, and `focus-visible:outline-none!` on the field. Otherwise the ring is drawn tight around the words.
- A note someone only reads, like "You've changed what you're looking for since this search", is a flat `<Card>` on the paper. A `<Well>` is for inside a raised card.
- The sheet's top edge is drawn once, by the last night block above the paper: the top bar on a page with no opening, a layout's opening for its pages, or the page's own opening. `globals.css` hides the others, so never draw one yourself.
- A layout that wraps its pages in a column marks the column `data-sheet`, which is what lets a kit page run the full width.

**On night**

- Every token has a night value, so `Button`, `Pill`, `TrustChip`, `LevelBar` and `Redacted` need nothing extra there. `raised` is a clear step lighter than `sunken`, so a chosen chip shows on its track.
- `paper` stays light on night. Blue gets lighter too, so use `text-on-ink` on a blue count badge to keep the number legible on either ground.
- Re-point the tokens with `night` and `day` only. A rule that sets them by hand misses any token added later. The film's scope in `home.css` is the one exception. It sits on top of `night` on the story page and re-points only the three greys and the two darks that go on a light fill.

## Motion

Elegant and quick, never decorative.

- **Settle** (`settle`, spring 320/32) for anything that changes state in place: toggles, tabs, the drawer.
- **Arrive** (`arrive`, spring 220/26) for anything entering, with children 40 ms apart (`stagger` + `rise`).
- **Fade** (`fade`, 180 ms) for the rest.
- **Entrances** on an inner page are CSS (`data-arrive`, through the kit's `<Arrive>`). They run once, take about 640 ms on `ease-out-soft` with 80 ms between one thing and the next, and never bounce. The content is in the page from the start, so nothing is hidden before the script runs, and under reduced motion nothing moves at all.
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
- People verify their email with a single-use link and students and startups can set a password (see docs/pilot-sign-in.md), and `src/server/pilot-auth.ts` decides who can open a dashboard or run an action. The top bar's switcher and "Viewing as" picker only apply to the old flows and `/demo`.

## Yale typography and color

The logo stays Yale Blue (#00356b) on every background. Yale 2024 and Mallory are selected when installed on the device. Georgia and Arial are the Yale-recommended fallbacks. For consistent web typography, obtain the appropriate licensed web fonts and add their @font-face declarations to globals.css. Yale’s font download requires university sign-in. See https://yaleidentity.yale.edu/guidelines/websites and https://yaleidentity.yale.edu/assets-and-templates.
