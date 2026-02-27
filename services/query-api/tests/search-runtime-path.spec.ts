import { describe, expect, it, vi } from "vitest";

import { handleSearchRequest } from "../src/routes/search";
import { QueryTenantMembership } from "../src/tenant-context";

function memberships(): QueryTenantMembership[] {
  return [{ tenant_id: "tenant-alpha", role: "analyst", state: "active" }];
}

describe("search runtime path hardening", () => {
  it("executes against OpenSearch tier aliases without fallback branches", async () => {
    const executeSearch = vi.fn().mockResolvedValue({
      total: 1,
      items: [
        {
          tenant_id: "tenant-alpha",
          "event.id": "evt-1",
        },
      ],
    });

    const result = await handleSearchRequest(
      {
        memberships: memberships(),
        requestedTenantId: "tenant-alpha",
        queryText: "event.id:evt-1",
        timeRange: {
          from: "2026-02-25T00:00:00.000Z",
          to: "2026-02-26T00:00:00.000Z",
        },
      },
      executeSearch,
    );

    expect(result.status).toBe(200);
    expect(executeSearch).toHaveBeenCalledTimes(1);
    expect(executeSearch).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: "tenant-alpha",
        indexPattern: "normalized-events-hot",
      }),
    );
    expect(result.body).toMatchObject({
      ok: true,
      tenant_id: "tenant-alpha",
      schema_version: "search.v1",
    });
  });

  it("fails deterministically when backend response payload is malformed", async () => {
    const executeSearch = vi.fn().mockResolvedValue({
      somethingUnexpected: true,
    });

    const result = await handleSearchRequest(
      {
        memberships: memberships(),
        requestedTenantId: "tenant-alpha",
      },
      executeSearch,
    );

    expect(result).toMatchObject({
      status: 503,
      body: {
        ok: false,
        error: {
          code: "SEARCH_BACKEND_UNAVAILABLE",
        },
      },
    });
  });
});
