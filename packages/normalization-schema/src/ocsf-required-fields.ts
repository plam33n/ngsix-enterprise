export const REQUIRED_OCSF_FIELDS = [
  "class_uid",
  "category_uid",
  "type_uid",
  "time",
  "metadata.version",
] as const;

export type RequiredOcsfField = (typeof REQUIRED_OCSF_FIELDS)[number];

export interface CanonicalFieldValidationResult {
  valid: boolean;
  missingFields: string[];
}

type CanonicalEvent = Record<string, unknown>;

function readPathValue(event: CanonicalEvent, path: string): unknown {
  const segments = path.split(".");
  let current: unknown = event;
  for (const segment of segments) {
    if (current === null || typeof current !== "object") {
      return undefined;
    }
    current = (current as Record<string, unknown>)[segment];
  }
  return current;
}

function isPresent(value: unknown): boolean {
  if (value === null || value === undefined) {
    return false;
  }
  if (typeof value === "string") {
    return value.trim().length > 0;
  }
  return true;
}

export function validateRequiredCanonicalFields(
  event: unknown,
  requiredFields: readonly string[] = REQUIRED_OCSF_FIELDS,
): CanonicalFieldValidationResult {
  if (event === null || typeof event !== "object") {
    return {
      valid: false,
      missingFields: [...requiredFields],
    };
  }

  const canonical = event as CanonicalEvent;
  const missingFields = requiredFields.filter((field) => !isPresent(readPathValue(canonical, field)));

  return {
    valid: missingFields.length === 0,
    missingFields,
  };
}
