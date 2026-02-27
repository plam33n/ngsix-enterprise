import { createHash } from "node:crypto";

export interface HashChainLink {
  batchIndex: number;
  previousHash: string | null;
  batchHash: string;
  recordCount: number;
}

export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }

  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }

  const entries = Object.entries(value as Record<string, unknown>).sort(([left], [right]) =>
    left.localeCompare(right),
  );

  const normalized = entries.map(([key, item]) => `${JSON.stringify(key)}:${stableStringify(item)}`);
  return `{${normalized.join(",")}}`;
}

export function computeBatchHash(records: readonly unknown[], previousHash: string | null = null): string {
  const payload = stableStringify({
    previousHash,
    records,
  });

  return createHash("sha256").update(payload).digest("hex");
}

export function buildHashChain(batches: readonly unknown[][]): HashChainLink[] {
  const chain: HashChainLink[] = [];
  let previousHash: string | null = null;

  for (let index = 0; index < batches.length; index += 1) {
    const records = batches[index] ?? [];
    const batchHash = computeBatchHash(records, previousHash);

    chain.push({
      batchIndex: index,
      previousHash,
      batchHash,
      recordCount: records.length,
    });

    previousHash = batchHash;
  }

  return chain;
}
