import { describe, expect, it } from "vitest";

import { cn } from "../app/lib/utils";

describe("Iter foundation", () => {
  it("merges Tailwind utility classes deterministically", () => {
    expect(cn("px-2", "px-4")).toBe("px-4");
  });
});
