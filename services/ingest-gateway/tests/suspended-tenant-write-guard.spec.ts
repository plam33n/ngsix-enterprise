import { describe, expect, it, vi } from "vitest";

import { registerIngestRoutes } from "../src/routes/ingest";

describe("ingest tenant write guard", () => {
  it("allows active-tenant ingest writes", async () => {
    const routes = registerIngestRoutes({
      resolveTenantState: () => "active",
    });
    const acceptWrite = vi.fn().mockResolvedValue({ accepted: true });

    const response = await routes.acceptIngest(
      {
        tenantId: "tenant-active",
        payload: { eventId: "evt-1" },
      },
      acceptWrite,
    );

    expect(response).toMatchObject({
      ok: true,
      status: 202,
      tenantId: "tenant-active",
      data: { accepted: true },
    });
    expect(acceptWrite).toHaveBeenCalledTimes(1);
  });

  it.each(["suspended", "archived"] as const)(
    "rejects %s tenant ingest writes before downstream handler execution",
    async (state) => {
      const routes = registerIngestRoutes({
        resolveTenantState: () => state,
      });
      const acceptWrite = vi.fn().mockResolvedValue({ accepted: true });

      const response = await routes.acceptIngest(
        {
          tenantId: `tenant-${state}`,
          payload: { eventId: "evt-2" },
        },
        acceptWrite,
      );

      expect(response).toMatchObject({
        ok: false,
        status: 403,
        error: {
          code: "TENANT_WRITE_BLOCKED",
          tenantId: `tenant-${state}`,
          state,
        },
      });
      expect(acceptWrite).not.toHaveBeenCalled();
    },
  );
});
