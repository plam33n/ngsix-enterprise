import { ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Link, NavLink, Navigate, Route, Routes, useLocation, useParams } from "react-router-dom";
import { DEFAULT_SEARCH_COLUMNS } from "./components/search/search-table-model";
import {
  DashboardApiPayload,
  DashboardShellModel,
  loadDashboardShell,
} from "./features/dashboards/dashboard-shell";
import {
  DashboardPersona,
  DashboardWidgetPayload,
  DashboardWidgetViewModel,
} from "./features/dashboards/persona-widgets";
import {
  SearchExperienceSnapshot,
  SearchExperienceStore,
  SearchStateStorage,
} from "./features/search/search-experience-store";
import { createSearchApiClient } from "./lib/api/search-api-client";

type Tenant = { id: string; name: string };
type TenantMembership = { tenant_id: string; role: string; state: string };

class BrowserSearchStateStorage implements SearchStateStorage {
  getItem(key: string): string | null {
    return window.localStorage.getItem(key);
  }
  setItem(key: string, value: string): void {
    window.localStorage.setItem(key, value);
  }
}

const FALLBACK_TENANTS: Tenant[] = [
  { id: "tenant-alpha", name: "Tenant Alpha" },
  { id: "tenant-bravo", name: "Tenant Bravo" },
];

const DASHBOARD_PERSONAS: DashboardPersona[] = ["analyst", "lead", "manager"];

const DASHBOARD_WIDGET_CATALOG: Record<DashboardPersona, DashboardWidgetPayload[]> = {
  analyst: [
    { id: "alert-queue", title: "Alert Queue", kind: "list", payload: { open: 12, high: 4 } },
    { id: "recent-events", title: "Recent Events", kind: "list", payload: { lastHour: 340 } },
    { id: "pivot-usage", title: "Pivot Usage", kind: "chart", payload: { pivots24h: 31 } },
    {
      id: "suppression-coverage",
      title: "Suppression Coverage",
      kind: "metric",
      payload: { activeRules: 9, suppressed: "7%" },
    },
    {
      id: "triage-backlog",
      title: "Triage Backlog",
      kind: "metric",
      payload: { pending: 6, slaRisk: 2 },
    },
  ],
  lead: [
    {
      id: "detection-trends",
      title: "Detection Trends",
      kind: "chart",
      payload: { weeklyDelta: "+11%" },
    },
    {
      id: "source-quality",
      title: "Source Quality",
      kind: "chart",
      payload: { parserCoverage: "96%" },
    },
    {
      id: "team-workload",
      title: "Team Workload",
      kind: "metric",
      payload: { activeCases: 31, onCall: 2 },
    },
    {
      id: "rule-pack-drift",
      title: "Rule Pack Drift",
      kind: "metric",
      payload: { outdatedPacks: 3 },
    },
    {
      id: "ingest-latency",
      title: "Ingest Latency",
      kind: "chart",
      payload: { p95Seconds: 7.2 },
    },
  ],
  manager: [
    { id: "risk-kpi", title: "Risk", kind: "metric", payload: { score: "high" } },
    { id: "volume-kpi", title: "Volume", kind: "chart", payload: { dailyEvents: "1.2M" } },
    { id: "mttr-kpi", title: "MTTR", kind: "metric", payload: { minutes: 42 } },
    {
      id: "compliance-kpi",
      title: "Compliance",
      kind: "metric",
      payload: { iso27001: "92%" },
    },
    {
      id: "coverage-kpi",
      title: "Detection Coverage",
      kind: "chart",
      payload: { mappedTechniques: "78%" },
    },
  ],
};

const DASHBOARD_DEFAULT_WIDGET_IDS: Record<DashboardPersona, string[]> = {
  analyst: ["alert-queue", "recent-events", "pivot-usage"],
  lead: ["detection-trends", "source-quality", "team-workload"],
  manager: ["risk-kpi", "volume-kpi", "mttr-kpi", "compliance-kpi"],
};

const DEFAULT_USER_ID = "analyst-01";

function buildMemberships(tenants: Tenant[]): TenantMembership[] {
  return tenants.map((tenant) => ({
    tenant_id: tenant.id,
    role: "analyst",
    state: "active",
  }));
}

function buildDashboardPayload(tenantId: string, persona: DashboardPersona): DashboardApiPayload {
  return {
    activeTenantId: tenantId,
    persona: {
      active: persona,
      available: DASHBOARD_PERSONAS,
    },
    widgets: DASHBOARD_WIDGET_CATALOG[persona],
  };
}

function readPath(record: Record<string, unknown>, path: string): unknown {
  const segments = path.split(".");
  let cursor: unknown = record;
  for (const segment of segments) {
    if (typeof cursor !== "object" || cursor === null || Array.isArray(cursor)) {
      return null;
    }
    const next = (cursor as Record<string, unknown>)[segment];
    if (next === undefined) {
      return null;
    }
    cursor = next;
  }
  return cursor ?? null;
}

function formatCell(value: unknown): string {
  if (value === null || value === undefined) {
    return "-";
  }
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return JSON.stringify(value);
}

function formatWidgetValue(payload: Record<string, unknown>): string {
  const entries = Object.entries(payload);
  if (entries.length === 0) {
    return "No data";
  }
  return entries.map(([key, value]) => `${key}: ${String(value)}`).join(" | ");
}

function dedupeIds(ids: string[]): string[] {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const id of ids) {
    if (!seen.has(id)) {
      seen.add(id);
      unique.push(id);
    }
  }
  return unique;
}

function useTenants() {
  const [tenants, setTenants] = useState<Tenant[]>(FALLBACK_TENANTS);
  const [tenantId, setTenantId] = useState<string>(FALLBACK_TENANTS[0]!.id);

  useEffect(() => {
    void (async () => {
      try {
        const response = await fetch("/api/tenants");
        if (!response.ok) {
          return;
        }
        const payload = (await response.json()) as { ok: boolean; items?: Tenant[] };
        if (payload.ok && Array.isArray(payload.items) && payload.items.length > 0) {
          setTenants(payload.items);
          setTenantId((current) =>
            payload.items!.some((tenant) => tenant.id === current) ? current : payload.items![0]!.id,
          );
        }
      } catch {
        // Keep fallback list when runtime endpoint is unavailable.
      }
    })();
  }, []);

  return { tenants, tenantId, setTenantId };
}

function useSearchStore() {
  const { tenants, tenantId, setTenantId } = useTenants();
  const [snapshot, setSnapshot] = useState<SearchExperienceSnapshot | null>(null);
  const storeRef = useRef<SearchExperienceStore | null>(null);
  const hydratedRef = useRef(false);
  const memberships = useMemo(() => buildMemberships(tenants), [tenants]);

  if (!storeRef.current) {
    storeRef.current = new SearchExperienceStore({
      tenantId,
      userId: DEFAULT_USER_ID,
      memberships,
      lastUsedTenantId: tenantId,
      apiClient: createSearchApiClient({ queryApiBaseUrl: "/api" }),
      storage: new BrowserSearchStateStorage(),
    });
  }

  const refresh = () => {
    setSnapshot(storeRef.current!.getSnapshot());
  };

  useEffect(() => {
    refresh();
  }, []);

  useEffect(() => {
    storeRef.current!.setTenantUserContext({
      tenantId,
      userId: DEFAULT_USER_ID,
      memberships,
      lastUsedTenantId: tenantId,
    });
    refresh();
  }, [tenantId, memberships]);

  useEffect(() => {
    if (hydratedRef.current) {
      return;
    }
    hydratedRef.current = true;
    void storeRef.current!.executeSearch("button").then(refresh);
  }, []);

  return {
    tenants,
    tenantId,
    setTenantId,
    snapshot,
    store: storeRef.current,
    refresh,
  };
}

function getDashboardLayoutStorageKey(tenantId: string, persona: DashboardPersona): string {
  return `dashboard-layout:${tenantId}:${persona}`;
}

function readPersistedDashboardLayout(tenantId: string, persona: DashboardPersona): string[] | null {
  const raw = window.localStorage.getItem(getDashboardLayoutStorageKey(tenantId, persona));
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return null;
    }
    const ids = parsed.filter((item) => typeof item === "string");
    return ids.length > 0 ? dedupeIds(ids) : null;
  } catch {
    return null;
  }
}

function writePersistedDashboardLayout(tenantId: string, persona: DashboardPersona, widgetIds: string[]): void {
  window.localStorage.setItem(
    getDashboardLayoutStorageKey(tenantId, persona),
    JSON.stringify(dedupeIds(widgetIds)),
  );
}

function clearPersistedDashboardLayout(tenantId: string, persona: DashboardPersona): void {
  window.localStorage.removeItem(getDashboardLayoutStorageKey(tenantId, persona));
}

function SearchPage() {
  const { tenants, tenantId, setTenantId, snapshot, store, refresh } = useSearchStore();
  const [newColumn, setNewColumn] = useState<string>("");
  const [filterField, setFilterField] = useState<string>("event.category");
  const [filterValue, setFilterValue] = useState<string>("");

  if (!snapshot) {
    return <div className="loading">Loading search...</div>;
  }

  const mandatory = new Set(
    DEFAULT_SEARCH_COLUMNS.filter((column) => column.mandatory).map((column) => column.key),
  );
  const availableColumns = DEFAULT_SEARCH_COLUMNS.map((column) => column.key).filter(
    (column) => !snapshot.columns.includes(column),
  );

  const currentPage = Math.floor(snapshot.page.from / snapshot.page.size) + 1;
  const totalPages = Math.max(1, Math.ceil(snapshot.page.total / snapshot.page.size));

  const selectedItem = snapshot.detailPanel.eventId
    ? snapshot.items.find(
        (item) => String(readPath(item, "event.id") ?? "") === snapshot.detailPanel.eventId,
      ) ?? null
    : null;

  const runSearch = async (trigger: "button" | "enter") => {
    await store.executeSearch(trigger);
    refresh();
  };

  return (
    <div className="layout">
      <header className="header">
        <h1>NGSix SIEM Console</h1>
        <p>Search runtime with tenant isolation and persisted table state</p>
      </header>

      <section className="toolbar" data-siem-surface="tenant">
        <label>
          Tenant
          <select
            value={tenantId}
            onChange={(event) => {
              setTenantId(event.target.value);
            }}
          >
            {tenants.map((tenant) => (
              <option key={tenant.id} value={tenant.id}>
                {tenant.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Query (KQL/Lucene)
          <input
            value={snapshot.queryDraft}
            onChange={(event) => {
              store.setQueryDraft(event.target.value);
              refresh();
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                void runSearch("enter");
              }
            }}
            placeholder="event.category:authentication AND host.name:wkst-alpha-01"
          />
        </label>
        <button onClick={() => void runSearch("button")}>Search</button>
      </section>

      <section className="toolbar" data-siem-surface="search">
        <label>
          Filter Field
          <select value={filterField} onChange={(event) => setFilterField(event.target.value)}>
            <option value="event.category">event.category</option>
            <option value="host.name">host.name</option>
            <option value="user.name">user.name</option>
            <option value="source.ip">source.ip</option>
          </select>
        </label>
        <label>
          Filter Value
          <input value={filterValue} onChange={(event) => setFilterValue(event.target.value)} />
        </label>
        <button
          onClick={() => {
            const nextFilters = filterValue.trim().length > 0
              ? { ...snapshot.filters, [filterField]: filterValue.trim() }
              : { ...snapshot.filters };
            if (filterValue.trim().length === 0) {
              delete nextFilters[filterField];
            }
            store.setFilters(nextFilters);
            refresh();
          }}
        >
          Apply Filter
        </button>
        <button
          className="secondary"
          onClick={() => {
            store.resetFilters();
            setFilterValue("");
            refresh();
          }}
        >
          Reset Filters
        </button>
      </section>

      <section className="toolbar">
        <label>
          Add Column
          <select value={newColumn} onChange={(event) => setNewColumn(event.target.value)}>
            <option value="">Select...</option>
            {availableColumns.map((column) => (
              <option key={column} value={column}>
                {column}
              </option>
            ))}
          </select>
        </label>
        <button
          disabled={newColumn.length === 0}
          onClick={() => {
            if (!newColumn) {
              return;
            }
            store.addColumn(newColumn);
            setNewColumn("");
            refresh();
          }}
        >
          Add
        </button>
      </section>

      <section className="columns">
        {snapshot.columns.map((column, index) => (
          <div key={column} className="column-chip">
            <span>{column}</span>
            <button
              className="icon"
              disabled={index === 0}
              onClick={() => {
                const next = [...snapshot.columns];
                const swap = next[index - 1]!;
                next[index - 1] = next[index]!;
                next[index] = swap;
                store.reorderColumns(next);
                refresh();
              }}
            >
              ↑
            </button>
            <button
              className="icon"
              disabled={index === snapshot.columns.length - 1}
              onClick={() => {
                const next = [...snapshot.columns];
                const swap = next[index + 1]!;
                next[index + 1] = next[index]!;
                next[index] = swap;
                store.reorderColumns(next);
                refresh();
              }}
            >
              ↓
            </button>
            {!mandatory.has(column) && (
              <button
                className="icon danger"
                onClick={() => {
                  store.setColumns(snapshot.columns.filter((item) => item !== column));
                  refresh();
                }}
              >
                X
              </button>
            )}
          </div>
        ))}
      </section>

      {snapshot.errorState && (
        <section className="error-banner">
          <strong>{snapshot.errorState.title}</strong>
          <span>{snapshot.errorState.code}</span>
          {snapshot.errorState.retryable && (
            <button className="secondary" onClick={() => void runSearch("button")}>
              Retry
            </button>
          )}
        </section>
      )}

      {snapshot.emptyState && !snapshot.errorState ? (
        <section className="empty-state">
          <h2>{snapshot.emptyState.title}</h2>
          <p>{snapshot.emptyState.message}</p>
          <ul>
            {snapshot.emptyState.troubleshooting.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>
      ) : (
        <section className="table-wrap">
          <table>
            <thead>
              <tr>
                {snapshot.columns.map((column) => (
                  <th key={column}>{column}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {snapshot.rows.map((row, index) => (
                <tr
                  key={`${String(row["event.id"] ?? "row")}-${index}`}
                  onClick={() => {
                    const eventId = String(row["event.id"] ?? "");
                    if (eventId) {
                      store.openDetailPanel(eventId);
                      refresh();
                    }
                  }}
                >
                  {snapshot.columns.map((column) => (
                    <td key={`${index}-${column}`}>{formatCell(row[column])}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section className="toolbar">
        <label>
          Page Size
          <select
            value={snapshot.page.size}
            onChange={(event) => {
              store.setPageSize(Number(event.target.value) as 25 | 50 | 100);
              refresh();
            }}
          >
            <option value={25}>25</option>
            <option value={50}>50</option>
            <option value={100}>100</option>
          </select>
        </label>
        <button
          className="secondary"
          disabled={currentPage <= 1}
          onClick={() => {
            store.setPage(currentPage - 1);
            void runSearch("button");
          }}
        >
          Prev
        </button>
        <span>
          Page {currentPage} / {totalPages} (total {snapshot.page.total})
        </span>
        <button
          className="secondary"
          disabled={currentPage >= totalPages}
          onClick={() => {
            store.setPage(currentPage + 1);
            void runSearch("button");
          }}
        >
          Next
        </button>
      </section>

      <section className="toolbar nav-links">
        <Link to="/dashboard">Dashboard</Link>
        <Link to="/search">Search</Link>
        <Link to="/alerts/alert-phase8-seed-001">Alert detail</Link>
        <Link to="/cases/case-phase8-seed-001">Case panel</Link>
      </section>

      <aside className="detail-panel">
        <h3>Detail Panel</h3>
        {snapshot.detailPanel.eventId && selectedItem ? (
          <>
            <button
              className="secondary"
              onClick={() => {
                store.closeDetailPanel();
                refresh();
              }}
            >
              Close
            </button>
            <pre>{JSON.stringify(selectedItem, null, 2)}</pre>
          </>
        ) : (
          <p>Select a row to open event detail.</p>
        )}
      </aside>
    </div>
  );
}

function DashboardPage() {
  const { tenants, tenantId, setTenantId } = useTenants();
  const [persona, setPersona] = useState<DashboardPersona>("analyst");
  const [shellModel, setShellModel] = useState<DashboardShellModel | null>(null);
  const [widgetIds, setWidgetIds] = useState<string[]>([]);
  const [newWidgetId, setNewWidgetId] = useState<string>("");

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const nextShell = await loadDashboardShell(() => buildDashboardPayload(tenantId, persona));
      if (cancelled) {
        return;
      }
      const availableIds = new Set(nextShell.widgets.map((widget) => widget.id));
      const persisted = readPersistedDashboardLayout(tenantId, persona);
      const defaults = DASHBOARD_DEFAULT_WIDGET_IDS[persona].filter((id) => availableIds.has(id));
      const nextWidgetIds = dedupeIds((persisted ?? defaults).filter((id) => availableIds.has(id)));
      setShellModel(nextShell);
      setWidgetIds(nextWidgetIds.length > 0 ? nextWidgetIds : nextShell.widgets.map((widget) => widget.id));
    })();

    return () => {
      cancelled = true;
    };
  }, [tenantId, persona]);

  const widgetById = useMemo(() => {
    const map = new Map<string, DashboardWidgetViewModel>();
    for (const widget of shellModel?.widgets ?? []) {
      map.set(widget.id, widget);
    }
    return map;
  }, [shellModel]);

  const widgets = widgetIds
    .map((widgetId) => widgetById.get(widgetId))
    .filter((widget): widget is DashboardWidgetViewModel => Boolean(widget));

  const availableToAdd = (shellModel?.widgets ?? []).filter((widget) => !widgetIds.includes(widget.id));

  const updateWidgetIds = (nextIds: string[]) => {
    const uniqueNext = dedupeIds(nextIds).filter((id) => widgetById.has(id));
    setWidgetIds(uniqueNext);
    writePersistedDashboardLayout(tenantId, persona, uniqueNext);
  };

  if (!shellModel) {
    return <div className="loading">Loading dashboard...</div>;
  }

  return (
    <div className="layout">
      <header className="header">
        <h1>NGSix SIEM Dashboard</h1>
        <p>Shared shell with persona widgets, tenant scoping, and runtime layout persistence</p>
      </header>

      <section className="toolbar">
        <label>
          Tenant
          <select value={tenantId} onChange={(event) => setTenantId(event.target.value)}>
            {tenants.map((tenant) => (
              <option key={tenant.id} value={tenant.id}>
                {tenant.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Persona
          <select
            value={persona}
            onChange={(event) => {
              setPersona(event.target.value as DashboardPersona);
              setNewWidgetId("");
            }}
          >
            {DASHBOARD_PERSONAS.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
      </section>

      <section className="toolbar">
        <label>
          Add widget
          <select value={newWidgetId} onChange={(event) => setNewWidgetId(event.target.value)}>
            <option value="">Select...</option>
            {availableToAdd.map((widget) => (
              <option key={widget.id} value={widget.id}>
                {widget.title}
              </option>
            ))}
          </select>
        </label>
        <button
          disabled={newWidgetId.length === 0}
          onClick={() => {
            if (!newWidgetId) {
              return;
            }
            updateWidgetIds([...widgetIds, newWidgetId]);
            setNewWidgetId("");
          }}
        >
          Add
        </button>
        <button
          className="secondary"
          onClick={() => {
            const defaults = DASHBOARD_DEFAULT_WIDGET_IDS[persona].filter((id) => widgetById.has(id));
            const nextIds = defaults.length > 0 ? defaults : shellModel.widgets.map((widget) => widget.id);
            setWidgetIds(nextIds);
            clearPersistedDashboardLayout(tenantId, persona);
          }}
        >
          Reset layout
        </button>
      </section>

      <section className="dashboard-grid" data-siem-surface="dashboard">
        {widgets.map((widget, index) => (
          <article key={widget.id} className="widget-card">
            <header className="widget-header">
              <div>
                <h3>{widget.title}</h3>
                <p>
                  {widget.kind} · {shellModel.persona.active}
                </p>
              </div>
              <div className="widget-controls">
                <button
                  className="icon"
                  disabled={index === 0}
                  onClick={() => {
                    const next = [...widgetIds];
                    const swap = next[index - 1]!;
                    next[index - 1] = next[index]!;
                    next[index] = swap;
                    updateWidgetIds(next);
                  }}
                >
                  ↑
                </button>
                <button
                  className="icon"
                  disabled={index === widgetIds.length - 1}
                  onClick={() => {
                    const next = [...widgetIds];
                    const swap = next[index + 1]!;
                    next[index + 1] = next[index]!;
                    next[index] = swap;
                    updateWidgetIds(next);
                  }}
                >
                  ↓
                </button>
                <button
                  className="icon danger"
                  onClick={() => {
                    updateWidgetIds(widgetIds.filter((item) => item !== widget.id));
                  }}
                >
                  X
                </button>
              </div>
            </header>
            <div className="widget-value">{formatWidgetValue(widget.value)}</div>
          </article>
        ))}
      </section>

      <section className="toolbar nav-links">
        <Link to="/dashboard">Dashboard</Link>
        <Link to="/search">Search</Link>
        <Link to="/alerts/alert-phase8-seed-001">Alert detail</Link>
        <Link to="/cases/case-phase8-seed-001">Case panel</Link>
      </section>
    </div>
  );
}

function AlertPage() {
  const params = useParams<{ alertId: string }>();
  const [payload, setPayload] = useState<{
    item: Record<string, unknown>;
    evidence: Array<Record<string, unknown>>;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setPayload(null);
    setError(null);

    void (async () => {
      try {
        const response = await fetch(`/api/alerts/${params.alertId ?? ""}`);
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const body = (await response.json()) as {
          ok: boolean;
          item?: Record<string, unknown>;
          evidence?: Array<Record<string, unknown>>;
        };
        if (!body.ok || !body.item) {
          throw new Error("invalid alert payload");
        }
        if (!cancelled) {
          setPayload({
            item: body.item,
            evidence: Array.isArray(body.evidence) ? body.evidence : [],
          });
        }
      } catch (fetchError) {
        if (!cancelled) {
          setError(fetchError instanceof Error ? fetchError.message : "request failed");
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [params.alertId]);

  return (
    <div className="simple-page" data-siem-surface="alert">
      <h2>Alert Detail</h2>
      <p>Alert ID: {params.alertId}</p>
      {error && <p className="page-error">Failed to load alert: {error}</p>}
      {!error && !payload && <p>Loading alert...</p>}
      {payload && (
        <>
          <pre>{JSON.stringify(payload.item, null, 2)}</pre>
          <h3>Evidence Events</h3>
          <ul>
            {payload.evidence.map((event, index) => (
              <li
                key={`${String(readPath(event, "event.id") ?? readPath(event, "id") ?? "event")}-${index}`}
              >
                {String(readPath(event, "event.id") ?? readPath(event, "id") ?? "event")} ·{" "}
                {String(readPath(event, "summary") ?? "-")}
              </li>
            ))}
          </ul>
        </>
      )}
      <section className="toolbar nav-links">
        <Link to="/dashboard">Dashboard</Link>
        <Link to="/search">Back to search</Link>
      </section>
    </div>
  );
}

function CasePage() {
  const params = useParams<{ caseId: string }>();
  const [payload, setPayload] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setPayload(null);
    setError(null);

    void (async () => {
      try {
        const response = await fetch(`/api/cases/${params.caseId ?? ""}`);
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const body = (await response.json()) as { ok: boolean; item?: Record<string, unknown> };
        if (!body.ok || !body.item) {
          throw new Error("invalid case payload");
        }
        if (!cancelled) {
          setPayload(body.item);
        }
      } catch (fetchError) {
        if (!cancelled) {
          setError(fetchError instanceof Error ? fetchError.message : "request failed");
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [params.caseId]);

  const timeline = Array.isArray(payload?.timeline) ? payload.timeline : [];

  return (
    <div className="simple-page" data-siem-surface="case">
      <h2>Case Panel</h2>
      <p>Case ID: {params.caseId}</p>
      {error && <p className="page-error">Failed to load case: {error}</p>}
      {!error && !payload && <p>Loading case...</p>}
      {payload && (
        <>
          <pre>{JSON.stringify(payload, null, 2)}</pre>
          <h3>Timeline</h3>
          <ul>
            {timeline.map((entry, index) => (
              <li key={`${index}-${String(readPath(entry as Record<string, unknown>, "ts") ?? "")}`}>
                {String(readPath(entry as Record<string, unknown>, "ts") ?? "-")} ·{" "}
                {String(readPath(entry as Record<string, unknown>, "text") ?? "-")}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function routeLabel(pathname: string): string {
  if (pathname.startsWith("/dashboard")) {
    return "Dashboard";
  }
  if (pathname.startsWith("/search")) {
    return "Search";
  }
  if (pathname.startsWith("/alerts/")) {
    return "Alert details";
  }
  if (pathname.startsWith("/cases/")) {
    return "Case details";
  }
  return "Overview";
}

function AppShell(props: { children: ReactNode }) {
  const location = useLocation();
  const activeLabel = routeLabel(location.pathname);

  return (
    <div className="elastic-shell">
      <header className="elastic-topbar">
        <div className="elastic-brand-wrap">
          <span className="elastic-logo-mark" />
          <div className="elastic-brand">elastic</div>
        </div>
        <nav className="elastic-top-tabs" aria-label="global sections">
          <button className="top-tab active">Security</button>
        </nav>
        <input className="elastic-global-search" placeholder="Find apps, content, and more." />
        <div className="elastic-top-actions">
          <button className="top-icon" aria-label="help">
            ○
          </button>
          <button className="top-icon" aria-label="apps">
            ◌
          </button>
          <button className="top-user">A</button>
        </div>
      </header>
      <div className="elastic-subbar">
        <div className="elastic-subbar-left">
          <button className="subbar-menu" aria-label="menu">
            ☰
          </button>
          <span className="subbar-chip subbar-chip-primary">Security</span>
          <span className="subbar-chip">All insights</span>
        </div>
        <div className="elastic-sub-actions">
          <button className="subbar-link">Add integrations</button>
          <button className="subbar-link">AI Assistant</button>
        </div>
      </div>
      <div className="elastic-body">
        <aside className="elastic-sidebar">
          <div className="elastic-side-title">Security</div>
          <nav className="elastic-side-nav">
            <NavLink to="/dashboard" className={({ isActive }) => (isActive ? "side-link active" : "side-link")}>
              Dashboard
            </NavLink>
            <span className="side-link static">Rules</span>
            <NavLink
              to="/alerts/alert-phase8-seed-001"
              className={({ isActive }) => (isActive ? "side-link active" : "side-link")}
            >
              Alerts
            </NavLink>
            <NavLink to="/search" className={({ isActive }) => (isActive ? "side-link active" : "side-link")}>
              Attack discovery
            </NavLink>
            <span className="side-link static">Findings</span>
            <NavLink
              to="/cases/case-phase8-seed-001"
              className={({ isActive }) => (isActive ? "side-link active" : "side-link")}
            >
              Cases
            </NavLink>
            <span className="side-link static">Timelines</span>
            <span className="side-link static">Intelligence</span>
            <span className="side-link static">Explore</span>
          </nav>
          <div className="elastic-side-footer">
            <span className="side-link static">Get started</span>
            <span className="side-link static">Manage</span>
          </div>
        </aside>
        <main className="elastic-main">
          <div className="elastic-page-crumb">Security / {activeLabel}</div>
          {props.children}
        </main>
      </div>
    </div>
  );
}

export function App() {
  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/search" element={<SearchPage />} />
        <Route path="/alerts/:alertId" element={<AlertPage />} />
        <Route path="/cases/:caseId" element={<CasePage />} />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </AppShell>
  );
}
