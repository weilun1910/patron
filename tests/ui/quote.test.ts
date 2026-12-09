import { describe, expect, it } from "vitest";
import { stripMarkup, tidyQuote } from "@/lib/quote";

describe("tidyQuote", () => {
  it("drops bold markers and closes a quotation mark whose opener was cut off", () => {
    expect(tidyQuote('PR Pilot," a GitHub app that reviewed pull requests with Claude and suggested missing tests. **1st place.')).toBe(
      '"PR Pilot," a GitHub app that reviewed pull requests with Claude and suggested missing tests. 1st place.',
    );
  });

  it("closes a quotation mark that was opened and never closed", () => {
    expect(tidyQuote('We called it "the ledger and kept going')).toBe('We called it "the ledger and kept going"');
  });

  it("leaves a plain sentence and a balanced one alone", () => {
    expect(tidyQuote("Still alive, about 25 people a week.")).toBe("Still alive, about 25 people a week.");
    expect(tidyQuote('They said "ship it" and we did.')).toBe('They said "ship it" and we did.');
  });

  it("keeps link labels, code and list text, without their markers", () => {
    expect(tidyQuote("- frontend: [Next.js 14](https://nextjs.org) with `recharts`")).toBe("frontend: Next.js 14 with recharts");
    expect(tidyQuote("## Results\n*Top 8* of 40 teams")).toBe("Results Top 8 of 40 teams");
  });

  it("does not touch underscores or stars inside words and maths", () => {
    expect(stripMarkup("snake_case_name and 3 * 4 = 12")).toBe("snake_case_name and 3 * 4 = 12");
  });
});
