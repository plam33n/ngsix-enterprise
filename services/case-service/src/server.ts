import {
  AlertCaseConversionDependencies,
  handleAlertToCaseConversionRequest,
} from "./routes/alert-case-conversion";
import {
  handleAddCaseNoteRequest,
  handleAssignCaseRequest,
  handleCaseStatusTransitionRequest,
  handleEscalateCaseRequest,
} from "./routes/cases";

export type CaseServiceHttpMethod = "POST";

export interface CaseServiceRequest {
  method: CaseServiceHttpMethod;
  path: string;
  body?: Record<string, unknown>;
}

export type CaseServiceResponse<T> = {
  status: number;
  body: T;
};

export interface CaseServiceServerDependencies extends AlertCaseConversionDependencies {}

export interface CaseServiceServer {
  handle(request: CaseServiceRequest): CaseServiceResponse<unknown>;
}

function parsePath(path: string): string[] {
  return path
    .split("/")
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0);
}

function readString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function readNumber(value: unknown): number {
  return typeof value === "number" ? value : Number.NaN;
}

function readObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function notFound(path: string): CaseServiceResponse<unknown> {
  return {
    status: 404,
    body: {
      ok: false,
      error: {
        code: "CASE_ROUTE_NOT_FOUND",
        message: `no case-service route matches ${path}`,
      },
    },
  };
}

export function createCaseServiceServer(
  dependencies: CaseServiceServerDependencies,
): CaseServiceServer {
  return {
    handle(request) {
      const segments = parsePath(request.path);

      if (
        request.method === "POST" &&
        segments.length === 3 &&
        segments[0] === "alerts" &&
        segments[2] === "convert-case"
      ) {
        const result = handleAlertToCaseConversionRequest(
          {
            tenantId: readString(request.body?.tenantId),
            alertId: segments[1] ?? "",
            actorUserId: readString(request.body?.actorUserId),
          },
          dependencies,
        );

        return {
          status: result.status ?? 200,
          body: result,
        };
      }

      if (
        request.method === "POST" &&
        segments.length === 3 &&
        segments[0] === "cases" &&
        segments[2] === "assign"
      ) {
        const result = handleAssignCaseRequest(
          {
            tenantId: readString(request.body?.tenantId),
            caseId: segments[1] ?? "",
            expectedVersion: readNumber(request.body?.expectedVersion),
            actorUserId: readString(request.body?.actorUserId),
            assignedToUserId: readString(request.body?.assignedToUserId),
          },
          dependencies.store,
        );

        return {
          status: result.status ?? 200,
          body: result,
        };
      }

      if (
        request.method === "POST" &&
        segments.length === 3 &&
        segments[0] === "cases" &&
        segments[2] === "notes"
      ) {
        const result = handleAddCaseNoteRequest(
          {
            tenantId: readString(request.body?.tenantId),
            caseId: segments[1] ?? "",
            expectedVersion: readNumber(request.body?.expectedVersion),
            actorUserId: readString(request.body?.actorUserId),
            noteBody: readString(request.body?.noteBody),
          },
          dependencies.store,
        );

        return {
          status: result.status ?? 200,
          body: result,
        };
      }

      if (
        request.method === "POST" &&
        segments.length === 3 &&
        segments[0] === "cases" &&
        segments[2] === "status"
      ) {
        const result = handleCaseStatusTransitionRequest(
          {
            tenantId: readString(request.body?.tenantId),
            caseId: segments[1] ?? "",
            expectedVersion: readNumber(request.body?.expectedVersion),
            actorUserId: readString(request.body?.actorUserId),
            nextStatus: readString(request.body?.nextStatus),
          },
          dependencies.store,
        );

        return {
          status: result.status ?? 200,
          body: result,
        };
      }

      if (
        request.method === "POST" &&
        segments.length === 3 &&
        segments[0] === "cases" &&
        segments[2] === "escalate"
      ) {
        const result = handleEscalateCaseRequest(
          {
            tenantId: readString(request.body?.tenantId),
            caseId: segments[1] ?? "",
            expectedVersion: readNumber(request.body?.expectedVersion),
            actorUserId: readString(request.body?.actorUserId),
            payload: readObject(request.body?.payload),
          },
          dependencies.store,
        );

        return {
          status: result.status ?? 200,
          body: result,
        };
      }

      return notFound(request.path);
    },
  };
}
