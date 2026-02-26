import { OpenSearchQueryBody } from "../search/query-scope";
import { DashboardPersona } from "./persona-role-map";

export type DashboardWidgetKind = "metric" | "chart" | "list";

export interface DashboardWidgetQuery {
  body: OpenSearchQueryBody;
}

export interface DashboardWidgetDefinition {
  id: string;
  title: string;
  kind: DashboardWidgetKind;
  query: DashboardWidgetQuery;
}

const TIME_SERIES_INTERVAL = "1d";

function severityRiskAggBody(): OpenSearchQueryBody {
  return {
    size: 0,
    query: { bool: { filter: [] } },
    aggs: {
      risk_by_severity: {
        terms: { field: "severity_id", size: 5 },
      },
    },
  };
}

function eventsOverTimeBody(): OpenSearchQueryBody {
  return {
    size: 0,
    query: { bool: { filter: [] } },
    aggs: {
      volume_over_time: {
        date_histogram: {
          field: "time",
          fixed_interval: TIME_SERIES_INTERVAL,
        },
      },
    },
  };
}

export const PERSONA_WIDGET_REGISTRY: Record<DashboardPersona, DashboardWidgetDefinition[]> = {
  analyst: [
    {
      id: "alert-queue",
      title: "Alert Queue",
      kind: "list",
      query: {
        body: {
          size: 10,
          sort: [{ time: "desc" }],
          query: { bool: { filter: [{ term: { event_kind: "alert" } }] } },
        },
      },
    },
    {
      id: "recent-events",
      title: "Recent Events",
      kind: "list",
      query: {
        body: {
          size: 20,
          sort: [{ time: "desc" }],
          query: { bool: { filter: [] } },
        },
      },
    },
    {
      id: "pivot-usage",
      title: "Pivot Usage",
      kind: "chart",
      query: {
        body: {
          size: 0,
          query: { bool: { filter: [] } },
          aggs: {
            pivots: {
              terms: { field: "pivot_type", size: 6 },
            },
          },
        },
      },
    },
  ],
  lead: [
    {
      id: "detection-trends",
      title: "Detection Trends",
      kind: "chart",
      query: { body: eventsOverTimeBody() },
    },
    {
      id: "source-quality",
      title: "Source Quality",
      kind: "chart",
      query: {
        body: {
          size: 0,
          query: { bool: { filter: [] } },
          aggs: {
            source_success_rate: {
              terms: { field: "sourceType", size: 6 },
            },
          },
        },
      },
    },
    {
      id: "team-workload",
      title: "Team Workload",
      kind: "metric",
      query: {
        body: {
          size: 0,
          query: { bool: { filter: [] } },
          aggs: {
            cases_in_progress: {
              filter: { term: { case_status: "in_progress" } },
            },
          },
        },
      },
    },
  ],
  manager: [
    {
      id: "risk-kpi",
      title: "Risk",
      kind: "metric",
      query: { body: severityRiskAggBody() },
    },
    {
      id: "volume-kpi",
      title: "Volume",
      kind: "chart",
      query: { body: eventsOverTimeBody() },
    },
    {
      id: "mttr-kpi",
      title: "MTTR",
      kind: "metric",
      query: {
        body: {
          size: 0,
          query: { bool: { filter: [] } },
          aggs: {
            mttr_minutes: {
              avg: { field: "mttr_minutes" },
            },
          },
        },
      },
    },
    {
      id: "compliance-kpi",
      title: "Compliance",
      kind: "metric",
      query: {
        body: {
          size: 0,
          query: { bool: { filter: [{ term: { compliance_required: true } }] } },
          aggs: {
            compliance_pass_rate: {
              avg: { field: "compliance_pass_rate" },
            },
          },
        },
      },
    },
  ],
};

export function getWidgetsForPersona(persona: DashboardPersona): DashboardWidgetDefinition[] {
  return PERSONA_WIDGET_REGISTRY[persona].map((widget) => ({
    ...widget,
    query: {
      body: JSON.parse(JSON.stringify(widget.query.body)) as OpenSearchQueryBody,
    },
  }));
}
