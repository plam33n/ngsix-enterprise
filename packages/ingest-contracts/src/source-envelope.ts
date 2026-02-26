import { IngestSourceType } from "./source-types";

export interface SourceAttributedRawEnvelope {
  tenantId: string;
  sourceType: IngestSourceType;
  sourceId: string;
  receivedAt: string;
  rawPayload: Record<string, unknown> | string;
  parserVersionHint?: string;
}
