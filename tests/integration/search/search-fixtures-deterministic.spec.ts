import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { loadFixtureDataset, loadFixtureExpectations } from "./fixture-runtime";

describe("search fixtures deterministic baseline", () => {
  it("pins dataset version and unique tenant/event identities", () => {
    const dataset = loadFixtureDataset();
    const eventIds = dataset.events.map((event) => event.event.id);
    const uniqueEventIds = new Set(eventIds);
    const uniqueTenants = new Set(dataset.events.map((event) => event.tenant_id));

    expect(dataset.dataset_version).toBe("search-fixtures-v1");
    expect(uniqueEventIds.size).toBe(eventIds.length);
    expect([...uniqueTenants].sort()).toEqual(["tenant-alpha", "tenant-bravo"]);
  });

  it("keeps expected-result manifests aligned with seeded fixture IDs", () => {
    const dataset = loadFixtureDataset();
    const expected = loadFixtureExpectations();
    const eventIds = new Set(dataset.events.map((event) => event.event.id));

    expect(expected.dataset_version).toBe(dataset.dataset_version);
    for (const expectation of expected.expectations) {
      expect(expectation.ordered_event_ids.length).toBeGreaterThan(0);
      for (const eventId of expectation.ordered_event_ids) {
        expect(eventIds.has(eventId)).toBe(true);
      }
    }
  });

  it("documents deterministic fixture bootstrap script inputs and outputs", () => {
    const script = readFileSync(
      join(process.cwd(), "infra/scripts/search-fixture-bootstrap.ps1"),
      "utf8",
    ).toLowerCase();

    expect(script).toContain("deterministic-search-fixtures.json");
    expect(script).toContain("expected-search-results.json");
    expect(script).toContain("latest-search-fixture-run.json");
  });
});
