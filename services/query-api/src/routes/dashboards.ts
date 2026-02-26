import {
  ActiveTenantContextError,
  ResolveActiveTenantInput,
  resolveActiveTenantContext,
} from "../tenant-context";
import { applyTenantScope, OpenSearchQueryBody } from "../search/query-scope";
import {
  DashboardPersona,
  UnsupportedDashboardRoleError,
  resolveDashboardPersona,
} from "../dashboard/persona-role-map";
import {
  DashboardWidgetDefinition,
  DashboardWidgetKind,
  getWidgetsForPersona,
} from "../dashboard/widget-registry";

export interface DashboardRouteRequest {
  memberships: ResolveActiveTenantInput["memberships"];
  requestedTenantId?: string | null;
  lastUsedTenantId?: string | null;
  requestedPersona?: DashboardPersona | null;
}

export interface DashboardWidgetQueryExecution {
  id: string;
  title: string;
  kind: DashboardWidgetKind;
  body: OpenSearchQueryBody;
}

export interface DashboardExecutionInput {
  tenantId: string;
  persona: DashboardPersona;
  widgets: DashboardWidgetQueryExecution[];
}

export interface DashboardWidgetResult {
  widgetId: string;
  payload: Record<string, unknown>;
}

export interface DashboardWidgetPayload {
  id: string;
  title: string;
  kind: DashboardWidgetKind;
  payload: Record<string, unknown>;
}

export type DashboardExecutor = (
  input: DashboardExecutionInput,
) => Promise<DashboardWidgetResult[]> | DashboardWidgetResult[];

export interface DashboardRouteSuccess {
  ok: true;
  activeTenantId: string;
  persona: {
    active: DashboardPersona;
    available: DashboardPersona[];
    fallbackApplied: boolean;
  };
  widgets: DashboardWidgetPayload[];
}

export interface DashboardRouteError {
  ok: false;
  status: 400 | 403;
  error: {
    code: "TenantContextRequired" | "TenantAccessDenied" | "RoleNotSupported";
    message: string;
  };
}

export type DashboardRouteResult = DashboardRouteSuccess | DashboardRouteError;

function mapActiveTenantError(error: ActiveTenantContextError): DashboardRouteError {
  if (error.code === "TENANT_CONTEXT_REQUIRED" || error.code === "NO_QUERYABLE_TENANTS") {
    return {
      ok: false,
      status: 400,
      error: {
        code: "TenantContextRequired",
        message: "active tenant context is required for dashboard requests",
      },
    };
  }

  return {
    ok: false,
    status: 403,
    error: {
      code: "TenantAccessDenied",
      message: error.message,
    },
  };
}

function toScopedWidgetQueries(
  widgets: DashboardWidgetDefinition[],
  tenantId: string,
): DashboardWidgetQueryExecution[] {
  return widgets.map((widget) => ({
    id: widget.id,
    title: widget.title,
    kind: widget.kind,
    body: applyTenantScope(widget.query.body, tenantId),
  }));
}

function normalizeDashboardPayload(
  widgets: DashboardWidgetQueryExecution[],
  results: DashboardWidgetResult[],
): DashboardWidgetPayload[] {
  const payloadByWidgetId = new Map(results.map((result) => [result.widgetId, result.payload]));
  return widgets.map((widget) => ({
    id: widget.id,
    title: widget.title,
    kind: widget.kind,
    payload: payloadByWidgetId.get(widget.id) ?? { status: "empty" },
  }));
}

export async function handleDashboardRequest(
  request: DashboardRouteRequest,
  executeWidgets: DashboardExecutor,
): Promise<DashboardRouteResult> {
  let activeTenant: ReturnType<typeof resolveActiveTenantContext>;
  try {
    activeTenant = resolveActiveTenantContext({
      memberships: request.memberships,
      requestedTenantId: request.requestedTenantId,
      lastUsedTenantId: request.lastUsedTenantId,
    });
  } catch (error) {
    if (error instanceof ActiveTenantContextError) {
      return mapActiveTenantError(error);
    }
    throw error;
  }

  let persona: ReturnType<typeof resolveDashboardPersona>;
  try {
    persona = resolveDashboardPersona(activeTenant.role, request.requestedPersona);
  } catch (error) {
    if (error instanceof UnsupportedDashboardRoleError) {
      return {
        ok: false,
        status: 403,
        error: {
          code: "RoleNotSupported",
          message: error.message,
        },
      };
    }
    throw error;
  }

  const widgetDefinitions = getWidgetsForPersona(persona.activePersona);
  const scopedWidgets = toScopedWidgetQueries(widgetDefinitions, activeTenant.tenant_id);
  const rawResults = await executeWidgets({
    tenantId: activeTenant.tenant_id,
    persona: persona.activePersona,
    widgets: scopedWidgets,
  });

  return {
    ok: true,
    activeTenantId: activeTenant.tenant_id,
    persona: {
      active: persona.activePersona,
      available: persona.availablePersonas,
      fallbackApplied: persona.fallbackApplied,
    },
    widgets: normalizeDashboardPayload(scopedWidgets, rawResults),
  };
}
