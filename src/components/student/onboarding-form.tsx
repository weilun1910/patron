"use client";

/**
 * The first screen a new student fills in. Creates the student, then sends them to Your work,
 * which opens the source composer by itself while there are no sources.
 */
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createStudentAction } from "@/app/actions";
import { CardFoot, raisedClass } from "../kit";
import { Button, Field, TextInput, cx } from "../ui";
import { ErrorNote, Segmented, useAct } from "../ui-client";
import { classLabel } from "@/core/anon";
import { YaleMajorList } from "./yale-majors";

type Year = "2027" | "2028";
type Problem = Partial<Record<"name" | "email" | "major" | "year", string>>;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function check(v: { name: string; email: string; major: string }): Problem {
  const out: Problem = {};
  if (!v.name.trim()) out.name = "Add your name. Startups only see it after you approve an intro.";
  if (!EMAIL.test(v.email.trim())) out.email = "That doesn’t look like an email address.";
  if (!v.major.trim()) out.major = "Add your major, or what you’re planning to major in.";
  return out;
}

export function OnboardingForm({ verifiedEmail }: { verifiedEmail: string }) {
  const router = useRouter();
  const [act, pending, error] = useAct();
  const [name, setName] = useState("");
  const email = verifiedEmail;
  const [year, setYear] = useState<Year | "">("");
  const [major, setMajor] = useState("");
  const [tried, setTried] = useState(false);

  const problems: Problem = tried ? { ...check({ name, email, major }), ...(!year ? { year: "Choose your class year." } : {}) } : {};

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!year || Object.keys(check({ name, email, major })).length) return;
    act(
      () => createStudentAction({ name: name.trim(), email: email.trim().toLowerCase(), classYear: Number(year), major: major.trim() }),
      (student) => router.push(`/student/${student.id}`),
    );
  };

  return (
    <form onSubmit={submit} noValidate className={raisedClass()}>
      <div className="space-y-4 p-5 sm:p-6">
        <Field label="Full name">
          <TextInput value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" autoFocus aria-invalid={!!problems.name} className={cx(problems.name && "border-rust")} />
          <FieldProblem>{problems.name}</FieldProblem>
        </Field>

        <Field label="Yale email" hint="Shared only with startups you approve">
          <TextInput
            type="email"
            value={email}
            readOnly
            autoComplete="email"
            placeholder="first.last@yale.edu"
            aria-invalid={!!problems.email}
            className={cx(problems.email && "border-rust")}
          />
          <FieldProblem>{problems.email}</FieldProblem>
        </Field>

        <div>
          <p className="text-small font-medium text-ink">Class year</p>
          <div className="mt-1.5">
            <Segmented<Year | "">
              value={year}
              onChange={setYear}
              options={[
                { value: "2027", label: `2027 (${classLabel(2027)})` },
                { value: "2028", label: `2028 (${classLabel(2028)})` },
              ]}
            />
            <FieldProblem>{problems.year}</FieldProblem>
          </div>
        </div>

        <Field label="Major">
          <TextInput value={major} onChange={(e) => setMajor(e.target.value)} list="yale-majors" autoComplete="off" placeholder="Computer Science, Economics, History of Art" aria-invalid={!!problems.major} className={cx(problems.major && "border-rust")} />
          <YaleMajorList id="yale-majors" />
          <FieldProblem>{problems.major}</FieldProblem>
        </Field>
      </div>
      <CardFoot className="px-5 py-3.5 sm:px-6">
        <Button type="submit" variant="primary" size="lg" disabled={pending}>
          {pending ? "Setting up your profile" : "Continue to linking your work"}
        </Button>
        <ErrorNote>{error}</ErrorNote>
      </CardFoot>
    </form>
  );
}

function FieldProblem({ children }: { children?: string }) {
  if (!children) return null;
  return <span className="mt-1.5 block text-label text-rust">{children}</span>;
}
