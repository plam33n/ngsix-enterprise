const MILLIS_PER_DAY = 24 * 60 * 60 * 1000;

export interface TierTimeRangeInput {
  from: string;
  to: string;
}

export interface TierRoutingPolicy {
  hotDays: number;
  warmDays: number;
  coldDays: number;
  hotAlias: string;
  warmAlias: string;
  coldAlias: string;
}

export interface TierRouteResolution {
  indexPattern: string;
  tiers: Array<"hot" | "warm" | "cold">;
  requestedRange: {
    from: string;
    to: string;
  };
}

const DEFAULT_POLICY: TierRoutingPolicy = {
  hotDays: 7,
  warmDays: 30,
  coldDays: 90,
  hotAlias: "normalized-events-hot",
  warmAlias: "normalized-events-warm",
  coldAlias: "normalized-events-cold",
};

function overlap(
  queryFromMs: number,
  queryToMs: number,
  windowFromMs: number,
  windowToMs: number,
): boolean {
  return queryFromMs <= windowToMs && queryToMs >= windowFromMs;
}

export function resolveTierRoute(
  timeRange: TierTimeRangeInput,
  nowInput: Date = new Date(),
  policyInput: Partial<TierRoutingPolicy> = {},
): TierRouteResolution {
  const policy = { ...DEFAULT_POLICY, ...policyInput };
  const queryFromMs = Date.parse(timeRange.from);
  const queryToMs = Date.parse(timeRange.to);

  if (!Number.isFinite(queryFromMs) || !Number.isFinite(queryToMs)) {
    throw new Error("time range must include valid ISO dates");
  }
  if (queryFromMs > queryToMs) {
    throw new Error("time range from must be before or equal to to");
  }

  const nowMs = nowInput.getTime();
  const hotFromMs = nowMs - policy.hotDays * MILLIS_PER_DAY;
  const warmFromMs = nowMs - policy.warmDays * MILLIS_PER_DAY;
  const coldFromMs = nowMs - policy.coldDays * MILLIS_PER_DAY;

  const tiers: Array<"hot" | "warm" | "cold"> = [];
  const aliases: string[] = [];

  if (overlap(queryFromMs, queryToMs, hotFromMs, nowMs)) {
    tiers.push("hot");
    aliases.push(policy.hotAlias);
  }
  if (overlap(queryFromMs, queryToMs, warmFromMs, hotFromMs)) {
    tiers.push("warm");
    aliases.push(policy.warmAlias);
  }
  if (overlap(queryFromMs, queryToMs, coldFromMs, warmFromMs)) {
    tiers.push("cold");
    aliases.push(policy.coldAlias);
  }

  if (aliases.length === 0) {
    tiers.push("hot");
    aliases.push(policy.hotAlias);
  }

  return {
    indexPattern: aliases.join(","),
    tiers,
    requestedRange: {
      from: timeRange.from,
      to: timeRange.to,
    },
  };
}
