import { describe, expect, it } from "vitest";
import { renderCard } from "../../src/card.js";
import { sampleCase } from "../helpers/sample-case.js";

describe("renderCard", () => {
  it("summarises goal, failure, attempts and replay instructions", () => {
    const md = renderCard(sampleCase());
    expect(md).toContain("# ReproRelay case: cart-total");
    expect(md).toContain("expected 94 to be 90");
    expect(md).toContain("Rounded each line before summing");
    expect(md).toContain("reprorelay replay case.json");
  });

  it("adds a receiver checklist in issue mode", () => {
    const md = renderCard(sampleCase(), { issue: true, caseFileName: "cases/cart.json" });
    expect(md).toContain("## Failing test handoff: cart-total");
    expect(md).toContain("- [ ] `reprorelay replay cases/cart.json` reports **fixed**");
  });

  it("neutralises Markdown and HTML coming from the case", () => {
    const c = sampleCase();
    c.goal = "<img src=x onerror=alert(1)> [click](https://attacker.invalid)";
    c.failure.excerpt = "```\nbreak out\n```";
    const md = renderCard(c);
    expect(md).not.toContain("<img");
    expect(md).toContain("\\[click\\]");
    expect(md).toContain("````text");
  });
});
