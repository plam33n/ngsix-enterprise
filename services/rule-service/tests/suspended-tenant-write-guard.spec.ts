import { describe, expect, it, vi } from "vitest";

import { registerRuleRoutes } from "../src/routes/rules";

describe("rule mutation tenant write guard", () => {
  it("allows active-tenant rule mutations", async () => {
    const routes = registerRuleRoutes({
      resolveTenantState: () => "active",
    });
    const applyMutation = vi.fn().mockResolvedValue({ updated: true });

    const response = await routes.mutateRule(
      {
        tenantId: "tenant-active",
        ruleId: "rule-1",
        changes: { enabled: true },
      },
      applyMutation,
    );

    expect(response).toMatchObject({
      ok: true,
      status: 200,
      tenantId: "tenant-active",
      data: { updated: true },
    });
    expect(applyMutation).toHaveBeenCalledTimes(1);
  });

  it.each(["suspended", "archived"] as const)(
    "rejects %s tenant rule writes before downstream mutation execution",
    async (state) => {
      const routes = registerRuleRoutes({
        resolveTenantState: () => state,
      });
      const applyMutation = vi.fn().mockResolvedValue({ updated: true });

      const response = await routes.mutateRule(
        {
          tenantId: `tenant-${state}`,
          ruleId: "rule-2",
          changes: { enabled: false },
        },
        applyMutation,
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
      expect(applyMutation).not.toHaveBeenCalled();
    },
  );
});
