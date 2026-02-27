import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

function requiredStages(): string[] {
  return ["ingest", "normalize", "search", "alert", "case"];
}

describe("runtime e2e artifact docs", () => {
  it("documents canonical runtime-e2e command", () => {
    const runbook = readFileSync(join(process.cwd(), "docs/runtime/RUNBOOK.md"), "utf8");
    expect(runbook).toContain("infra/scripts/runtime-e2e.ps1 -ValidateOnly");
  });

  it("runtime-e2e script includes required deterministic stage chain", () => {
    const script = readFileSync(join(process.cwd(), "infra/scripts/runtime-e2e.ps1"), "utf8").toLowerCase();
    for (const stage of requiredStages()) {
      expect(script).toContain(`stage = \"${stage}\"`);
    }
  });
});
