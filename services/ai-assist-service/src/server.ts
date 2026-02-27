import { CaseAiAssistDependencies, handleCaseAiAssistRequest } from "./routes/case-ai-assist";

export type AiAssistServiceHttpMethod = "POST";

export interface AiAssistServiceRequest {
  method: AiAssistServiceHttpMethod;
  path: string;
  body?: Record<string, unknown>;
}

export type AiAssistServiceResponse<T> = {
  status: number;
  body: T;
};

export interface AiAssistServiceServerDependencies extends CaseAiAssistDependencies {}

export interface AiAssistServiceServer {
  handle(request: AiAssistServiceRequest): Promise<AiAssistServiceResponse<unknown>>;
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

function notFound(path: string): AiAssistServiceResponse<unknown> {
  return {
    status: 404,
    body: {
      ok: false,
      error: {
        code: "AI_ASSIST_ROUTE_NOT_FOUND",
        message: `no ai-assist route matches ${path}`,
      },
    },
  };
}

export function createAiAssistServiceServer(
  dependencies: AiAssistServiceServerDependencies,
): AiAssistServiceServer {
  return {
    async handle(request) {
      const segments = parsePath(request.path);
      if (
        request.method === "POST" &&
        segments.length === 3 &&
        segments[0] === "cases" &&
        segments[2] === "ai-assist"
      ) {
        const result = await handleCaseAiAssistRequest(
          {
            tenantId: readString(request.body?.tenantId),
            caseId: segments[1] ?? "",
            actorUserId: readString(request.body?.actorUserId),
            regenerate: Boolean(request.body?.regenerate),
          },
          dependencies,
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
