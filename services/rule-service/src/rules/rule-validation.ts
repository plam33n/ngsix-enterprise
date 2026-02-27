export interface DetectionClause {
  field: string;
  equals: unknown;
}

export interface RuleDetectionDefinition {
  all?: DetectionClause[];
  any?: DetectionClause[];
}

export interface RuleDefinition {
  name: string;
  detection: RuleDetectionDefinition;
  minDryRunMatches?: number;
}

export interface DryRunResult {
  sampleSize: number;
  matchedCount: number;
}

export class RuleValidationError extends Error {
  readonly code = "RULE_VALIDATION_FAILED";

  constructor(message: string) {
    super(message);
  }
}

export class RuleDryRunError extends Error {
  readonly code = "RULE_DRY_RUN_FAILED";

  constructor(message: string) {
    super(message);
  }
}

function assertNonEmptyString(value: unknown, label: string): asserts value is string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new RuleValidationError(`${label} must be a non-empty string.`);
  }
}

function assertDetectionClauses(clauses: unknown, label: string): asserts clauses is DetectionClause[] {
  if (!Array.isArray(clauses) || clauses.length === 0) {
    throw new RuleValidationError(`${label} must contain at least one condition.`);
  }

  clauses.forEach((clause, index) => {
    if (typeof clause !== "object" || clause === null) {
      throw new RuleValidationError(`${label}[${index}] must be an object.`);
    }
    const candidate = clause as Record<string, unknown>;
    assertNonEmptyString(candidate.field, `${label}[${index}].field`);
    if (!Object.prototype.hasOwnProperty.call(candidate, "equals")) {
      throw new RuleValidationError(`${label}[${index}].equals is required.`);
    }
  });
}

export function validateRuleSyntax(definition: Record<string, unknown>): RuleDefinition {
  assertNonEmptyString(definition.name, "name");

  const detection = definition.detection;
  if (typeof detection !== "object" || detection === null) {
    throw new RuleValidationError("detection is required.");
  }
  const detectionRecord = detection as Record<string, unknown>;
  const hasAll = detectionRecord.all !== undefined;
  const hasAny = detectionRecord.any !== undefined;
  if (!hasAll && !hasAny) {
    throw new RuleValidationError("detection must define either all or any conditions.");
  }

  if (hasAll) {
    assertDetectionClauses(detectionRecord.all, "detection.all");
  }
  if (hasAny) {
    assertDetectionClauses(detectionRecord.any, "detection.any");
  }

  const minDryRunMatches = definition.minDryRunMatches;
  if (minDryRunMatches !== undefined && (!Number.isInteger(minDryRunMatches) || minDryRunMatches < 1)) {
    throw new RuleValidationError("minDryRunMatches must be a positive integer when provided.");
  }

  return {
    name: definition.name as string,
    detection: {
      all: detectionRecord.all as DetectionClause[] | undefined,
      any: detectionRecord.any as DetectionClause[] | undefined,
    },
    minDryRunMatches: minDryRunMatches as number | undefined,
  };
}

function matchesAll(event: Record<string, unknown>, clauses: DetectionClause[]): boolean {
  return clauses.every((clause) => event[clause.field] === clause.equals);
}

function matchesAny(event: Record<string, unknown>, clauses: DetectionClause[]): boolean {
  return clauses.some((clause) => event[clause.field] === clause.equals);
}

export function runRuleDryRun(
  rule: RuleDefinition,
  recentEvents: Array<Record<string, unknown>>,
  sampleLimit = 500,
): DryRunResult {
  const boundedEvents = recentEvents.slice(0, sampleLimit);
  const matchedCount = boundedEvents.reduce((count, event) => {
    const allMatched = rule.detection.all ? matchesAll(event, rule.detection.all) : true;
    const anyMatched = rule.detection.any ? matchesAny(event, rule.detection.any) : true;
    return allMatched && anyMatched ? count + 1 : count;
  }, 0);

  const minimum = rule.minDryRunMatches ?? 1;
  if (matchedCount < minimum) {
    throw new RuleDryRunError(
      `Dry-run matched ${matchedCount} events, below required minimum ${minimum}.`,
    );
  }

  return {
    sampleSize: boundedEvents.length,
    matchedCount,
  };
}
