export type SavedViewDensity = "compact" | "comfortable";

export type SavedViewSortDirection = "asc" | "desc";

export interface SavedViewSort {
  field: string;
  direction: SavedViewSortDirection;
}

export interface RelativeTimeRange {
  amount: number;
  unit: "minutes" | "hours" | "days";
}

export interface SavedViewPayload {
  query: string;
  filters: Record<string, string | number | boolean | string[]>;
  columns: string[];
  sort: SavedViewSort[];
  density: SavedViewDensity;
  timeRange: RelativeTimeRange;
}

export interface SavedView {
  id: string;
  tenantId: string;
  userId: string | null;
  name: string;
  payload: SavedViewPayload;
  isSystemDefault: boolean;
  isPersonalDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SavedViewScope {
  tenantId: string;
  userId: string;
}

export interface CreateSavedViewInput extends SavedViewScope {
  name: string;
  payload: SavedViewPayload;
  setAsDefault?: boolean;
}

export interface UpdateSavedViewInput extends SavedViewScope {
  viewId: string;
  name?: string;
  payload?: SavedViewPayload;
}

export interface SavedViewStore {
  createPersonalView(input: CreateSavedViewInput): SavedView;
  listPersonalViews(scope: SavedViewScope): SavedView[];
  updatePersonalView(input: UpdateSavedViewInput): SavedView;
  deletePersonalView(scope: SavedViewScope, viewId: string): boolean;
  setPersonalDefault(scope: SavedViewScope, viewId: string | null): SavedView | null;
  loadDefaultView(scope: SavedViewScope): SavedView | null;
  upsertSystemDefault(tenantId: string, view: Omit<CreateSavedViewInput, "tenantId" | "userId">): SavedView;
}

export class SavedViewStoreValidationError extends Error {
  readonly code = "SAVED_VIEW_VALIDATION_FAILED";

  constructor(message: string) {
    super(message);
    this.name = "SavedViewStoreValidationError";
  }
}

export class SavedViewNotFoundError extends Error {
  readonly code = "SAVED_VIEW_NOT_FOUND";

  constructor(viewId: string) {
    super(`saved view ${viewId} was not found in the requested scope`);
    this.name = "SavedViewNotFoundError";
  }
}

export class SavedViewAccessDeniedError extends Error {
  readonly code = "SAVED_VIEW_ACCESS_DENIED";

  constructor(viewId: string) {
    super(`saved view ${viewId} is not owned by the requesting user`);
    this.name = "SavedViewAccessDeniedError";
  }
}

function clonePayload(payload: SavedViewPayload): SavedViewPayload {
  return {
    query: payload.query,
    filters: { ...payload.filters },
    columns: [...payload.columns],
    sort: payload.sort.map((item) => ({ ...item })),
    density: payload.density,
    timeRange: { ...payload.timeRange },
  };
}

function cloneSavedView(view: SavedView): SavedView {
  return {
    ...view,
    payload: clonePayload(view.payload),
  };
}

function normalizeNonEmpty(value: string, field: string): string {
  const normalized = value.trim();
  if (!normalized) {
    throw new SavedViewStoreValidationError(`${field} is required`);
  }
  return normalized;
}

function validatePayload(payload: SavedViewPayload): SavedViewPayload {
  if (!Number.isFinite(payload.timeRange.amount) || payload.timeRange.amount <= 0) {
    throw new SavedViewStoreValidationError("timeRange.amount must be a positive number");
  }
  return clonePayload(payload);
}

function toPersonalNameKey(tenantId: string, userId: string, name: string): string {
  return `${tenantId}:${userId}:${name.toLowerCase()}`;
}

interface StoreDependencies {
  now?: () => string;
  idGenerator?: () => string;
}

export class InMemorySavedViewStore implements SavedViewStore {
  private readonly byId = new Map<string, SavedView>();
  private readonly personalNameIndex = new Map<string, string>();
  private readonly personalDefaults = new Map<string, string>();
  private readonly systemDefaults = new Map<string, string>();
  private idCounter = 0;
  private readonly now: () => string;
  private readonly idGenerator: () => string;

  constructor(dependencies: StoreDependencies = {}) {
    this.now = dependencies.now ?? (() => new Date().toISOString());
    this.idGenerator = dependencies.idGenerator ?? (() => {
      this.idCounter += 1;
      return `saved-view-${this.idCounter}`;
    });
  }

  createPersonalView(input: CreateSavedViewInput): SavedView {
    const tenantId = normalizeNonEmpty(input.tenantId, "tenantId");
    const userId = normalizeNonEmpty(input.userId, "userId");
    const name = normalizeNonEmpty(input.name, "name");
    const payload = validatePayload(input.payload);
    const indexKey = toPersonalNameKey(tenantId, userId, name);
    if (this.personalNameIndex.has(indexKey)) {
      throw new SavedViewStoreValidationError(`saved view ${name} already exists`);
    }

    const now = this.now();
    const view: SavedView = {
      id: this.idGenerator(),
      tenantId,
      userId,
      name,
      payload,
      isSystemDefault: false,
      isPersonalDefault: false,
      createdAt: now,
      updatedAt: now,
    };

    this.byId.set(view.id, view);
    this.personalNameIndex.set(indexKey, view.id);

    if (input.setAsDefault === true) {
      this.setPersonalDefault({ tenantId, userId }, view.id);
    }

    return cloneSavedView(this.byId.get(view.id) as SavedView);
  }

  listPersonalViews(scope: SavedViewScope): SavedView[] {
    return this.getPersonalViews(scope.tenantId, scope.userId).map(cloneSavedView);
  }

  updatePersonalView(input: UpdateSavedViewInput): SavedView {
    const view = this.requirePersonalView(input, input.viewId);
    const nextName = input.name ? normalizeNonEmpty(input.name, "name") : view.name;

    if (nextName !== view.name) {
      const priorNameKey = toPersonalNameKey(view.tenantId, view.userId as string, view.name);
      const nextNameKey = toPersonalNameKey(view.tenantId, view.userId as string, nextName);
      const existing = this.personalNameIndex.get(nextNameKey);
      if (existing && existing !== view.id) {
        throw new SavedViewStoreValidationError(`saved view ${nextName} already exists`);
      }
      this.personalNameIndex.delete(priorNameKey);
      this.personalNameIndex.set(nextNameKey, view.id);
      view.name = nextName;
    }

    if (input.payload) {
      view.payload = validatePayload(input.payload);
    }
    view.updatedAt = this.now();
    return cloneSavedView(view);
  }

  deletePersonalView(scope: SavedViewScope, viewId: string): boolean {
    const view = this.requirePersonalView(scope, viewId);
    this.byId.delete(view.id);
    this.personalNameIndex.delete(toPersonalNameKey(view.tenantId, view.userId as string, view.name));
    const defaultKey = this.toPersonalDefaultKey(scope.tenantId, scope.userId);
    if (this.personalDefaults.get(defaultKey) === view.id) {
      this.personalDefaults.delete(defaultKey);
    }
    return true;
  }

  setPersonalDefault(scope: SavedViewScope, viewId: string | null): SavedView | null {
    const key = this.toPersonalDefaultKey(scope.tenantId, scope.userId);
    if (viewId === null) {
      this.personalDefaults.delete(key);
      return null;
    }

    const view = this.requirePersonalView(scope, viewId);
    const previousDefaultId = this.personalDefaults.get(key);
    if (previousDefaultId && previousDefaultId !== view.id) {
      const previous = this.byId.get(previousDefaultId);
      if (previous) {
        previous.isPersonalDefault = false;
      }
    }

    view.isPersonalDefault = true;
    view.updatedAt = this.now();
    this.personalDefaults.set(key, view.id);
    return cloneSavedView(view);
  }

  loadDefaultView(scope: SavedViewScope): SavedView | null {
    const personal = this.personalDefaults.get(this.toPersonalDefaultKey(scope.tenantId, scope.userId));
    if (personal) {
      const view = this.byId.get(personal);
      if (view) {
        return cloneSavedView(view);
      }
    }

    const system = this.systemDefaults.get(scope.tenantId);
    if (!system) {
      return null;
    }
    const view = this.byId.get(system);
    return view ? cloneSavedView(view) : null;
  }

  upsertSystemDefault(
    tenantId: string,
    viewInput: Omit<CreateSavedViewInput, "tenantId" | "userId">,
  ): SavedView {
    const normalizedTenantId = normalizeNonEmpty(tenantId, "tenantId");
    const name = normalizeNonEmpty(viewInput.name, "name");
    const payload = validatePayload(viewInput.payload);
    const existingId = this.systemDefaults.get(normalizedTenantId);

    if (existingId) {
      const existing = this.byId.get(existingId);
      if (existing) {
        existing.name = name;
        existing.payload = payload;
        existing.isSystemDefault = true;
        existing.isPersonalDefault = false;
        existing.updatedAt = this.now();
        return cloneSavedView(existing);
      }
    }

    const now = this.now();
    const view: SavedView = {
      id: this.idGenerator(),
      tenantId: normalizedTenantId,
      userId: null,
      name,
      payload,
      isSystemDefault: true,
      isPersonalDefault: false,
      createdAt: now,
      updatedAt: now,
    };
    this.byId.set(view.id, view);
    this.systemDefaults.set(normalizedTenantId, view.id);
    return cloneSavedView(view);
  }

  private getPersonalViews(tenantId: string, userId: string): SavedView[] {
    return [...this.byId.values()]
      .filter((view) => view.tenantId === tenantId && view.userId === userId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  private requirePersonalView(scope: SavedViewScope, viewId: string): SavedView {
    const view = this.byId.get(viewId);
    if (!view || view.tenantId !== scope.tenantId) {
      throw new SavedViewNotFoundError(viewId);
    }
    if (view.userId !== scope.userId) {
      throw new SavedViewAccessDeniedError(viewId);
    }
    return view;
  }

  private toPersonalDefaultKey(tenantId: string, userId: string): string {
    return `${tenantId}:${userId}`;
  }
}
