import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const ROUTE_FILES = [
  "../src/routes/search.ts",
  "../src/routes/alerts.ts",
  "../src/routes/alert-queue.ts",
  "../../../case-service/src/routes/cases.ts",
];

const FORBIDDEN_TOKENS = [
  "fixture",
  "mock",
  "hardcoded",
  "placeholder",
];

describe("runtime anti-mock route guard", () => {
  it("does not allow fixture or mock seams in runtime route modules", () => {
    for (const routeFile of ROUTE_FILES) {
      const content = readFileSync(resolve(__dirname, routeFile), "utf8").toLowerCase();
      for (const token of FORBIDDEN_TOKENS) {
        expect(content).not.toContain(token);
      }
    }
  });
});
