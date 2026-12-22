"use client";

/** A dropdown of ready answers that ends in "Other", which opens a text box. The value is always the text itself. */
import { useState } from "react";
import { findOption } from "@/core/same-text";
import { TextArea, inputClass } from "./ui";

const OTHER = "__other";

export function SelectOrOther({ id, options, empty, value, onChange, maxLength, placeholder }: { id: string; options: string[]; empty: string; value: string; onChange: (value: string) => void; maxLength: number; placeholder?: string }) {
  const picked = value ? findOption(options, value) : undefined;
  const [chosen, setOther] = useState(false);
  // Any other text belongs in the box, wherever it came from. `chosen` is for the moment before anything is typed.
  const other = value ? picked === undefined : chosen;
  return (
    <>
      <select
        id={id}
        className={inputClass}
        value={other ? OTHER : (picked ?? "")}
        onChange={(e) => {
          const own = e.target.value === OTHER;
          setOther(own);
          onChange(own ? "" : e.target.value);
        }}
      >
        <option value="">{empty}</option>
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
        <option value={OTHER}>Other</option>
      </select>
      {other ? (
        <div className="mt-2">
          <TextArea autoFocus={!value} aria-label="In your words" value={value} maxLength={maxLength} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
        </div>
      ) : null}
    </>
  );
}
