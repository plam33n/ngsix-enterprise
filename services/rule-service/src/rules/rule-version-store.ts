export interface VersionMetadata {
  version: number;
  createdBy: string;
  createdAt: string;
  activatedAt?: string;
  deactivatedAt?: string;
}

export interface ActivePointerToken {
  seqNo: number;
  primaryTerm: number;
}

export interface ActiveVersionPointer extends ActivePointerToken {
  version: number | null;
  updatedAt: string;
  updatedBy: string;
}

export interface RuleVersionRecord<TRule = Record<string, unknown>> {
  tenantId: string;
  ruleId: string;
  definition: TRule;
  metadata: VersionMetadata;
}

export interface RulePackVersionRecord<TPack = Record<string, unknown>> {
  tenantId: string;
  packId: string;
  definition: TPack;
  metadata: VersionMetadata;
}

export interface CreateRuleDraftInput<TRule = Record<string, unknown>> {
  tenantId: string;
  ruleId: string;
  definition: TRule;
  createdBy: string;
  createdAt?: string;
}

export interface CreateRulePackDraftInput<TPack = Record<string, unknown>> {
  tenantId: string;
  packId: string;
  definition: TPack;
  createdBy: string;
  createdAt?: string;
}

export interface ActivateVersionInput {
  tenantId: string;
  id: string;
  version: number;
  actor: string;
  occurredAt?: string;
  expectedPointer?: ActivePointerToken;
}

export interface DeactivateVersionInput {
  tenantId: string;
  id: string;
  actor: string;
  occurredAt?: string;
  expectedPointer?: ActivePointerToken;
}

export class PointerConflictError extends Error {
  readonly code = "ACTIVE_POINTER_CONFLICT";

  constructor(message = "Active pointer was modified by another request.") {
    super(message);
  }
}

class NotFoundError extends Error {
  readonly code = "VERSION_NOT_FOUND";

  constructor(message: string) {
    super(message);
  }
}

type VersionEntity<TVersion> = {
  versions: TVersion[];
  active: ActiveVersionPointer;
};

function initialPointer(): ActiveVersionPointer {
  return {
    version: null,
    seqNo: 0,
    primaryTerm: 1,
    updatedAt: "",
    updatedBy: "system",
  };
}

function assertExpectedPointer(
  pointer: ActiveVersionPointer,
  expected?: ActivePointerToken,
): void {
  if (!expected) {
    return;
  }

  if (pointer.seqNo !== expected.seqNo || pointer.primaryTerm !== expected.primaryTerm) {
    throw new PointerConflictError();
  }
}

function clonePointer(pointer: ActiveVersionPointer): ActiveVersionPointer {
  return { ...pointer };
}

function cloneRuleVersion<TRule>(version: RuleVersionRecord<TRule>): RuleVersionRecord<TRule> {
  return {
    ...version,
    definition: { ...version.definition },
    metadata: { ...version.metadata },
  };
}

function clonePackVersion<TPack>(version: RulePackVersionRecord<TPack>): RulePackVersionRecord<TPack> {
  return {
    ...version,
    definition: { ...version.definition },
    metadata: { ...version.metadata },
  };
}

export class InMemoryRuleVersionStore {
  private readonly ruleEntities = new Map<string, VersionEntity<RuleVersionRecord>>();
  private readonly packEntities = new Map<string, VersionEntity<RulePackVersionRecord>>();

  createRuleDraft(input: CreateRuleDraftInput): RuleVersionRecord {
    const key = `${input.tenantId}:${input.ruleId}`;
    const entity = this.ruleEntities.get(key) ?? {
      versions: [],
      active: initialPointer(),
    };
    const version = entity.versions.length + 1;
    const draft: RuleVersionRecord = {
      tenantId: input.tenantId,
      ruleId: input.ruleId,
      definition: { ...input.definition },
      metadata: {
        version,
        createdBy: input.createdBy,
        createdAt: input.createdAt ?? new Date().toISOString(),
      },
    };

    entity.versions = [...entity.versions, draft];
    this.ruleEntities.set(key, entity);
    return cloneRuleVersion(draft);
  }

  listRuleVersions(tenantId: string, ruleId: string): RuleVersionRecord[] {
    const key = `${tenantId}:${ruleId}`;
    const entity = this.ruleEntities.get(key);
    if (!entity) {
      return [];
    }
    return entity.versions.map((version) => cloneRuleVersion(version));
  }

  getRuleActivePointer(tenantId: string, ruleId: string): ActiveVersionPointer {
    const key = `${tenantId}:${ruleId}`;
    const entity = this.ruleEntities.get(key);
    return clonePointer(entity?.active ?? initialPointer());
  }

  activateRuleVersion(input: ActivateVersionInput): ActiveVersionPointer {
    const key = `${input.tenantId}:${input.id}`;
    const entity = this.ruleEntities.get(key);
    if (!entity) {
      throw new NotFoundError("Rule version does not exist.");
    }

    const target = entity.versions.find((version) => version.metadata.version === input.version);
    if (!target) {
      throw new NotFoundError("Rule version does not exist.");
    }

    assertExpectedPointer(entity.active, input.expectedPointer);

    const occurredAt = input.occurredAt ?? new Date().toISOString();
    target.metadata = {
      ...target.metadata,
      activatedAt: occurredAt,
      deactivatedAt: undefined,
    };

    entity.active = {
      version: input.version,
      seqNo: entity.active.seqNo + 1,
      primaryTerm: entity.active.primaryTerm,
      updatedAt: occurredAt,
      updatedBy: input.actor,
    };
    return clonePointer(entity.active);
  }

  deactivateRule(input: DeactivateVersionInput): ActiveVersionPointer {
    const key = `${input.tenantId}:${input.id}`;
    const entity = this.ruleEntities.get(key);
    if (!entity) {
      throw new NotFoundError("Rule does not exist.");
    }

    assertExpectedPointer(entity.active, input.expectedPointer);

    const occurredAt = input.occurredAt ?? new Date().toISOString();
    const currentVersion = entity.active.version;
    if (currentVersion !== null) {
      const current = entity.versions.find((version) => version.metadata.version === currentVersion);
      if (current) {
        current.metadata = {
          ...current.metadata,
          deactivatedAt: occurredAt,
        };
      }
    }

    entity.active = {
      version: null,
      seqNo: entity.active.seqNo + 1,
      primaryTerm: entity.active.primaryTerm,
      updatedAt: occurredAt,
      updatedBy: input.actor,
    };
    return clonePointer(entity.active);
  }

  createRulePackDraft(input: CreateRulePackDraftInput): RulePackVersionRecord {
    const key = `${input.tenantId}:${input.packId}`;
    const entity = this.packEntities.get(key) ?? {
      versions: [],
      active: initialPointer(),
    };
    const version = entity.versions.length + 1;
    const draft: RulePackVersionRecord = {
      tenantId: input.tenantId,
      packId: input.packId,
      definition: { ...input.definition },
      metadata: {
        version,
        createdBy: input.createdBy,
        createdAt: input.createdAt ?? new Date().toISOString(),
      },
    };

    entity.versions = [...entity.versions, draft];
    this.packEntities.set(key, entity);
    return clonePackVersion(draft);
  }

  listRulePackVersions(tenantId: string, packId: string): RulePackVersionRecord[] {
    const key = `${tenantId}:${packId}`;
    const entity = this.packEntities.get(key);
    if (!entity) {
      return [];
    }
    return entity.versions.map((version) => clonePackVersion(version));
  }

  getRulePackActivePointer(tenantId: string, packId: string): ActiveVersionPointer {
    const key = `${tenantId}:${packId}`;
    const entity = this.packEntities.get(key);
    return clonePointer(entity?.active ?? initialPointer());
  }

  activateRulePackVersion(input: ActivateVersionInput): ActiveVersionPointer {
    const key = `${input.tenantId}:${input.id}`;
    const entity = this.packEntities.get(key);
    if (!entity) {
      throw new NotFoundError("Rule pack version does not exist.");
    }

    const target = entity.versions.find((version) => version.metadata.version === input.version);
    if (!target) {
      throw new NotFoundError("Rule pack version does not exist.");
    }

    assertExpectedPointer(entity.active, input.expectedPointer);

    const occurredAt = input.occurredAt ?? new Date().toISOString();
    target.metadata = {
      ...target.metadata,
      activatedAt: occurredAt,
      deactivatedAt: undefined,
    };

    entity.active = {
      version: input.version,
      seqNo: entity.active.seqNo + 1,
      primaryTerm: entity.active.primaryTerm,
      updatedAt: occurredAt,
      updatedBy: input.actor,
    };
    return clonePointer(entity.active);
  }

  deactivateRulePack(input: DeactivateVersionInput): ActiveVersionPointer {
    const key = `${input.tenantId}:${input.id}`;
    const entity = this.packEntities.get(key);
    if (!entity) {
      throw new NotFoundError("Rule pack does not exist.");
    }

    assertExpectedPointer(entity.active, input.expectedPointer);

    const occurredAt = input.occurredAt ?? new Date().toISOString();
    const currentVersion = entity.active.version;
    if (currentVersion !== null) {
      const current = entity.versions.find((version) => version.metadata.version === currentVersion);
      if (current) {
        current.metadata = {
          ...current.metadata,
          deactivatedAt: occurredAt,
        };
      }
    }

    entity.active = {
      version: null,
      seqNo: entity.active.seqNo + 1,
      primaryTerm: entity.active.primaryTerm,
      updatedAt: occurredAt,
      updatedBy: input.actor,
    };
    return clonePointer(entity.active);
  }
}
