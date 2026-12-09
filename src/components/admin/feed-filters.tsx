"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { cx, inputClass } from "@/components/ui";

const KIND_LABEL: Array<[string, string]> = [
  ["", "Everything"],
  ["profiles", "New profiles"],
  ["sources", "Sources added"],
  ["builds", "Profile builds"],
  ["startups", "Startups and roles"],
  ["searches", "Searches"],
  ["intros", "Intros"],
  ["feedback", "Founder feedback"],
  ["keys", "Edit keys"],
  ["admin", "What you did"],
];

/** Kind and person filters. Changing one starts again from the newest. */
export function FeedFilters({ kind, who, people }: { kind: string; who: string; people: Array<{ id: string; name: string; kind: "student" | "startup"; removed: boolean }> }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const go = (next: { kind?: string; who?: string }) => {
    const q = new URLSearchParams();
    const k = next.kind ?? kind;
    const w = next.who ?? who;
    if (k) q.set("kind", k);
    if (w) q.set("who", w);
    start(() => router.push(`/admin/activity${q.size ? `?${q}` : ""}`));
  };
  const students = people.filter((p) => p.kind === "student");
  const startups = people.filter((p) => p.kind === "startup");
  const select = cx(inputClass, "h-9 py-0 pr-8 text-small");
  return (
    <div className={cx("flex flex-col gap-2 sm:flex-row", pending && "opacity-60")}>
      <label className="block sm:w-[220px]">
        <span className="sr-only">What happened</span>
        <select className={select} value={kind} onChange={(e) => go({ kind: e.target.value })}>
          {KIND_LABEL.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </label>
      <label className="block sm:w-[280px]">
        <span className="sr-only">About</span>
        <select className={select} value={who} onChange={(e) => go({ who: e.target.value })}>
          <option value="">Everyone and every startup</option>
          <optgroup label="Students">
            {students.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.removed ? " (removed)" : ""}
              </option>
            ))}
          </optgroup>
          <optgroup label="Startups">
            {startups.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.removed ? " (removed)" : ""}
              </option>
            ))}
          </optgroup>
        </select>
      </label>
    </div>
  );
}
