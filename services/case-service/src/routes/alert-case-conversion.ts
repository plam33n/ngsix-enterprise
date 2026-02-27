import { EvidenceRef, EvidenceRefInput, createEvidenceRef, toEvidenceCitation } from "../domain/evidence-ref";
import { InMemoryCaseStore } from "../store/case-store";

export interface AlertForCaseConversion {
  alertId: string;
  tenantId: string;
  title: string;
  ownerUserId: string | null;
  evidence: EvidenceRefInput[];
}

export interface ConvertAlertToCaseRequest {
  tenantId: string;
  alertId: string;
  actorUserId: string;
}

export interface AlertCaseConversionError {
  ok: false;
  status: 400 | 403 | 404 | 409;
  error: {
    code:
      | "AlertNotFound"
      | "TenantAccessDenied"
      | "AlertNotClaimedByActor"
      | "AlertCaseLinkConflict"
      | "AlertConversionValidationFailed";
    message: string;
  };
}

export interface AlertCaseConversionSuccess {
  ok: true;
  item: {
    tenantId: string;
    alertId: string;
    caseId: string;
    timelineSeed: Array<{
      eventType: "case_evidence_snapshot";
      evidenceRef: EvidenceRef;
      citation: ReturnType<typeof toEvidenceCitation>;
    }>;
  };
}

export type AlertCaseConversionResult = AlertCaseConversionSuccess | AlertCaseConversionError;

export interface AlertCaseConversionDependencies {
  store: InMemoryCaseStore;
  fetchAlert: (input: { tenantId: string; alertId: string }) => AlertForCaseConversion | null;
  linkAlertToCase: (input: { tenantId: string; alertId: string; caseId: string }) => boolean;
  caseIdGenerator?: (alert: AlertForCaseConversion) => string;
}

export function handleAlertToCaseConversionRequest(
  request: ConvertAlertToCaseRequest,
  dependencies: AlertCaseConversionDependencies,
): AlertCaseConversionResult {
  const alert = dependencies.fetchAlert({
    tenantId: request.tenantId,
    alertId: request.alertId,
  });
  if (!alert) {
    return {
      ok: false,
      status: 404,
      error: {
        code: "AlertNotFound",
        message: `alert ${request.alertId} was not found`,
      },
    };
  }
  if (alert.tenantId !== request.tenantId) {
    return {
      ok: false,
      status: 403,
      error: {
        code: "TenantAccessDenied",
        message: `alert ${request.alertId} is outside active tenant scope`,
      },
    };
  }
  if (alert.ownerUserId !== null && alert.ownerUserId !== request.actorUserId) {
    return {
      ok: false,
      status: 409,
      error: {
        code: "AlertNotClaimedByActor",
        message: `alert ${request.alertId} is not claimed by ${request.actorUserId}`,
      },
    };
  }

  try {
    const caseId = dependencies.caseIdGenerator
      ? dependencies.caseIdGenerator(alert)
      : `case-${alert.alertId}`;
    const created = dependencies.store.createCase({
      tenantId: alert.tenantId,
      caseId,
      title: alert.title,
      actorUserId: request.actorUserId,
    });
    const linkCreated = dependencies.linkAlertToCase({
      tenantId: alert.tenantId,
      alertId: alert.alertId,
      caseId: created.caseId,
    });
    if (!linkCreated) {
      return {
        ok: false,
        status: 409,
        error: {
          code: "AlertCaseLinkConflict",
          message: `alert ${request.alertId} is already linked to another case`,
        },
      };
    }

    const timelineSeed = alert.evidence.map((evidenceInput) => {
      const evidenceRef = createEvidenceRef(evidenceInput);
      return Object.freeze({
        eventType: "case_evidence_snapshot" as const,
        evidenceRef,
        citation: toEvidenceCitation(evidenceRef),
      });
    });

    return {
      ok: true,
      item: {
        tenantId: alert.tenantId,
        alertId: alert.alertId,
        caseId: created.caseId,
        timelineSeed,
      },
    };
  } catch (error) {
    if (error instanceof Error) {
      return {
        ok: false,
        status: 400,
        error: {
          code: "AlertConversionValidationFailed",
          message: error.message,
        },
      };
    }
    throw error;
  }
}
