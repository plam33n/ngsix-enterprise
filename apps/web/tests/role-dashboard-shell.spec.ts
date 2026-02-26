import { describe, expect, it } from "vitest";

import {
  DashboardApiPayload,
  getSharedDashboardLayout,
  loadDashboardShell,
} from "../src/features/dashboards/dashboard-shell";

function payloadForPersona(persona: "analyst" | "lead" | "manager"): DashboardApiPayload {
  const common = {
    activeTenantId: "tenant-alpha",
    persona: {
      active: persona,
      available: [persona],
    },
  };

  if (persona === "analyst") {
    return {
      ...common,
      widgets: [
        { id: "pivot-usage", title: "Pivot Usage", kind: "chart", payload: { count: 20 } },
        { id: "alert-queue", title: "Alert Queue", kind: "list", payload: { count: 12 } },
        { id: "recent-events", title: "Recent Events", kind: "list", payload: { count: 40 } },
      ],
    };
  }

  if (persona === "lead") {
    return {
      ...common,
      widgets: [
        {
          id: "team-workload",
          title: "Team Workload",
          kind: "metric",
          payload: { openCases: 31 },
        },
        {
          id: "detection-trends",
          title: "Detection Trends",
          kind: "chart",
          payload: { trend: "up" },
        },
        {
          id: "source-quality",
          title: "Source Quality",
          kind: "chart",
          payload: { passRate: 0.98 },
        },
      ],
    };
  }

  return {
    ...common,
    widgets: [
      { id: "compliance-kpi", title: "Compliance", kind: "metric", payload: { score: 0.95 } },
      { id: "risk-kpi", title: "Risk", kind: "metric", payload: { score: "high" } },
      { id: "mttr-kpi", title: "MTTR", kind: "metric", payload: { minutes: 42 } },
      { id: "volume-kpi", title: "Volume", kind: "chart", payload: { events: 1000 } },
    ],
  };
}

describe("shared dashboard shell", () => {
  it("keeps one shared shell layout for analyst, lead, and manager personas", async () => {
    const analystShell = await loadDashboardShell(() => payloadForPersona("analyst"));
    const leadShell = await loadDashboardShell(() => payloadForPersona("lead"));
    const managerShell = await loadDashboardShell(() => payloadForPersona("manager"));

    expect(analystShell.layout).toEqual(getSharedDashboardLayout());
    expect(leadShell.layout).toEqual(getSharedDashboardLayout());
    expect(managerShell.layout).toEqual(getSharedDashboardLayout());
  });

  it("renders widgets according to persona-specific priority without page forks", async () => {
    const analystShell = await loadDashboardShell(() => payloadForPersona("analyst"));
    const leadShell = await loadDashboardShell(() => payloadForPersona("lead"));
    const managerShell = await loadDashboardShell(() => payloadForPersona("manager"));

    expect(analystShell.widgets.map((widget) => widget.id)).toEqual([
      "alert-queue",
      "recent-events",
      "pivot-usage",
    ]);
    expect(leadShell.widgets.map((widget) => widget.id)).toEqual([
      "detection-trends",
      "source-quality",
      "team-workload",
    ]);
    expect(managerShell.widgets.map((widget) => widget.id)).toEqual([
      "risk-kpi",
      "volume-kpi",
      "mttr-kpi",
      "compliance-kpi",
    ]);
  });
});
