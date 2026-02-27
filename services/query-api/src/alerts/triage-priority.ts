export interface TriagePriorityWeights {
  severity: number;
  recency: number;
  dedupe: number;
  recencyWindowMinutes: number;
  maxSeverity: number;
  dedupeSaturation: number;
}

export interface TriagePriorityInput {
  alertId: string;
  severity: number;
  createdAt: string;
  dedupeCount: number;
}

export interface TriagePriorityResult {
  score: number;
  sortTuple: readonly [number, number, number, string];
  components: {
    severity: number;
    recency: number;
    dedupe: number;
  };
}

export const DEFAULT_TRIAGE_PRIORITY_WEIGHTS: TriagePriorityWeights = {
  severity: 0.6,
  recency: 0.3,
  dedupe: 0.1,
  recencyWindowMinutes: 120,
  maxSeverity: 5,
  dedupeSaturation: 20,
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round(value: number): number {
  return Number(value.toFixed(6));
}

function severityComponent(input: TriagePriorityInput, weights: TriagePriorityWeights): number {
  const normalized = clamp(input.severity, 0, weights.maxSeverity) / weights.maxSeverity;
  return round(normalized * weights.severity);
}

function recencyComponent(
  input: TriagePriorityInput,
  nowEpochMs: number,
  weights: TriagePriorityWeights,
): number {
  const createdEpochMs = new Date(input.createdAt).getTime();
  const ageMs = Math.max(0, nowEpochMs - createdEpochMs);
  const windowMs = Math.max(1, weights.recencyWindowMinutes) * 60 * 1000;
  const normalized = clamp(1 - ageMs / windowMs, 0, 1);
  return round(normalized * weights.recency);
}

function dedupeComponent(input: TriagePriorityInput, weights: TriagePriorityWeights): number {
  const normalized = clamp(input.dedupeCount, 0, weights.dedupeSaturation) / weights.dedupeSaturation;
  return round(normalized * weights.dedupe);
}

export function computeTriagePriority(
  input: TriagePriorityInput,
  options?: {
    now?: Date;
    weights?: Partial<TriagePriorityWeights>;
  },
): TriagePriorityResult {
  const nowEpochMs = (options?.now ?? new Date()).getTime();
  const weights: TriagePriorityWeights = {
    ...DEFAULT_TRIAGE_PRIORITY_WEIGHTS,
    ...(options?.weights ?? {}),
  };

  const severity = severityComponent(input, weights);
  const recency = recencyComponent(input, nowEpochMs, weights);
  const dedupe = dedupeComponent(input, weights);
  const score = round(severity + recency + dedupe);
  const createdAtEpoch = new Date(input.createdAt).getTime();

  return {
    score,
    sortTuple: [score, input.severity, createdAtEpoch, input.alertId] as const,
    components: {
      severity,
      recency,
      dedupe,
    },
  };
}
