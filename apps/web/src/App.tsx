import { ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Link, NavLink, Navigate, Route, Routes, useLocation, useParams } from "react-router-dom";
import {
  EuiButton,
  EuiButtonEmpty,
  EuiButtonIcon,
  EuiFieldSearch,
  EuiFieldText,
  EuiSelect,
  EuiSelectOption,
} from "@elastic/eui";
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

interface SavedSearchView {
  id: string;
  name: string;
  queryDraft: string;
  filters: Record<string, string | string[]>;
  columns: string[];
  sort: Array<Record<string, "asc" | "desc">>;
  pageSize: 25 | 50 | 100;
}

function getSavedViewsStorageKey(tenantId: string, userId: string): string {
  return `search-saved-views:${tenantId}:${userId}`;
}

function loadSavedViews(tenantId: string, userId: string): SavedSearchView[] {
  const raw = window.localStorage.getItem(getSavedViewsStorageKey(tenantId, userId));
  if (!raw) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter((item) => {
      const candidate = item as Partial<SavedSearchView>;
      return (
        typeof candidate.id === "string" &&
        typeof candidate.name === "string" &&
        typeof candidate.queryDraft === "string" &&
        candidate.filters &&
        typeof candidate.filters === "object" &&
        Array.isArray(candidate.columns) &&
        Array.isArray(candidate.sort) &&
        typeof candidate.pageSize === "number"
      );
    }) as SavedSearchView[];
  } catch {
    return [];
  }
}

function persistSavedViews(tenantId: string, userId: string, views: SavedSearchView[]): void {
  window.localStorage.setItem(getSavedViewsStorageKey(tenantId, userId), JSON.stringify(views));
}

function escapeCsvCell(value: unknown): string {
  const text = String(value ?? "");
  if (text.includes(",") || text.includes("\"") || text.includes("\n")) {
    return `"${text.replaceAll("\"", "\"\"")}"`;
  }
  return text;
}

function exportRowsToCsv(rows: Array<Record<string, unknown>>, columns: string[], fileName: string): void {
  const header = columns.join(",");
  const lines = rows.map((row) => columns.map((column) => escapeCsvCell(row[column])).join(","));
  const csv = [header, ...lines].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

function SearchPage() {
  const { tenants, tenantId, setTenantId, snapshot, store, refresh } = useSearchStore();
  const [newColumn, setNewColumn] = useState<string>("");
  const [filterField, setFilterField] = useState<string>("event.category");
  const [filterValue, setFilterValue] = useState<string>("");
  const [sortField, setSortField] = useState<string>("@timestamp");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");
  const [viewName, setViewName] = useState<string>("");
  const [selectedViewId, setSelectedViewId] = useState<string>("");
  const [savedViews, setSavedViews] = useState<SavedSearchView[]>([]);

  useEffect(() => {
    const views = loadSavedViews(tenantId, DEFAULT_USER_ID);
    setSavedViews(views);
    setSelectedViewId(views[0]?.id ?? "");
  }, [tenantId]);

  useEffect(() => {
    if (!snapshot) {
      return;
    }
    const firstSort = snapshot.sort[0];
    if (!firstSort) {
      return;
    }
    const [field, direction] = Object.entries(firstSort)[0] ?? [];
    if (field && (direction === "asc" || direction === "desc")) {
      setSortField(field);
      setSortDirection(direction);
    }
  }, [snapshot]);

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

  const tenantOptions: EuiSelectOption[] = tenants.map((tenant) => ({
    value: tenant.id,
    text: tenant.name,
  }));

  const filterFieldOptions: EuiSelectOption[] = [
    { value: "event.category", text: "event.category" },
    { value: "host.name", text: "host.name" },
    { value: "user.name", text: "user.name" },
    { value: "source.ip", text: "source.ip" },
  ];

  const columnOptions: EuiSelectOption[] = [
    { value: "", text: "Select..." },
    ...availableColumns.map((column) => ({ value: column, text: column })),
  ];

  const pageSizeOptions: EuiSelectOption[] = [
    { value: "25", text: "25" },
    { value: "50", text: "50" },
    { value: "100", text: "100" },
  ];

  const sortFieldOptions: EuiSelectOption[] = [
    { value: "@timestamp", text: "@timestamp" },
    { value: "event.id", text: "event.id" },
    { value: "event.category", text: "event.category" },
    { value: "host.name", text: "host.name" },
    { value: "user.name", text: "user.name" },
    { value: "severity", text: "severity" },
  ];

  const savedViewOptions: EuiSelectOption[] = [
    { value: "", text: "Select view..." },
    ...savedViews.map((view) => ({ value: view.id, text: view.name })),
  ];

  const activeFilterChips = Object.entries(snapshot.filters).map(([field, value]) => ({
    field,
    value: Array.isArray(value) ? value.join(", ") : String(value),
  }));

  return (
    <div className="layout">
      <header className="header">
        <h1>NGSix SIEM Console</h1>
        <p>Search runtime with tenant isolation and persisted table state</p>
      </header>

      <section className="toolbar" data-siem-surface="tenant">
        <label>
          Tenant
          <EuiSelect
            options={tenantOptions}
            value={tenantId}
            onChange={(event) => {
              setTenantId(event.target.value);
            }}
          />
        </label>
        <label>
          Query (KQL/Lucene)
          <EuiFieldSearch
            value={snapshot.queryDraft}
            onChange={(event) => {
              store.setQueryDraft(event.target.value);
              refresh();
            }}
            onSearch={() => void runSearch("enter")}
            placeholder="event.category:authentication AND host.name:wkst-alpha-01"
            fullWidth
            isClearable={false}
          />
        </label>
        <EuiButton onClick={() => void runSearch("button")}>Search</EuiButton>
      </section>

      <section className="toolbar">
        <label>
          Saved Views
          <EuiSelect
            options={savedViewOptions}
            value={selectedViewId}
            onChange={(event) => setSelectedViewId(event.target.value)}
          />
        </label>
        <EuiButtonEmpty
          isDisabled={!selectedViewId}
          onClick={() => {
            const view = savedViews.find((item) => item.id === selectedViewId);
            if (!view) {
              return;
            }
            store.setQueryDraft(view.queryDraft);
            store.setFilters(view.filters);
            store.setColumns(view.columns);
            store.setSort(view.sort);
            store.setPageSize(view.pageSize);
            store.setPage(1);
            refresh();
            void runSearch("button");
          }}
        >
          Load View
        </EuiButtonEmpty>
        <EuiButtonEmpty
          isDisabled={!selectedViewId}
          onClick={() => {
            const nextViews = savedViews.filter((item) => item.id !== selectedViewId);
            setSavedViews(nextViews);
            setSelectedViewId(nextViews[0]?.id ?? "");
            persistSavedViews(tenantId, DEFAULT_USER_ID, nextViews);
          }}
        >
          Delete View
        </EuiButtonEmpty>
        <label>
          New View Name
          <EuiFieldText value={viewName} onChange={(event) => setViewName(event.target.value)} />
        </label>
        <EuiButton
          isDisabled={viewName.trim().length === 0}
          onClick={() => {
            const newView: SavedSearchView = {
              id: `view-${Date.now()}`,
              name: viewName.trim(),
              queryDraft: snapshot.queryDraft,
              filters: { ...snapshot.filters },
              columns: [...snapshot.columns],
              sort: snapshot.sort.map((entry) => ({ ...entry })),
              pageSize: snapshot.page.size,
            };
            const nextViews = [newView, ...savedViews];
            setSavedViews(nextViews);
            setSelectedViewId(newView.id);
            setViewName("");
            persistSavedViews(tenantId, DEFAULT_USER_ID, nextViews);
          }}
        >
          Save Current View
        </EuiButton>
      </section>

      <section className="toolbar">
        <label>
          Sort Field
          <EuiSelect options={sortFieldOptions} value={sortField} onChange={(event) => setSortField(event.target.value)} />
        </label>
        <label>
          Direction
          <EuiSelect
            options={[
              { value: "asc", text: "asc" },
              { value: "desc", text: "desc" },
            ]}
            value={sortDirection}
            onChange={(event) => setSortDirection(event.target.value as "asc" | "desc")}
          />
        </label>
        <EuiButton
          onClick={() => {
            store.setSort([{ [sortField]: sortDirection }, { "event.id": "asc" }]);
            refresh();
            void runSearch("button");
          }}
        >
          Apply Sort
        </EuiButton>
      </section>

      <section className="toolbar" data-siem-surface="search">
        <label>
          Filter Field
          <EuiSelect
            options={filterFieldOptions}
            value={filterField}
            onChange={(event) => setFilterField(event.target.value)}
          />
        </label>
        <label>
          Filter Value
          <EuiFieldText value={filterValue} onChange={(event) => setFilterValue(event.target.value)} />
        </label>
        <EuiButton
          onClick={() => {
            const normalizedInput = filterValue
              .split(",")
              .map((item) => item.trim())
              .filter((item) => item.length > 0);
            const hasFilterPayload = normalizedInput.length > 0;
            const normalizedValue: string | string[] = normalizedInput.length === 1
              ? normalizedInput[0]!
              : normalizedInput;
            const nextFilters = hasFilterPayload
              ? { ...snapshot.filters, [filterField]: normalizedValue }
              : { ...snapshot.filters };
            if (!hasFilterPayload) {
              delete nextFilters[filterField];
            }
            store.setFilters(nextFilters);
            refresh();
          }}
        >
          Apply Filter
        </EuiButton>
        <EuiButtonEmpty
          onClick={() => {
            store.resetFilters();
            setFilterValue("");
            refresh();
          }}
        >
          Reset Filters
        </EuiButtonEmpty>
      </section>

      {activeFilterChips.length > 0 && (
        <section className="columns">
          {activeFilterChips.map((chip) => (
            <div key={chip.field} className="column-chip">
              <span>{chip.field}: {chip.value}</span>
              <EuiButtonIcon
                iconType="cross"
                color="danger"
                aria-label={`remove filter ${chip.field}`}
                onClick={() => {
                  const nextFilters = { ...snapshot.filters };
                  delete nextFilters[chip.field];
                  store.setFilters(nextFilters);
                  refresh();
                }}
              />
            </div>
          ))}
        </section>
      )}

      <section className="toolbar">
        <label>
          Add Column
          <EuiSelect options={columnOptions} value={newColumn} onChange={(event) => setNewColumn(event.target.value)} />
        </label>
        <EuiButton
          isDisabled={newColumn.length === 0}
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
        </EuiButton>
      </section>

      <section className="columns">
        {snapshot.columns.map((column, index) => (
          <div key={column} className="column-chip">
            <span>{column}</span>
            <EuiButtonIcon
              iconType="sortUp"
              aria-label="move up"
              isDisabled={index === 0}
              onClick={() => {
                const next = [...snapshot.columns];
                const swap = next[index - 1]!;
                next[index - 1] = next[index]!;
                next[index] = swap;
                store.reorderColumns(next);
                refresh();
              }}
            />
            <EuiButtonIcon
              iconType="sortDown"
              aria-label="move down"
              isDisabled={index === snapshot.columns.length - 1}
              onClick={() => {
                const next = [...snapshot.columns];
                const swap = next[index + 1]!;
                next[index + 1] = next[index]!;
                next[index] = swap;
                store.reorderColumns(next);
                refresh();
              }}
            />
            {!mandatory.has(column) && (
              <EuiButtonIcon
                iconType="cross"
                aria-label="remove column"
                color="danger"
                onClick={() => {
                  store.setColumns(snapshot.columns.filter((item) => item !== column));
                  refresh();
                }}
              />
            )}
          </div>
        ))}
      </section>

      {snapshot.errorState && (
        <section className="error-banner">
          <strong>{snapshot.errorState.title}</strong>
          <span>{snapshot.errorState.code}</span>
          {snapshot.errorState.retryable && (
            <EuiButtonEmpty onClick={() => void runSearch("button")}>
              Retry
            </EuiButtonEmpty>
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
          <EuiSelect
            options={pageSizeOptions}
            value={String(snapshot.page.size)}
            onChange={(event) => {
              store.setPageSize(Number(event.target.value) as 25 | 50 | 100);
              refresh();
            }}
          />
        </label>
        <EuiButtonEmpty
          isDisabled={currentPage <= 1}
          onClick={() => {
            store.setPage(currentPage - 1);
            void runSearch("button");
          }}
        >
          Prev
        </EuiButtonEmpty>
        <span>
          Page {currentPage} / {totalPages} (total {snapshot.page.total})
        </span>
        <EuiButtonEmpty
          onClick={() => {
            exportRowsToCsv(snapshot.rows, snapshot.columns, `search-${tenantId}-${Date.now()}.csv`);
          }}
        >
          Export CSV
        </EuiButtonEmpty>
        <EuiButtonEmpty
          isDisabled={currentPage >= totalPages}
          onClick={() => {
            store.setPage(currentPage + 1);
            void runSearch("button");
          }}
        >
          Next
        </EuiButtonEmpty>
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
            <div className="toolbar">
              <EuiButtonEmpty
                size="s"
                onClick={() => {
                  const hostName = String(readPath(selectedItem, "host.name") ?? "").trim();
                  if (!hostName) {
                    return;
                  }
                  store.setFilters({ ...snapshot.filters, "host.name": hostName });
                  refresh();
                  void runSearch("button");
                }}
              >
                Pivot host
              </EuiButtonEmpty>
              <EuiButtonEmpty
                size="s"
                onClick={() => {
                  const userName = String(readPath(selectedItem, "user.name") ?? "").trim();
                  if (!userName) {
                    return;
                  }
                  store.setFilters({ ...snapshot.filters, "user.name": userName });
                  refresh();
                  void runSearch("button");
                }}
              >
                Pivot user
              </EuiButtonEmpty>
              <EuiButtonEmpty
                size="s"
                onClick={() => {
                  const sourceIp = String(readPath(selectedItem, "source.ip") ?? "").trim();
                  if (!sourceIp) {
                    return;
                  }
                  store.setFilters({ ...snapshot.filters, "source.ip": sourceIp });
                  refresh();
                  void runSearch("button");
                }}
              >
                Pivot source.ip
              </EuiButtonEmpty>
            </div>
            <EuiButtonEmpty
              onClick={() => {
                store.closeDetailPanel();
                refresh();
              }}
            >
              Close
            </EuiButtonEmpty>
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

  const tenantOptions: EuiSelectOption[] = tenants.map((tenant) => ({
    value: tenant.id,
    text: tenant.name,
  }));
  const personaOptions: EuiSelectOption[] = DASHBOARD_PERSONAS.map((item) => ({
    value: item,
    text: item,
  }));
  const widgetOptions: EuiSelectOption[] = [
    { value: "", text: "Select..." },
    ...availableToAdd.map((widget) => ({ value: widget.id, text: widget.title })),
  ];

  return (
    <div className="layout">
      <header className="header">
        <h1>NGSix SIEM Dashboard</h1>
        <p>Shared shell with persona widgets, tenant scoping, and runtime layout persistence</p>
      </header>

      <section className="toolbar">
        <label>
          Tenant
          <EuiSelect options={tenantOptions} value={tenantId} onChange={(event) => setTenantId(event.target.value)} />
        </label>
        <label>
          Persona
          <EuiSelect
            options={personaOptions}
            value={persona}
            onChange={(event) => {
              setPersona(event.target.value as DashboardPersona);
              setNewWidgetId("");
            }}
          />
        </label>
      </section>

      <section className="toolbar">
        <label>
          Add widget
          <EuiSelect options={widgetOptions} value={newWidgetId} onChange={(event) => setNewWidgetId(event.target.value)} />
        </label>
        <EuiButton
          isDisabled={newWidgetId.length === 0}
          onClick={() => {
            if (!newWidgetId) {
              return;
            }
            updateWidgetIds([...widgetIds, newWidgetId]);
            setNewWidgetId("");
          }}
        >
          Add
        </EuiButton>
        <EuiButtonEmpty
          onClick={() => {
            const defaults = DASHBOARD_DEFAULT_WIDGET_IDS[persona].filter((id) => widgetById.has(id));
            const nextIds = defaults.length > 0 ? defaults : shellModel.widgets.map((widget) => widget.id);
            setWidgetIds(nextIds);
            clearPersistedDashboardLayout(tenantId, persona);
          }}
        >
          Reset layout
        </EuiButtonEmpty>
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
                <EuiButtonIcon
                  iconType="sortUp"
                  aria-label="move up"
                  isDisabled={index === 0}
                  onClick={() => {
                    const next = [...widgetIds];
                    const swap = next[index - 1]!;
                    next[index - 1] = next[index]!;
                    next[index] = swap;
                    updateWidgetIds(next);
                  }}
                />
                <EuiButtonIcon
                  iconType="sortDown"
                  aria-label="move down"
                  isDisabled={index === widgetIds.length - 1}
                  onClick={() => {
                    const next = [...widgetIds];
                    const swap = next[index + 1]!;
                    next[index + 1] = next[index]!;
                    next[index] = swap;
                    updateWidgetIds(next);
                  }}
                />
                <EuiButtonIcon
                  iconType="cross"
                  color="danger"
                  aria-label="remove widget"
                  onClick={() => {
                    updateWidgetIds(widgetIds.filter((item) => item !== widget.id));
                  }}
                />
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
          <EuiButtonEmpty size="xs" className="top-tab active">
            Security
          </EuiButtonEmpty>
        </nav>
        <EuiFieldSearch
          className="elastic-global-search"
          compressed
          placeholder="Find apps, content, and more."
          isClearable={false}
        />
        <div className="elastic-top-actions">
          <EuiButtonIcon className="top-icon" iconType="help" aria-label="help" />
          <EuiButtonIcon className="top-icon" iconType="apps" aria-label="apps" />
          <EuiButtonIcon className="top-user" iconType="user" aria-label="profile" />
        </div>
      </header>
      <div className="elastic-subbar">
        <div className="elastic-subbar-left">
          <EuiButtonIcon className="subbar-menu" iconType="menu" aria-label="menu" />
          <span className="subbar-chip subbar-chip-primary">Security</span>
          <span className="subbar-chip">All insights</span>
        </div>
        <div className="elastic-sub-actions">
          <EuiButtonEmpty className="subbar-link" size="xs">
            Add integrations
          </EuiButtonEmpty>
          <EuiButtonEmpty className="subbar-link" size="xs">
            AI Assistant
          </EuiButtonEmpty>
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
