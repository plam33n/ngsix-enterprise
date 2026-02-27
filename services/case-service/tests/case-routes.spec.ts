import { describe, expect, it } from "vitest";

import {
  EvidenceRefError,
  buildEvidenceRefId,
  createEvidenceRef,
  toEvidenceCitation,
} from "../src/domain/evidence-ref";

describe("EvidenceRef contract", () => {
  it("builds deterministic EvidenceRef identifiers", () => {
    const refId = buildEvidenceRefId("event", "tenant-alpha", "evt-123", 7);
    expect(refId).toBe("event:tenant-alpha:evt-123:v7");
  });

  it("creates citation payloads from canonical EvidenceRef data", () => {
    const evidenceRef = createEvidenceRef({
      tenantId: "tenant-alpha",
      kind: "event",
      sourceId: "evt-123",
      sourceVersion: 3,
      capturedAt: "2026-02-27T00:00:00.000Z",
      deepLink: "/search?tenantId=tenant-alpha&eventIds=evt-123",
    });

    expect(evidenceRef.refId).toBe("event:tenant-alpha:evt-123:v3");
    expect(toEvidenceCitation(evidenceRef)).toEqual({
      refId: "event:tenant-alpha:evt-123:v3",
      sourceVersion: 3,
      deepLink: "/search?tenantId=tenant-alpha&eventIds=evt-123",
    });
  });

  it("rejects citation link fields that do not preserve tenant-safe scope", () => {
    expect(() =>
      createEvidenceRef({
        tenantId: "tenant-alpha",
        kind: "artifact",
        sourceId: "blob-01",
        sourceVersion: 1,
        capturedAt: "2026-02-27T00:00:00.000Z",
        deepLink: "/search?tenantId=tenant-bravo&eventIds=blob-01",
      }),
    ).toThrowError(
      expect.objectContaining<EvidenceRefError>({
        code: "EVIDENCE_REF_LINK_TENANT_MISMATCH",
      }),
    );
  });
});
