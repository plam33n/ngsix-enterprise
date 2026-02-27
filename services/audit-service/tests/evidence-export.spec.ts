import { generateKeyPairSync } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { buildHashChain, computeBatchHash } from "../src/evidence/hash-chain";
import { signManifest, verifyManifest } from "../src/evidence/signature";
import { AuditWriter, InMemoryAuditEventStore } from "../src/audit-writer";
import {
  EvidenceExportAuthorizationError,
  registerEvidenceExportRoutes,
} from "../src/routes/evidence-export";

function buildAuditInput(action: string, tenantId: string | null = "tenant-1") {
  return {
    category: "role_configuration" as const,
    action,
    occurredAt: "2026-02-27T10:00:00.000Z",
    actor: {
      userId: tenantId ? "tenant-user" : "platform-user",
      role: tenantId ? "tenant_admin" : "platform_admin",
      tenantId,
      ipAddress: "10.0.0.10",
      userAgent: "vitest",
    },
    scope: {
      tenantId,
      resourceType: "role" as const,
      resourceId: "role-1",
      platformWide: tenantId === null,
    },
    evidence: {
      requestId: `req-${action}`,
      reason: "test",
    },
  };
}

function buildEvidenceFixture() {
  const store = new InMemoryAuditEventStore();
  const writer = new AuditWriter(store);

  writer.write(buildAuditInput("critical"));
  writer.write(buildAuditInput("recovered"));
  writer.write(buildAuditInput("updated", "tenant-2"));
  writer.write(buildAuditInput("platform-incident", null));

  const { privateKey, publicKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    privateKeyEncoding: { type: "pkcs1", format: "pem" },
    publicKeyEncoding: { type: "pkcs1", format: "pem" },
  });

  const routes = registerEvidenceExportRoutes({
    readEvents: () => writer.list(),
    sign: {
      keyId: "fixture-key",
      privateKeyPem: privateKey,
    },
  });

  return { routes, publicKey };
}

describe("evidence hash chain", () => {
  it("produces deterministic hash digests for identical batches", () => {
    const batch = [
      { id: "1", nested: { z: 9, a: 1 } },
      { id: "2", values: ["b", "a"] },
    ];

    const first = computeBatchHash(batch, null);
    const second = computeBatchHash(batch, null);

    expect(first).toHaveLength(64);
    expect(first).toBe(second);
  });

  it("links each chain batch to the previous hash", () => {
    const chain = buildHashChain([
      [{ eventId: "evt-1" }],
      [{ eventId: "evt-2" }],
      [{ eventId: "evt-3" }],
    ]);

    expect(chain).toHaveLength(3);
    expect(chain[0]?.previousHash).toBeNull();
    expect(chain[1]?.previousHash).toBe(chain[0]?.batchHash);
    expect(chain[2]?.previousHash).toBe(chain[1]?.batchHash);
  });
});

describe("evidence manifest signature", () => {
  it("signs and verifies manifest payloads", () => {
    const { privateKey, publicKey } = generateKeyPairSync("rsa", {
      modulusLength: 2048,
      privateKeyEncoding: { type: "pkcs1", format: "pem" },
      publicKeyEncoding: { type: "pkcs1", format: "pem" },
    });

    const payload = {
      exportId: "exp-1",
      chainOfCustody: [{ batchHash: "abc" }],
    };

    const signature = signManifest({
      payload,
      privateKeyPem: privateKey,
      keyId: "test-key",
    });

    expect(signature.keyId).toBe("test-key");
    expect(signature.algorithm).toBe("RSA-SHA256");
    expect(verifyManifest({ payload, publicKeyPem: publicKey, signature })).toBe(true);
    expect(
      verifyManifest({
        payload: { ...payload, exportId: "tampered" },
        publicKeyPem: publicKey,
        signature,
      }),
    ).toBe(false);
  });
});

describe("evidence export route", () => {
  it("returns signed jsonl and csv artifacts with incident and export history sections", () => {
    const { routes, publicKey } = buildEvidenceFixture();

    const first = routes.exportEvidencePackage({
      actor: { userId: "tenant-admin-1", role: "tenant_admin", tenantId: "tenant-1" },
      exportedAt: "2026-02-27T11:00:00.000Z",
    });

    expect(first.status).toBe(200);
    expect(first.contentType).toBe("application/json");
    expect(first.body.artifacts.jsonl).toContain("\"section\":\"audit_trail\"");
    expect(first.body.artifacts.jsonl).toContain("\"section\":\"incident_log\"");
    expect(first.body.artifacts.csv).toContain("section,id,occurred_at,tenant_id,category,action,payload");
    expect(first.body.manifest.sections.incidentLog).toBeGreaterThan(0);
    expect(first.body.manifest.sections.exportHistory).toBe(0);
    expect(
      verifyManifest({
        payload: {
          exportId: first.body.manifest.exportId,
          packageVersion: first.body.manifest.packageVersion,
          exportedAt: first.body.manifest.exportedAt,
          scope: first.body.manifest.scope,
          tenantId: first.body.manifest.tenantId,
          sections: first.body.manifest.sections,
          chainOfCustody: first.body.manifest.chainOfCustody,
        },
        publicKeyPem: publicKey,
        signature: first.body.manifest.signing,
      }),
    ).toBe(true);

    const second = routes.exportEvidencePackage({
      actor: { userId: "tenant-admin-1", role: "tenant_admin", tenantId: "tenant-1" },
      exportedAt: "2026-02-27T11:05:00.000Z",
    });

    expect(second.body.manifest.sections.exportHistory).toBe(1);
    expect(second.body.artifacts.jsonl).toContain("\"section\":\"export_history\"");
  });

  it("enforces authorization boundaries for tenant-scoped actors", () => {
    const { routes } = buildEvidenceFixture();

    expect(() =>
      routes.exportEvidencePackage({
        actor: { userId: "tenant-admin-1", role: "tenant_admin", tenantId: "tenant-1" },
        tenantId: "tenant-2",
        exportedAt: "2026-02-27T11:10:00.000Z",
      }),
    ).toThrow(EvidenceExportAuthorizationError);

    expect(() =>
      routes.exportEvidencePackage({
        actor: { userId: "auditor-1", role: "auditor", tenantId: "tenant-1" },
        platformWide: true,
        exportedAt: "2026-02-27T11:10:00.000Z",
      }),
    ).toThrow(EvidenceExportAuthorizationError);
  });
});

describe("evidence retention artifacts", () => {
  it("defines append-only evidence index template", () => {
    const template = JSON.parse(
      readFileSync(resolve(process.cwd(), "infra/opensearch/audit-evidence-index-template.json"), "utf8"),
    ) as {
      template: { settings: { index: { append_only: { enabled: boolean } } } };
      _meta: { retention_days_online: number };
    };

    expect(template.template.settings.index.append_only.enabled).toBe(true);
    expect(template._meta.retention_days_online).toBe(365);
  });

  it("defines retention policy with 365-day baseline and archive transition", () => {
    const policy = JSON.parse(
      readFileSync(resolve(process.cwd(), "infra/opensearch/audit-evidence-ism-policy.json"), "utf8"),
    ) as {
      policy: {
        states: Array<{
          name: string;
          transitions: Array<{ state_name: string; conditions?: { min_index_age?: string } }>;
        }>;
      };
    };

    const hotState = policy.policy.states.find((state) => state.name === "hot");
    expect(hotState?.transitions[0]?.state_name).toBe("archive");
    expect(hotState?.transitions[0]?.conditions?.min_index_age).toBe("365d");
  });
});
