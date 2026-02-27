import { describe, expect, it, vi } from "vitest";

import { handleSearchRequest } from "../src/routes/search";
import { QueryTenantMembership } from "../src/tenant-context";

function memberships(): QueryTenantMembership[] {
  return [
    { tenant_id: "tenant-alpha", role: "analyst", state: "active" },
    { tenant_id: "tenant-bravo", role: "analyst", state: "active" },
  ];
}

describe("search tenant guards", () => {
  it("rejects tenant override attempts in query filters before backend execution", async () => {
    const executeSearch = vi.fn();
    const result = await handleSearchRequest(
      {
        memberships: memberships(),
        requestedTenantId: "tenant-alpha",
        quickFilters: [{ field: "tenant_id", value: "tenant-bravo" }],
      },
      executeSearch,
    );

    expect(result).toMatchObject({
      status: 403,
      body: {
        ok: false,
        error: {
          code: "TENANT_ACCESS_DENIED",
        },
      },
    });
    expect(executeSearch).not.toHaveBeenCalled();
  });

  it("returns deterministic denial when active tenant context is missing", async () => {
    const executeSearch = vi.fn();
    const result = await handleSearchRequest(
      {
        memberships: memberships(),
        requestedTenantId: null,
        lastUsedTenantId: null,
      },
      executeSearch,
    );

    expect(result).toMatchObject({
      status: 403,
      body: {
        ok: false,
        error: {
          code: "TENANT_ACCESS_DENIED",
        },
      },
    });
    expect(executeSearch).not.toHaveBeenCalled();
  });

  it("hard-fails when backend payload includes records from another tenant", async () => {
    const executeSearch = vi.fn().mockResolvedValue({
      total: 1,
      items: [
        {
          tenant_id: "tenant-bravo",
          "event.id": "evt-cross-tenant",
        },
      ],
    });

    const result = await handleSearchRequest(
      {
        memberships: memberships(),
        requestedTenantId: "tenant-alpha",
      },
      executeSearch,
    );

    expect(result).toMatchObject({
      status: 403,
      body: {
        ok: false,
        error: {
          code: "TENANT_ACCESS_DENIED",
          details: {
            tenant_id: "tenant-bravo",
            expected_tenant_id: "tenant-alpha",
          },
        },
      },
    });
  });
});
