import {
  DashboardPersona,
  DashboardWidgetPayload,
  DashboardWidgetViewModel,
  buildPersonaWidgetViewModels,
} from "./persona-widgets";

export interface DashboardPersonaContract {
  active: DashboardPersona;
  available: DashboardPersona[];
}

export interface DashboardApiPayload {
  activeTenantId: string;
  persona: DashboardPersonaContract;
  widgets: DashboardWidgetPayload[];
}

export interface DashboardShellLayout {
  shellId: "investigation-dashboard-shell";
  headerRegion: "dashboard-header";
  mainRegion: "dashboard-main-grid";
}

export interface DashboardShellModel {
  tenantId: string;
  persona: DashboardPersonaContract;
  layout: DashboardShellLayout;
  widgets: DashboardWidgetViewModel[];
}

export type DashboardPayloadLoader = () => Promise<DashboardApiPayload> | DashboardApiPayload;

const SHARED_LAYOUT: DashboardShellLayout = {
  shellId: "investigation-dashboard-shell",
  headerRegion: "dashboard-header",
  mainRegion: "dashboard-main-grid",
};

export function getSharedDashboardLayout(): DashboardShellLayout {
  return { ...SHARED_LAYOUT };
}

export async function loadDashboardShell(
  loadPayload: DashboardPayloadLoader,
): Promise<DashboardShellModel> {
  const payload = await loadPayload();
  const persona = payload.persona.active;

  return {
    tenantId: payload.activeTenantId,
    persona: {
      active: persona,
      available: [...payload.persona.available],
    },
    layout: getSharedDashboardLayout(),
    widgets: buildPersonaWidgetViewModels(persona, payload.widgets),
  };
}
