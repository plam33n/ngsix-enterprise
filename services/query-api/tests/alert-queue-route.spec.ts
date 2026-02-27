import { describe, expect, it } from "vitest";

import {
  computeTriagePriority,
  DEFAULT_TRIAGE_PRIORITY_WEIGHTS,
} from "../src/alerts/triage-priority";

describe("alert queue priority score", () => {
  it("computes deterministic score components from severity, recency, and dedupe", () => {
    const score = computeTriagePriority(
      {
        alertId: "alert-1",
        severity: 4,
        createdAt: "2026-02-27T00:05:00.000Z",
        dedupeCount: 6,
      },
      {
        now: new Date("2026-02-27T00:10:00.000Z"),
      },
    );

    expect(score.components).toEqual({
      severity: 0.48,
      recency: 0.2875,
      dedupe: 0.03,
    });
    expect(score.score).toBe(0.7975);
    expect(score.sortTuple).toEqual([0.7975, 4, 1772150700000, "alert-1"]);
  });

  it("uses stable tie-break order when score is equal", () => {
    const now = new Date("2026-02-27T00:10:00.000Z");
    const candidates = [
      computeTriagePriority(
        {
          alertId: "alert-b",
          severity: 3,
          createdAt: "2026-02-27T00:08:00.000Z",
          dedupeCount: 4,
        },
        { now },
      ),
      computeTriagePriority(
        {
          alertId: "alert-a",
          severity: 3,
          createdAt: "2026-02-27T00:08:00.000Z",
          dedupeCount: 4,
        },
        { now },
      ),
    ];

    const ordered = candidates.sort((left, right) => {
      if (left.sortTuple[0] !== right.sortTuple[0]) {
        return right.sortTuple[0] - left.sortTuple[0];
      }
      if (left.sortTuple[1] !== right.sortTuple[1]) {
        return right.sortTuple[1] - left.sortTuple[1];
      }
      if (left.sortTuple[2] !== right.sortTuple[2]) {
        return right.sortTuple[2] - left.sortTuple[2];
      }
      return left.sortTuple[3].localeCompare(right.sortTuple[3]);
    });

    expect(ordered.map((item) => item.sortTuple[3])).toEqual(["alert-a", "alert-b"]);
  });

  it("supports configuration-driven weights without nondeterministic drift", () => {
    const configured = computeTriagePriority(
      {
        alertId: "alert-custom",
        severity: 5,
        createdAt: "2026-02-27T00:09:00.000Z",
        dedupeCount: 20,
      },
      {
        now: new Date("2026-02-27T00:10:00.000Z"),
        weights: {
          ...DEFAULT_TRIAGE_PRIORITY_WEIGHTS,
          recency: 0.2,
          dedupe: 0.2,
        },
      },
    );

    expect(configured.score).toBe(0.998333);
    expect(configured.components).toEqual({
      severity: 0.6,
      recency: 0.198333,
      dedupe: 0.2,
    });
  });
});
