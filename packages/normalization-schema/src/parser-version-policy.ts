export interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
}

export interface ParserPromotionRequest {
  candidateParserVersion: string;
  candidateSchemaVersion: string;
  activeParserVersion?: string | null;
  minimumSupportedSchemaVersion?: string;
}

export type PromotionRejectionReason =
  | "invalid_candidate_parser_version"
  | "invalid_candidate_schema_version"
  | "invalid_active_parser_version"
  | "invalid_minimum_supported_schema_version"
  | "parser_schema_incompatible"
  | "active_parser_incompatible"
  | "schema_version_below_minimum";

export interface ParserPromotionDecision {
  compatible: boolean;
  reason?: PromotionRejectionReason;
}

const SEMVER_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export function parseSemver(version: string): ParsedSemver | null {
  const trimmed = version.trim();
  const match = SEMVER_PATTERN.exec(trimmed);
  if (!match) {
    return null;
  }
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
  };
}

export function compareSemver(left: ParsedSemver, right: ParsedSemver): number {
  if (left.major !== right.major) {
    return left.major - right.major;
  }
  if (left.minor !== right.minor) {
    return left.minor - right.minor;
  }
  return left.patch - right.patch;
}

export function isParserSchemaSemverCompatible(
  parserVersion: string,
  schemaVersion: string,
): boolean {
  const parsedParser = parseSemver(parserVersion);
  const parsedSchema = parseSemver(schemaVersion);
  if (!parsedParser || !parsedSchema) {
    return false;
  }
  return parsedParser.major === parsedSchema.major;
}

export function evaluateParserPromotionCompatibility(
  request: ParserPromotionRequest,
): ParserPromotionDecision {
  const candidateParser = parseSemver(request.candidateParserVersion);
  if (!candidateParser) {
    return { compatible: false, reason: "invalid_candidate_parser_version" };
  }

  const candidateSchema = parseSemver(request.candidateSchemaVersion);
  if (!candidateSchema) {
    return { compatible: false, reason: "invalid_candidate_schema_version" };
  }

  if (candidateParser.major !== candidateSchema.major) {
    return { compatible: false, reason: "parser_schema_incompatible" };
  }

  if (request.activeParserVersion) {
    const activeParser = parseSemver(request.activeParserVersion);
    if (!activeParser) {
      return { compatible: false, reason: "invalid_active_parser_version" };
    }
    if (activeParser.major !== candidateParser.major || compareSemver(candidateParser, activeParser) < 0) {
      return { compatible: false, reason: "active_parser_incompatible" };
    }
  }

  if (request.minimumSupportedSchemaVersion) {
    const minimumSchema = parseSemver(request.minimumSupportedSchemaVersion);
    if (!minimumSchema) {
      return { compatible: false, reason: "invalid_minimum_supported_schema_version" };
    }
    if (candidateSchema.major !== minimumSchema.major || compareSemver(candidateSchema, minimumSchema) < 0) {
      return { compatible: false, reason: "schema_version_below_minimum" };
    }
  }

  return { compatible: true };
}
