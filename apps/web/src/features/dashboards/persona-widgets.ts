export type DashboardPersona = "analyst" | "lead" | "manager";
export type DashboardWidgetKind = "metric" | "chart" | "list";

export interface DashboardWidgetPayload {
  id: string;
  title: string;
  kind: DashboardWidgetKind;
  payload: Record<string, unknown>;
}

export interface DashboardWidgetViewModel {
  id: string;
  title: string;
  kind: DashboardWidgetKind;
  persona: DashboardPersona;
  value: Record<string, unknown>;
}

const PERSONA_WIDGET_PRIORITY: Record<DashboardPersona, string[]> = {
  analyst: ["alert-queue", "recent-events", "pivot-usage"],
  lead: ["detection-trends", "source-quality", "team-workload"],
  manager: ["risk-kpi", "volume-kpi", "mttr-kpi", "compliance-kpi"],
};

export function getPersonaWidgetPriority(persona: DashboardPersona): string[] {
  return [...PERSONA_WIDGET_PRIORITY[persona]];
}

export function buildPersonaWidgetViewModels(
  persona: DashboardPersona,
  widgets: DashboardWidgetPayload[],
): DashboardWidgetViewModel[] {
  const order = getPersonaWidgetPriority(persona);
  const rankById = new Map(order.map((id, index) => [id, index]));
  const fallbackRank = order.length + 100;

  return widgets
    .map((widget) => ({
      id: widget.id,
      title: widget.title,
      kind: widget.kind,
      persona,
      value: widget.payload,
    }))
    .sort((left, right) => {
      const leftRank = rankById.get(left.id) ?? fallbackRank;
      const rightRank = rankById.get(right.id) ?? fallbackRank;
      return leftRank - rightRank;
    });
}
