import { MembershipService } from "./membership-service";
import {
  registerTenantControlRoutes,
  TenantControlRouteResponse,
  TenantControlRoutes,
} from "./routes/tenants";
import {
  PostgresTenantControlDatabase,
  PostgresTenantControlStore,
} from "./store/postgres-tenant-control-store";

export type TenantControlHttpMethod = "GET" | "POST" | "PATCH";

export interface TenantControlHttpRequest {
  method: TenantControlHttpMethod;
  path: string;
  actor: {
    userId: string;
    role: "platform_admin" | "tenant_admin" | "analyst" | "auditor";
    tenantId: string | null;
  };
  body?: Record<string, unknown>;
}

export interface TenantControlServer {
  readonly routes: TenantControlRoutes;
  handle(request: TenantControlHttpRequest): TenantControlRouteResponse<unknown>;
}

export interface TenantControlServerDependencies {
  database: PostgresTenantControlDatabase;
}

export function createMembershipService(database: PostgresTenantControlDatabase): MembershipService {
  const persistentStore = new PostgresTenantControlStore(database);
  return new MembershipService(persistentStore);
}

function readString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`${field} is required`);
  }
  return value.trim();
}

function parsePath(path: string): string[] {
  return path
    .split("/")
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0);
}

function notFound(path: string): TenantControlRouteResponse<unknown> {
  return {
    status: 404,
    error: {
      code: "TENANT_CONTROL_ROUTE_NOT_FOUND",
      message: `no tenant control route matches ${path}`,
    },
  };
}

export function createTenantControlServer(
  dependencies: TenantControlServerDependencies,
): TenantControlServer {
  const service = createMembershipService(dependencies.database);
  const routes = registerTenantControlRoutes(service);

  return {
    routes,

    handle(request) {
      const segments = parsePath(request.path);

      if (request.method === "POST" && segments.length === 1 && segments[0] === "tenants") {
        return routes.createTenant({
          actor: request.actor,
          body: {
            displayName: readString(request.body?.displayName, "displayName"),
          },
        });
      }

      if (request.method === "GET" && segments.length === 1 && segments[0] === "tenants") {
        return routes.listTenants({
          actor: request.actor,
        });
      }

      if (request.method === "PATCH" && segments.length === 2 && segments[0] === "tenants") {
        return routes.renameTenant({
          actor: request.actor,
          tenantId: segments[1] ?? "",
          body: {
            displayName: readString(request.body?.displayName, "displayName"),
          },
        });
      }

      if (
        request.method === "POST" &&
        segments.length === 3 &&
        segments[0] === "tenants" &&
        segments[2] === "suspend"
      ) {
        return routes.suspendTenant({
          actor: request.actor,
          tenantId: segments[1] ?? "",
        });
      }

      if (
        request.method === "POST" &&
        segments.length === 3 &&
        segments[0] === "tenants" &&
        segments[2] === "archive"
      ) {
        return routes.archiveTenant({
          actor: request.actor,
          tenantId: segments[1] ?? "",
        });
      }

      if (
        request.method === "POST" &&
        segments.length === 3 &&
        segments[0] === "tenants" &&
        segments[2] === "memberships"
      ) {
        return routes.assignTenantRole({
          actor: request.actor,
          tenantId: segments[1] ?? "",
          body: {
            userId: readString(request.body?.userId, "userId"),
            role: readString(request.body?.role, "role"),
          },
        });
      }

      if (
        request.method === "PATCH" &&
        segments.length === 4 &&
        segments[0] === "tenants" &&
        segments[2] === "memberships"
      ) {
        return routes.updateTenantRole({
          actor: request.actor,
          tenantId: segments[1] ?? "",
          userId: segments[3] ?? "",
          body: {
            role: readString(request.body?.role, "role"),
          },
        });
      }

      return notFound(request.path);
    },
  };
}

