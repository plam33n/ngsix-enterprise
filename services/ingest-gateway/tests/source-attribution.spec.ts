import { describe, expect, it, vi } from "vitest";

import { registerIngestRoutes } from "../src/routes/ingest";
import { InMemorySourceOnboardingStore } from "../src/source-onboarding-store";

function buildStoreWithEnabledSource() {
  const store = new InMemorySourceOnboardingStore();
  store.setTenantSourceState({
    tenantId: "tenant-1",
    sourceType: "syslog",
    sourceId: "syslog-edge-a",
    readiness: {
      trailingWindowMinutes: 15,
      sampleEvents: 800,
      parseSuccessRate: 0.995,
      schemaConformanceRate: 0.99,
      transportDeliveryRate: 0.999,
      measuredAt: "2026-02-26T22:00:00.000Z",
    },
    enabled: true,
    enabledFrom: "2026-02-26T22:01:00.000Z",
    updatedAt: "2026-02-26T22:01:00.000Z",
  });
  return store;
}

describe("ingest source attribution", () => {
  it("stamps tenant and source attribution on accepted ingest envelopes", async () => {
    const store = buildStoreWithEnabledSource();
    const routes = registerIngestRoutes({
      resolveTenantState: () => "active",
      sourceOnboardingStore: store,
      now: () => "2026-02-26T22:05:00.000Z",
    });
    const acceptWrite = vi.fn().mockResolvedValue({ accepted: true });

    const response = await routes.acceptIngest(
      {
        tenantId: "tenant-1",
        sourceType: "syslog",
        sourceId: "syslog-edge-a",
        payload: { eventId: "evt-1" },
        parserVersionHint: "1.0.0",
      },
      acceptWrite,
    );

    expect(response).toMatchObject({
      ok: true,
      status: 202,
      tenantId: "tenant-1",
      envelope: {
        tenantId: "tenant-1",
        sourceType: "syslog",
        sourceId: "syslog-edge-a",
        receivedAt: "2026-02-26T22:05:00.000Z",
        parserVersionHint: "1.0.0",
      },
      data: { accepted: true },
    });
    expect(acceptWrite).toHaveBeenCalledTimes(1);
    expect(acceptWrite).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: "tenant-1",
        sourceType: "syslog",
        sourceId: "syslog-edge-a",
      }),
    );
  });

  it("rejects ingest when the tenant source has not been enabled", async () => {
    const store = new InMemorySourceOnboardingStore();
    const routes = registerIngestRoutes({
      resolveTenantState: () => "active",
      sourceOnboardingStore: store,
    });
    const acceptWrite = vi.fn();

    const response = await routes.acceptIngest(
      {
        tenantId: "tenant-1",
        sourceType: "cloud_audit",
        sourceId: "cloudtrail-main",
        payload: { eventId: "evt-2" },
      },
      acceptWrite,
    );

    expect(response).toMatchObject({
      ok: false,
      status: 403,
      error: {
        code: "INGEST_SOURCE_NOT_ENABLED",
        tenantId: "tenant-1",
        sourceType: "cloud_audit",
        sourceId: "cloudtrail-main",
      },
    });
    expect(acceptWrite).not.toHaveBeenCalled();
  });

  it("accepts cloud_audit and edr with the same sourceId without cross-source collisions", async () => {
    const store = new InMemorySourceOnboardingStore();
    store.setTenantSourceState({
      tenantId: "tenant-1",
      sourceType: "cloud_audit",
      sourceId: "sensor-001",
      readiness: {
        trailingWindowMinutes: 15,
        sampleEvents: 900,
        parseSuccessRate: 0.996,
        schemaConformanceRate: 0.991,
        transportDeliveryRate: 0.999,
        measuredAt: "2026-02-26T22:00:00.000Z",
      },
      enabled: true,
      enabledFrom: "2026-02-26T22:00:10.000Z",
      updatedAt: "2026-02-26T22:00:10.000Z",
    });
    store.setTenantSourceState({
      tenantId: "tenant-1",
      sourceType: "edr",
      sourceId: "sensor-001",
      readiness: {
        trailingWindowMinutes: 15,
        sampleEvents: 900,
        parseSuccessRate: 0.996,
        schemaConformanceRate: 0.991,
        transportDeliveryRate: 0.999,
        measuredAt: "2026-02-26T22:00:00.000Z",
      },
      enabled: true,
      enabledFrom: "2026-02-26T22:00:10.000Z",
      updatedAt: "2026-02-26T22:00:10.000Z",
    });

    const routes = registerIngestRoutes({
      resolveTenantState: () => "active",
      sourceOnboardingStore: store,
      now: () => "2026-02-26T22:03:00.000Z",
    });

    const acceptWrite = vi.fn().mockResolvedValue({ accepted: true });

    const cloudResponse = await routes.acceptIngest(
      {
        tenantId: "tenant-1",
        sourceType: "cloud_audit",
        sourceId: "sensor-001",
        payload: { eventId: "evt-cloud" },
      },
      acceptWrite,
    );

    const edrResponse = await routes.acceptIngest(
      {
        tenantId: "tenant-1",
        sourceType: "edr",
        sourceId: "sensor-001",
        payload: { eventId: "evt-edr" },
      },
      acceptWrite,
    );

    expect(cloudResponse).toMatchObject({
      ok: true,
      status: 202,
      envelope: {
        sourceType: "cloud_audit",
        sourceId: "sensor-001",
      },
    });
    expect(edrResponse).toMatchObject({
      ok: true,
      status: 202,
      envelope: {
        sourceType: "edr",
        sourceId: "sensor-001",
      },
    });
    expect(acceptWrite).toHaveBeenCalledTimes(2);
  });
});
