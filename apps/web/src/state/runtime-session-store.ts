export interface RuntimeWorkflowState {
  savedSearchId: string | null;
  alertFilterId: string | null;
  caseDraftId: string | null;
}

export interface RuntimeStateStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export class InMemoryRuntimeStateStorage implements RuntimeStateStorage {
  private readonly data = new Map<string, string>();

  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
}

function storageKey(tenantId: string, userId: string): string {
  return `runtime-workflow:${tenantId}:${userId}`;
}

const DEFAULT_STATE: RuntimeWorkflowState = {
  savedSearchId: null,
  alertFilterId: null,
  caseDraftId: null,
};

function parseState(raw: string | null): RuntimeWorkflowState {
  if (!raw) {
    return { ...DEFAULT_STATE };
  }

  try {
    const parsed = JSON.parse(raw) as Partial<RuntimeWorkflowState>;
    return {
      savedSearchId: typeof parsed.savedSearchId === "string" ? parsed.savedSearchId : null,
      alertFilterId: typeof parsed.alertFilterId === "string" ? parsed.alertFilterId : null,
      caseDraftId: typeof parsed.caseDraftId === "string" ? parsed.caseDraftId : null,
    };
  } catch {
    return { ...DEFAULT_STATE };
  }
}

export class RuntimeSessionStore {
  private readonly key: string;
  private readonly storage: RuntimeStateStorage;
  private state: RuntimeWorkflowState;

  constructor(input: { tenantId: string; userId: string; storage: RuntimeStateStorage }) {
    this.key = storageKey(input.tenantId, input.userId);
    this.storage = input.storage;
    this.state = parseState(this.storage.getItem(this.key));
  }

  getSnapshot(): RuntimeWorkflowState {
    return { ...this.state };
  }

  setSavedSearch(savedSearchId: string): void {
    this.state.savedSearchId = savedSearchId;
    this.persist();
  }

  setAlertFilter(alertFilterId: string): void {
    this.state.alertFilterId = alertFilterId;
    this.persist();
  }

  setCaseDraft(caseDraftId: string): void {
    this.state.caseDraftId = caseDraftId;
    this.persist();
  }

  private persist(): void {
    this.storage.setItem(this.key, JSON.stringify(this.state));
  }
}
