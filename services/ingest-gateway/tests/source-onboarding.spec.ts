import { describe, expect, it } from "vitest";

import {
  registerSourceOnboardingRoutes,
  SOURCE_ENABLEMENT_THRESHOLDS,
} from "../src/routes/source-onboarding";
import { InMemorySourceOnboardingStore, SourceReadinessSnapshot } from "../src/source-onboarding-store";

function readiness(overrides: Partial<SourceReadinessSnapshot> = {}): SourceReadinessSnapshot {
  return {
    trailingWindowMinutes: SOURCE_ENABLEMENT_THRESHOLDS.trailingWindowMinutes,
    sampleEvents: SOURCE_ENABLEMENT_THRESHOLDS.minimumSamples,
    parseSuccessRate: SOURCE_ENABLEMENT_THRESHOLDS.parseSuccessRate,
    schemaConformanceRate: SOURCE_ENABLEMENT_THRESHOLDS.schemaConformanceRate,
    transportDeliveryRate: SOURCE_ENABLEMENT_THRESHOLDS.transportDeliveryRate,
    measuredAt: "2026-02-26T22:30:00.000Z",
    ...overrides,
  };
}

describe("source onboarding routes", () => {
  it("enables a day-1 source only when readiness gates pass", async () => {
    const store = new InMemorySourceOnboardingStore();
    const routes = registerSourceOnboardingRoutes({
      resolveTenantState: () => "active",
      store,
      now: () => "2026-02-26T22:31:00.000Z",
    });

    const response = await routes.enableSource({
      tenantId: "tenant-1",
      sourceType: "syslog",
      sourceId: "syslog-edge-a",
      requestedByRole: "tenant_admin",
      readiness: readiness(),
    });

    expect(response).toMatchObject({
      ok: true,
      status: 201,
      data: {
        tenantId: "tenant-1",
        sourceType: "syslog",
        sourceId: "syslog-edge-a",
        enabled: true,
        enabledFrom: "2026-02-26T22:31:00.000Z",
      },
    });

    expect(
      routes.getSourceState({
        tenantId: "tenant-1",
        sourceType: "syslog",
        sourceId: "syslog-edge-a",
      }),
    ).toMatchObject({
      enabled: true,
      enabledFrom: "2026-02-26T22:31:00.000Z",
    });
  });

  it("rejects enablement when readiness thresholds are not met", async () => {
    const store = new InMemorySourceOnboardingStore();
    const routes = registerSourceOnboardingRoutes({
      resolveTenantState: () => "active",
      store,
    });

    const response = await routes.enableSource({
      tenantId: "tenant-1",
      sourceType: "windows_event",
      sourceId: "win-host-01",
      requestedByRole: "platform_admin",
      readiness: readiness({
        parseSuccessRate: 0.98,
        schemaConformanceRate: 0.97,
        transportDeliveryRate: 0.95,
        sampleEvents: 499,
      }),
    });

    expect(response).toMatchObject({
      ok: false,
      status: 422,
      error: {
        code: "INGEST_SOURCE_NOT_READY",
      },
    });
    expect(
      routes.getSourceState({
        tenantId: "tenant-1",
        sourceType: "windows_event",
        sourceId: "win-host-01",
      }),
    ).toBeNull();
  });

  it("rejects enablement requests that attempt historical backfill", async () => {
    const store = new InMemorySourceOnboardingStore();
    const routes = registerSourceOnboardingRoutes({
      resolveTenantState: () => "active",
      store,
    });

    const response = await routes.enableSource({
      tenantId: "tenant-1",
      sourceType: "cloud_audit",
      sourceId: "cloudtrail-main",
      requestedByRole: "tenant_admin",
      readiness: readiness(),
      requestedBackfillFrom: "2026-02-20T00:00:00.000Z",
    });

    expect(response).toMatchObject({
      ok: false,
      status: 409,
      error: {
        code: "INGEST_SOURCE_BACKFILL_NOT_SUPPORTED",
      },
    });
  });
});
