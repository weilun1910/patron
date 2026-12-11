/**
 * Patron's icon set. Drawn for Patron with GPT Astra, on a 24 by 24 grid in one 1.6 stroke, so the icons sit
 * with the type and the logo. Every icon takes its colour from the text around it (currentColor) and its size from
 * a class, for example `size-3.5` next to small text or `size-4` next to body text.
 *
 * Decorative by default (aria-hidden). Pass `label` when the icon is the only thing saying what something is.
 * The source drawings and the contact sheet are in tmp/icons/. 
 */
import type { ReactNode } from "react";

export interface IconProps {
  className?: string;
  /** Read out by screen readers. Leave it off when a visible word next to the icon already says the same. */
  label?: string;
  /** Overrides the set's stroke, for the rare place that needs a heavier mark, like a check inside a small filled circle. */
  strokeWidth?: number;
}

export type IconComponent = (props: IconProps) => ReactNode;

function icon(name: string, body: ReactNode, own?: { strokeWidth?: number; linecap?: "round" | "square" | "butt"; linejoin?: "round" | "miter" | "bevel" }): IconComponent {
  function Icon({ className = "size-4", label, strokeWidth }: IconProps) {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth ?? own?.strokeWidth ?? 1.6}
        strokeLinecap={own?.linecap ?? "round"}
        strokeLinejoin={own?.linejoin ?? "round"}
        className={className ? `shrink-0 ${className}` : "shrink-0"}
        data-icon={name}
        {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
      >
        {body}
      </svg>
    );
  }
  Icon.displayName = `Icon(${name})`;
  return Icon;
}

/** Leads into a workspace or the next page. */
export const IconArrowRight = icon("arrow-right", <path d="M4 12h16m-6-6 6 6-6 6" />);

/** Back to the parent list. */
export const IconArrowLeft = icon("arrow-left", <path d="M20 12H4m6-6-6 6 6 6" />);

/** A link that opens outside Patron. */
export const IconArrowUpRight = icon("arrow-up-right", <path d="M5.75 18.25 18.25 5.75m-10 0h10v10" />);

/** A row or link that opens. */
export const IconChevronRight = icon("chevron-right", <path d="m9 5.75 6.25 6.25L9 18.25" />);

/** Opens a list to switch between, like Viewing as. */
export const IconChevronsUpDown = icon("chevrons-up-down", <path d="m7.5 8.75 4.5-4.5 4.5 4.5m-9 6.5 4.5 4.5 4.5-4.5" />);

/** Adds something new. */
export const IconPlus = icon("plus", <path d="M5 12h14M12 5v14" />);

/** Takes something off. */
export const IconMinus = icon("minus", <path d="M5 12h14" />);

/** Closes a panel or removes one tag. */
export const IconClose = icon("close", <path d="m6.25 6.25 11.5 11.5m0-11.5-11.5 11.5" />);

/** Done, chosen, approved, or read by Patron. */
export const IconCheck = icon("check", <path d="m3.75 12.25 5.4 5.4 11.1-11.1" />);

/** Removes an item for good. */
export const IconTrash = icon("trash", <>
    <path d="M4 7.25h16M9 7.25v-1.6a1.75 1.75 0 0 1 1.75-1.75h2.5A1.75 1.75 0 0 1 15 5.65v1.6" />
    <path d="m6 7.25.85 11.15a1.9 1.9 0 0 0 1.9 1.75h6.5a1.9 1.9 0 0 0 1.9-1.75L18 7.25M12 11v5.5" />
  </>);

/** Reads again or checks for changes. */
export const IconRefresh = icon("refresh", <>
    <path d="M4.8 9.5a7.55 7.55 0 0 1 12.55-3l2.55 2.6m0-4.8v4.8h-4.8" />
    <path d="M19.2 14.5a7.55 7.55 0 0 1-12.55 3L4.1 14.9m0 4.8v-4.8h4.8" />
  </>);

/** Chooses a file to upload. */
export const IconUpload = icon("upload", <>
    <path d="M12 15V3.75m-4.6 4.6 4.6-4.6 4.6 4.6" />
    <path d="M4.3 14.65v3.5a2 2 0 0 0 2 2h11.4a2 2 0 0 0 2-2v-3.5" />
  </>);

/** Something went wrong or needs attention. */
export const IconAlert = icon("alert", <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.65v5" />
    <circle cx="12" cy="16.25" r="0.95" fill="currentColor" stroke="none" />
  </>);

/** Hidden until the student says yes. */
export const IconLock = icon("lock", <>
    <path d="M7.65 10.35v-2.5a4.35 4.35 0 0 1 8.7 0v2.5" />
    <rect x="4.65" y="10.35" width="14.7" height="10.05" rx="2.3" />
  </>);

/** Kept out of sight, from matching or from a startup. */
export const IconEyeOff = icon("eye-off", <>
    <path d="M9.9 6.65a9 9 0 0 1 2.1-.25c4.1 0 7.3 2.75 9 5.6a14.4 14.4 0 0 1-2.4 2.95" />
    <path d="M6.55 8.05A14.4 14.4 0 0 0 3 12c1.7 2.85 4.9 5.6 9 5.6a10 10 0 0 0 4.55-1.1" />
    <path d="M9.9 9.9a2.97 2.97 0 0 0 4.2 4.2M4.15 4.15l15.7 15.7" />
  </>);

/** A startup whose work email domain was checked. */
export const IconVerified = icon("verified", <>
    <path d="M12 3.25c2.1 1.6 4.85 2.45 7.5 2.75v5.05c0 4.35-2.65 7.8-7.5 10.05-4.85-2.25-7.5-5.7-7.5-10.05V6c2.65-.3 5.4-1.15 7.5-2.75Z" />
    <path d="m8.7 11.8 2.2 2.25 4.55-4.6" />
  </>);

/** Waiting on someone to answer. */
export const IconClock = icon("clock", <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7v5.25l3.6 2.15" />
  </>);

/** A point Patron couldn't confirm from the work. */
export const IconDashedCircle = icon("dashed-circle", <path d="M9.80 3.79a8.5 8.5 0 0 1 4.40 0.00 M18.01 5.99a8.5 8.5 0 0 1 2.20 3.81 M20.21 14.20a8.5 8.5 0 0 1 -2.20 3.81 M14.20 20.21a8.5 8.5 0 0 1 -4.40 0.00 M5.99 18.01a8.5 8.5 0 0 1 -2.20 -3.81 M3.79 9.80a8.5 8.5 0 0 1 2.20 -3.81" />);

/** One person, like a name or a profile. */
export const IconPerson = icon("person", <>
    <circle cx="12" cy="7.55" r="3.6" />
    <path d="M4.95 19.8c0-4.15 2.8-6.55 7.05-6.55s7.05 2.4 7.05 6.55" />
  </>);

/** A few people, like a shortlist. */
export const IconPeople = icon("people", <>
    <circle cx="8.8" cy="7.85" r="3.05" />
    <circle cx="17.45" cy="9" r="2.35" />
    <path d="M3.05 18.9c0-3.55 2.25-5.8 5.75-5.8s5.75 2.25 5.75 5.8m1.8-5.35c2.85-.2 4.55 1.8 4.6 4.8" />
  </>);

/** An email address or writing an email. */
export const IconMail = icon("mail", <>
    <rect x="3.5" y="5.65" width="17" height="12.7" rx="2" />
    <path d="m4.1 6.5 6.7 5.45c.75.6 1.65.6 2.4 0l6.7-5.45" />
  </>);

/** Something only its owner can see. The same eye as IconEyeOff, without the slash. */
export const IconEye = icon("eye", <>
    <path d="M3 12a14.4 14.4 0 0 1 3.55-3.95c1.05-.76 2.15-1.12 3.35-1.4a9 9 0 0 1 2.1-.25c4.1 0 7.3 2.75 9 5.6a14.4 14.4 0 0 1-2.4 2.95c-.64.6-1.31 1.17-2.05 1.55A10 10 0 0 1 12 17.6c-4.1 0-7.3-2.75-9-5.6Z" />
    <circle cx="12" cy="12" r="2.97" />
  </>);

/** An edit link: the one thing that lets someone change their own profile or startup. */
export const IconKey = icon("key", <>
    <path d="M11.05 9.65a4.95 4.95 0 1 1 4.15 3.3l-3.8 3.8H8.6v2.8l-1.1 1.1H3.75V17Z" />
    <circle cx="16.45" cy="7.55" r="1" fill="currentColor" stroke="none" />
  </>);

/** The university career office. */
export const IconLandmark = icon("landmark", <>
    <path d="M3.7 9.65 12 4.35l8.3 5.3Z" />
    <path d="M6.5 9.65v10m5.5-10v10m5.5-10v10M3.7 19.65h16.6" />
  </>);

/** A company or organisation name. */
export const IconBuilding = icon("building", <>
    <path d="M5 20V5.8a2 2 0 0 1 2-2h6.7a2 2 0 0 1 2 2V20m0-10.5h2.6a1.7 1.7 0 0 1 1.7 1.7V20M3.5 20h17.1" />
    <path d="M8.8 8h3.1m-3.1 4h3.1M10.35 16v4" />
  </>);

/** A link to someone's work. */
export const IconLink = icon("link", <>
    <path d="M9.15 7.55h-1.6a4.45 4.45 0 0 0 0 8.9h1.6m5.7-8.9h1.6a4.45 4.45 0 0 1 0 8.9h-1.6" />
    <path d="M7.85 12h8.3" />
  </>);

/** Where a role is based. */
export const IconMapPin = icon("map-pin", <>
    <path d="M18.85 10.4c0 4.55-4.8 9.05-6.85 10.45-2.05-1.4-6.85-5.9-6.85-10.45a6.85 6.85 0 1 1 13.7 0Z" />
    <circle cx="12" cy="10.1" r="2.15" />
  </>);

/** A job or work experience. */
export const IconBriefcase = icon("briefcase", <>
    <rect x="3.6" y="7.6" width="16.8" height="12" rx="2" />
    <path d="M8.75 7.6V5.8a1.8 1.8 0 0 1 1.8-1.8h2.9a1.8 1.8 0 0 1 1.8 1.8v1.8" />
    <path d="M3.8 12c4.8 2 11.6 2 16.4 0" />
  </>);

/** The fee a startup pays when it hires. */
export const IconCoin = icon("coin", <>
    <rect x="2.5" y="6.25" width="19" height="11.5" rx="1.8" />
    <circle cx="12" cy="12" r="2.65" />
    <path d="M6 10.2v1.6m12 .4v1.6" />
  </>);

/** A role turned into requirements. */
export const IconChecklist = icon("checklist", <path d="m3.85 7.65 2 2.05 3.6-3.95m-5.6 10.1 2 2.05 3.6-3.95M13.2 7.95h6.95m-6.95 8.2h6.95" />);

/** The exact words Patron found. */
export const IconQuote = icon("quote", <>
    <path fill="currentColor" stroke="none" d="M10.15 5.95c.35-.2.7.25.4.55-1.95 1.8-3.2 3.65-3.45 5.7 1.9-.35 3.4.9 3.4 2.65 0 1.65-1.25 2.95-2.95 2.95-1.85 0-3.1-1.5-3.1-3.7 0-3.55 2.15-6.55 5.7-8.15Z" />
    <path fill="currentColor" stroke="none" d="M19.15 5.95c.35-.2.7.25.4.55-1.95 1.8-3.2 3.65-3.45 5.7 1.9-.35 3.4.9 3.4 2.65 0 1.65-1.25 2.95-2.95 2.95-1.85 0-3.1-1.5-3.1-3.7 0-3.55 2.15-6.55 5.7-8.15Z" />
  </>);

/** Both sides have to fit, the student and the startup. */
export const IconBothSides = icon("both-sides", <>
    <path d="M4.3 8.2h15.4m-3.9-3.9 3.9 3.9-3.9 3.9" />
    <path d="M19.7 15.8H4.3m3.9 3.9-3.9-3.9 3.9-3.9" />
  </>);

/** A suggestion for the student. */
export const IconLightbulb = icon("lightbulb", <>
    <path d="M9.1 17.25c0-3.35-3.95-4.4-3.95-8.15a6.85 6.1 0 0 1 13.7 0c0 3.75-3.95 4.8-3.95 8.15Z" />
    <path d="M9.75 20.8h4.5" />
  </>);

/** A code repository. */
export const IconRepo = icon("repo", <>
    <circle cx="6.9" cy="5.8" r="2.25" />
    <circle cx="6.9" cy="18.2" r="2.25" />
    <circle cx="17.1" cy="7.15" r="2.25" />
    <path d="M6.9 8.05v7.9m10.2-6.55c0 3.7-3.05 5.2-6.7 5.2-1.5 0-2.65.45-3.2 1.4" />
  </>);

/** A web page or live site. */
export const IconGlobe = icon("globe", <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 3.5c-4.5 4.45-4.5 12.55 0 17 4.5-4.45 4.5-12.55 0-17ZM3.5 12h17" />
  </>);

/** An uploaded document. */
export const IconDocument = icon("document", <>
    <path d="M7.25 3.5h6.4l5.1 5.1V18.5a2 2 0 0 1-2 2h-9.5a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2Z" />
    <path d="M13 3.65V8a1.25 1.25 0 0 0 1.25 1.25h4.3M8.8 13h6.4m-6.4 3.6h4.45" />
  </>);

/** Writing, or something the student described in their own words. */
export const IconPen = icon("pen", <>
    <path d="m4.15 19.85 2.6-10.1 6.3-3.6 4.8 4.8-3.6 6.3Z" />
    <path d="m13.05 6.15 2-2a1.45 1.45 0 0 1 2.05 0l2.75 2.75a1.45 1.45 0 0 1 0 2.05l-2 2M4.15 19.85l6.25-6.25" />
  </>);

/** A project, in any field. */
export const IconFolder = icon("folder", <path d="M3.25 7a2 2 0 0 1 2-2h4l2.5 2.7h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5.25a2 2 0 0 1-2-2Z" />);

/** Coursework. */
export const IconBook = icon("book", <>
    <path d="M12 6.7C9.7 4.8 6.7 4.65 3.5 5.15v12.8c3.2-.5 6.2-.35 8.5 1.55 2.3-1.9 5.3-2.05 8.5-1.55V5.15c-3.2-.5-6.2-.35-8.5 1.55Z" />
    <path d="M12 6.7v12.8" />
  </>);

/** A bundle of sample material. */
export const IconLayers = icon("layers", <path d="m12 3.65 8.55 4.7L12 13.05l-8.55-4.7ZM3.45 12.3l8.55 4.7 8.55-4.7m-17.1 3.95 8.55 4.7 8.55-4.7" />);

/* Drawn by hand for the run player, in the set's grid and stroke. */

/** Play: a triangle with softened corners. */
export const IconPlay = icon("play", <path d="M8 5.6v12.8c0 .8.86 1.28 1.53.86l10.2-6.4a1 1 0 0 0 0-1.72L9.53 4.74C8.86 4.32 8 4.8 8 5.6Z" />);

/** Pause: two bars. */
export const IconPause = icon("pause", <path d="M8.75 5.5v13m6.5-13v13" />);

/** Full screen: four corners pointing out. */
export const IconExpand = icon("expand", <path d="M4.75 9.25v-4.5h4.5m5.5 0h4.5v4.5m0 5.5v4.5h-4.5m-5.5 0h-4.5v-4.5" />);

/** Leave full screen: four corners pointing in. */
export const IconShrink = icon("shrink", <path d="M9.25 4.75v4.5h-4.5m14.5 0h-4.5v-4.5m0 14.5v-4.5h4.5m-14.5 0h4.5v4.5" />);

export const IconInfo = icon("info", <>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="8" r="1" fill="currentColor" stroke="none" />
    <path d="M12 11.5v5" />
  </>);
