import { AuditEventInput } from "../../../audit-service/src/audit-event-schema";

export interface AuthAuditWriter {
  write(input: AuditEventInput): unknown;
}

export interface AuthActor {
  userId: string;
  role: string;
  tenantId: string | null;
  ipAddress?: string;
  userAgent?: string;
}

export interface LoginRequest {
  actor: AuthActor;
  requestId: string;
  strategy: "password" | "sso" | "token";
  success: boolean;
}

export interface LogoutRequest {
  actor: AuthActor;
  requestId: string;
}

export interface AuthRouteDependencies {
  auditWriter?: AuthAuditWriter;
  now?: () => string;
}

export interface LoginResponse {
  status: 200 | 401;
  body: {
    authenticated: boolean;
  };
}

export interface LogoutResponse {
  status: 200;
  body: {
    terminated: boolean;
  };
}

export interface AuthRoutes {
  login(request: LoginRequest): LoginResponse;
  logout(request: LogoutRequest): LogoutResponse;
}

function appendAuthenticationEvent(
  dependencies: AuthRouteDependencies,
  request: LoginRequest | LogoutRequest,
  action: string,
  reason: string,
  outcome: "success" | "failure" | "terminated",
): void {
  if (!dependencies.auditWriter) {
    return;
  }

  dependencies.auditWriter.write({
    category: "authentication",
    action,
    occurredAt: dependencies.now?.() ?? new Date().toISOString(),
    actor: request.actor,
    scope: {
      tenantId: request.actor.tenantId,
      resourceType: "authentication",
      resourceId: `session:${request.actor.userId}`,
      platformWide: request.actor.tenantId === null,
    },
    evidence: {
      requestId: request.requestId,
      reason,
      after: {
        outcome,
      },
    },
  });
}

export function registerAuthRoutes(dependencies: AuthRouteDependencies = {}): AuthRoutes {
  return {
    login(request) {
      appendAuthenticationEvent(
        dependencies,
        request,
        request.success ? "login_succeeded" : "login_failed",
        `authentication via ${request.strategy}`,
        request.success ? "success" : "failure",
      );

      return {
        status: request.success ? 200 : 401,
        body: {
          authenticated: request.success,
        },
      };
    },

    logout(request) {
      appendAuthenticationEvent(
        dependencies,
        request,
        "logout",
        "authentication session termination",
        "terminated",
      );

      return {
        status: 200,
        body: {
          terminated: true,
        },
      };
    },
  };
}
