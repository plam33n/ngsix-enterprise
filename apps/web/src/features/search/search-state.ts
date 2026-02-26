import { ActiveTenantStore } from "../../state/active-tenant-store";

export type SearchDensity = "compact" | "comfortable";

export type RelativeTimeUnit = "minutes" | "hours" | "days";

export interface RelativeTimeRange {
  amount: number;
  unit: RelativeTimeUnit;
}

export interface SearchSort {
  field: string;
  direction: "asc" | "desc";
}

export interface RightPanelContext {
  eventId: string | null;
  tab: "overview" | "timeline" | "related";
}

export interface SavedSearchViewData {
  query: string;
  filters: Record<string, string | string[]>;
  columns: string[];
  sort: SearchSort[];
  density: SearchDensity;
  timeRange: RelativeTimeRange;
  filterChips: string[];
}

export interface SavedSearchView extends SavedSearchViewData {
  id: string;
  tenantId: string;
  userId: string;
  name: string;
}

export interface SearchStateSnapshot extends SavedSearchViewData {
  activeTenantId: string | null;
  rightPanel: RightPanelContext;
}

interface StoreDependencies {
  now?: () => string;
  idGenerator?: () => string;
}

function cloneSort(sort: SearchSort[]): SearchSort[] {
  return sort.map((item) => ({ ...item }));
}

function cloneSavedData(data: SavedSearchViewData): SavedSearchViewData {
  return {
    query: data.query,
    filters: { ...data.filters },
    columns: [...data.columns],
    sort: cloneSort(data.sort),
    density: data.density,
    timeRange: { ...data.timeRange },
    filterChips: [...data.filterChips],
  };
}

function defaultSearchData(): SavedSearchViewData {
  return {
    query: "",
    filters: {},
    columns: ["time", "event.dataset", "host.name"],
    sort: [{ field: "time", direction: "desc" }],
    density: "compact",
    timeRange: { amount: 24, unit: "hours" },
    filterChips: [],
  };
}

function defaultPanelContext(): RightPanelContext {
  return {
    eventId: null,
    tab: "overview",
  };
}

function toTenantUserKey(tenantId: string, userId: string): string {
  return `${tenantId}:${userId}`;
}

function cloneSavedView(view: SavedSearchView): SavedSearchView {
  return {
    ...view,
    filters: { ...view.filters },
    columns: [...view.columns],
    sort: cloneSort(view.sort),
    timeRange: { ...view.timeRange },
    filterChips: [...view.filterChips],
  };
}

export class SearchStateStore {
  private readonly activeTenantStore: ActiveTenantStore;
  private readonly savedViews = new Map<string, SavedSearchView>();
  private readonly defaultViewByTenantUser = new Map<string, string>();
  private readonly now: () => string;
  private readonly idGenerator: () => string;
  private idCounter = 0;
  private state: SearchStateSnapshot;

  constructor(activeTenantStore: ActiveTenantStore, dependencies: StoreDependencies = {}) {
    this.activeTenantStore = activeTenantStore;
    this.now = dependencies.now ?? (() => new Date().toISOString());
    this.idGenerator = dependencies.idGenerator ?? (() => {
      this.idCounter += 1;
      return `saved-search-view-${this.idCounter}`;
    });
    this.state = {
      activeTenantId: this.activeTenantStore.getSnapshot().activeTenantId,
      ...defaultSearchData(),
      rightPanel: defaultPanelContext(),
    };
  }

  getSnapshot(): SearchStateSnapshot {
    return {
      activeTenantId: this.state.activeTenantId,
      ...cloneSavedData(this.state),
      rightPanel: { ...this.state.rightPanel },
    };
  }

  refreshActiveTenant(): string {
    const activeTenantId = this.activeTenantStore.getSnapshot().activeTenantId;
    if (!activeTenantId) {
      throw new Error("active tenant context is required for search state operations");
    }
    this.state.activeTenantId = activeTenantId;
    return activeTenantId;
  }

  setQuery(query: string): void {
    this.state.query = query;
  }

  setFilters(filters: Record<string, string | string[]>): void {
    this.state.filters = { ...filters };
    this.state.filterChips = this.toFilterChips(filters);
  }

  setColumns(columns: string[]): void {
    this.state.columns = [...columns];
  }

  setSort(sort: SearchSort[]): void {
    this.state.sort = cloneSort(sort);
  }

  setDensity(density: SearchDensity): void {
    this.state.density = density;
  }

  setTimeRange(timeRange: RelativeTimeRange): void {
    this.state.timeRange = { ...timeRange };
  }

  setRightPanel(context: RightPanelContext): void {
    this.state.rightPanel = { ...context };
  }

  saveView(name: string, userId: string, setAsDefault = false): SavedSearchView {
    const tenantId = this.refreshActiveTenant();
    const view: SavedSearchView = {
      id: this.idGenerator(),
      tenantId,
      userId,
      name,
      ...cloneSavedData(this.state),
    };
    this.savedViews.set(view.id, view);
    if (setAsDefault) {
      this.defaultViewByTenantUser.set(toTenantUserKey(tenantId, userId), view.id);
    }
    this.now();
    return cloneSavedView(view);
  }

  listViews(tenantId: string, userId: string): SavedSearchView[] {
    return [...this.savedViews.values()]
      .filter((view) => view.tenantId === tenantId && view.userId === userId)
      .map(cloneSavedView);
  }

  setDefaultView(tenantId: string, userId: string, viewId: string | null): SavedSearchView | null {
    const key = toTenantUserKey(tenantId, userId);
    if (viewId === null) {
      this.defaultViewByTenantUser.delete(key);
      return null;
    }

    const view = this.savedViews.get(viewId);
    if (!view || view.tenantId !== tenantId || view.userId !== userId) {
      throw new Error(`saved view ${viewId} is not available in tenant/user scope`);
    }
    this.defaultViewByTenantUser.set(key, viewId);
    return cloneSavedView(view);
  }

  loadDefaultView(tenantId: string, userId: string): SavedSearchView | null {
    const id = this.defaultViewByTenantUser.get(toTenantUserKey(tenantId, userId));
    if (!id) {
      return null;
    }
    const view = this.savedViews.get(id);
    if (!view) {
      return null;
    }
    return cloneSavedView(view);
  }

  applySavedView(view: SavedSearchView): void {
    const activeTenantId = this.refreshActiveTenant();
    if (view.tenantId !== activeTenantId) {
      throw new Error(`saved view tenant ${view.tenantId} does not match active tenant ${activeTenantId}`);
    }

    this.state.query = view.query;
    this.state.filters = { ...view.filters };
    this.state.columns = [...view.columns];
    this.state.sort = cloneSort(view.sort);
    this.state.density = view.density;
    this.state.timeRange = { ...view.timeRange };
    this.state.filterChips = [...view.filterChips];
  }

  private toFilterChips(filters: Record<string, string | string[]>): string[] {
    const chips: string[] = [];
    for (const [field, value] of Object.entries(filters)) {
      if (Array.isArray(value)) {
        chips.push(`${field}:${value.join("|")}`);
      } else {
        chips.push(`${field}:${value}`);
      }
    }
    return chips;
  }
}
