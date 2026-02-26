export const INGEST_SOURCE_TYPES = [
  "syslog",
  "windows_event",
  "cloud_audit",
  "edr",
] as const;

export type IngestSourceType = (typeof INGEST_SOURCE_TYPES)[number];

export const MANDATORY_DAY1_SOURCES = [...INGEST_SOURCE_TYPES] as const;
