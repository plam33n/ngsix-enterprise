import http from "node:http";
import { URL } from "node:url";

const OPENSEARCH_URL = process.env.OPENSEARCH_URL ?? "http://opensearch:9200";
const SEARCH_INDEX = process.env.SEARCH_INDEX ?? "normalized-events-v1";
const SEARCH_SCHEMA_VERSION = "search.v1";

const tenants = [
  { id: "tenant-alpha", name: "Tenant Alpha" },
  { id: "tenant-bravo", name: "Tenant Bravo" },
];

const seededEvents = [
  {
    id: "evt-001",
    tenant_id: "tenant-alpha",
    "@timestamp": "2026-02-27T13:01:12Z",
    event: { id: "evt-001", category: "authentication" },
    host: { name: "wkst-alpha-01" },
    user: { name: "alice" },
    source: { ip: "10.10.1.10" },
    rule: { id: "rule-auth-suspicious-login" },
    summary: "Interactive logon from corp subnet",
    severity: 2,
  },
  {
    id: "evt-002",
    tenant_id: "tenant-alpha",
    "@timestamp": "2026-02-27T13:02:49Z",
    event: { id: "evt-002", category: "process" },
    host: { name: "wkst-alpha-01" },
    user: { name: "alice" },
    source: { ip: "10.10.1.10" },
    rule: { id: "rule-proc-unsigned-temp" },
    summary: "Unsigned process spawned from temp path",
    severity: 4,
  },
  {
    id: "evt-003",
    tenant_id: "tenant-alpha",
    "@timestamp": "2026-02-27T13:03:20Z",
    event: { id: "evt-003", category: "network" },
    host: { name: "srv-alpha-02" },
    user: { name: "svc-backup" },
    source: { ip: "172.16.20.21" },
    rule: { id: "rule-net-lateral-move" },
    summary: "Lateral movement pattern matched on east-west traffic",
    severity: 5,
  },
  {
    id: "evt-101",
    tenant_id: "tenant-bravo",
    "@timestamp": "2026-02-27T12:55:10Z",
    event: { id: "evt-101", category: "cloud" },
    host: { name: "aws-control-plane" },
    user: { name: "svc-report" },
    source: { ip: "34.210.1.88" },
    rule: { id: "rule-cloud-iam-policy-change" },
    summary: "IAM policy changed by automation role",
    severity: 3,
  },
  {
    id: "evt-102",
    tenant_id: "tenant-bravo",
    "@timestamp": "2026-02-27T12:57:45Z",
    event: { id: "evt-102", category: "authentication" },
    host: { name: "azure-ad" },
    user: { name: "bravo-admin" },
    source: { ip: "44.201.22.9" },
    rule: { id: "rule-auth-impossible-travel" },
    summary: "Impossible travel detection for privileged account",
    severity: 4,
  },
];

const alerts = {
  "alert-phase8-seed-001": {
    id: "alert-phase8-seed-001",
    tenantId: "tenant-alpha",
    title: "Suspicious privilege escalation chain",
    severity: "high",
    status: "new",
    evidenceEventIds: ["evt-001", "evt-002", "evt-003"],
    explainability: {
      ruleId: "rule-pack-core/priv-esc-seq-v3",
      correlationRunId: "corr-20260227-1302",
      reason:
        "Multiple event-time matches from same host/user exceeded threshold and reopened with higher severity.",
    },
  },
};

const cases = {
  "case-phase8-seed-001": {
    id: "case-phase8-seed-001",
    tenantId: "tenant-alpha",
    status: "in_progress",
    owner: "analyst-01",
    alertId: "alert-phase8-seed-001",
    timeline: [
      { ts: "2026-02-27T13:03:30Z", text: "Alert converted to case by analyst-01." },
      { ts: "2026-02-27T13:05:00Z", text: "Initial triage completed; host isolation requested." },
    ],
  },
};

function createTraceId() {
  const rand = Math.random().toString(36).slice(2, 10);
  return `trace-${Date.now()}-${rand}`;
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
  });
  res.end(body);
}

function sendSearchError(res, status, traceId, tenantId, code, message, details = undefined) {
  sendJson(res, status, {
    ok: false,
    trace_id: traceId,
    tenant_id: tenantId,
    schema_version: SEARCH_SCHEMA_VERSION,
    error: {
      code,
      message,
      ...(details ? { details } : {}),
    },
  });
}

function notFound(res, path) {
  sendJson(res, 404, {
    ok: false,
    error: { code: "NOT_FOUND", message: `route not found: ${path}` },
  });
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  if (chunks.length === 0) {
    return {};
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw.trim()) {
    return {};
  }
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function opensearchRequest(method, path, body) {
  const response = await fetch(`${OPENSEARCH_URL}${path}`, {
    method,
    headers: {
      "content-type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  return { status: response.status, payload };
}

async function ensureSearchSeeded() {
  await opensearchRequest("DELETE", `/${SEARCH_INDEX}`);

  const createIndexBody = {
    settings: {
      number_of_shards: 1,
      number_of_replicas: 0,
    },
    mappings: {
      dynamic: false,
      properties: {
        tenant_id: { type: "keyword" },
        "@timestamp": { type: "date" },
        event: {
          properties: {
            id: { type: "keyword" },
            category: { type: "keyword" },
          },
        },
        host: {
          properties: {
            name: { type: "keyword" },
          },
        },
        user: {
          properties: {
            name: { type: "keyword" },
          },
        },
        source: {
          properties: {
            ip: { type: "ip" },
          },
        },
        rule: {
          properties: {
            id: { type: "keyword" },
          },
        },
        summary: { type: "text" },
        severity: { type: "integer" },
      },
    },
  };

  const createIndex = await opensearchRequest("PUT", `/${SEARCH_INDEX}`, createIndexBody);
  if (createIndex.status >= 400) {
    throw new Error(`failed to ensure index ${SEARCH_INDEX}`);
  }

  const lines = [];
  for (const event of seededEvents) {
    lines.push(JSON.stringify({ index: { _index: SEARCH_INDEX, _id: event.id } }));
    lines.push(JSON.stringify(event));
  }
  const bulkPayload = `${lines.join("\n")}\n`;

  const bulkResponse = await fetch(`${OPENSEARCH_URL}/_bulk?refresh=true`, {
    method: "POST",
    headers: {
      "content-type": "application/x-ndjson",
    },
    body: bulkPayload,
  });

  if (!bulkResponse.ok) {
    throw new Error("failed to seed OpenSearch deterministic dataset");
  }
}

const seedReady = ensureSearchSeeded().catch((error) => {
  // eslint-disable-next-line no-console
  console.error("seed initialization failed", error);
  throw error;
});

function resolveTenantFromBody(body) {
  const memberships = Array.isArray(body?.memberships) ? body.memberships : [];
  const requested = typeof body?.requestedTenantId === "string" ? body.requestedTenantId : null;
  const lastUsed = typeof body?.lastUsedTenantId === "string" ? body.lastUsedTenantId : null;
  const activeMemberships = memberships.filter(
    (entry) =>
      entry &&
      typeof entry.tenant_id === "string" &&
      typeof entry.state === "string" &&
      entry.state === "active",
  );

  if (requested && activeMemberships.some((entry) => entry.tenant_id === requested)) {
    return requested;
  }
  if (lastUsed && activeMemberships.some((entry) => entry.tenant_id === lastUsed)) {
    return lastUsed;
  }
  return activeMemberships.length > 0 ? activeMemberships[0].tenant_id : null;
}

function toQuickFilterClauses(quickFilters) {
  if (!Array.isArray(quickFilters)) {
    return [];
  }
  const clauses = [];
  for (const filter of quickFilters) {
    const field = typeof filter?.field === "string" ? filter.field : null;
    if (!field) {
      continue;
    }
    if (Array.isArray(filter.values) && filter.values.length > 0) {
      clauses.push({
        terms: {
          [field]: filter.values.map((value) => String(value)),
        },
      });
      continue;
    }
    if (
      typeof filter.value === "string" ||
      typeof filter.value === "number" ||
      typeof filter.value === "boolean"
    ) {
      clauses.push({
        term: {
          [field]: filter.value,
        },
      });
    }
  }
  return clauses;
}

function sanitizeSort(sort) {
  if (!Array.isArray(sort) || sort.length === 0) {
    return [{ "@timestamp": "desc" }, { "event.id": "asc" }];
  }
  return sort;
}

async function runSearchBody(body, res) {
  const traceId = createTraceId();

  const tenantId = resolveTenantFromBody(body);
  if (!tenantId) {
    return sendSearchError(
      res,
      403,
      traceId,
      null,
      "TENANT_ACCESS_DENIED",
      "active tenant context is required",
    );
  }

  try {
    await seedReady;
  } catch {
    return sendSearchError(
      res,
      503,
      traceId,
      tenantId,
      "SEARCH_BACKEND_UNAVAILABLE",
      "OpenSearch backend unavailable during seed initialization",
    );
  }

  const from = Number.isFinite(body?.from) ? Math.max(0, Math.floor(body.from)) : 0;
  const size = Number.isFinite(body?.size) ? Math.max(1, Math.min(100, Math.floor(body.size))) : 25;
  const queryText = typeof body?.queryText === "string" ? body.queryText.trim() : "";
  const sort = sanitizeSort(body?.sort);

  const boolFilter = [{ term: { tenant_id: tenantId } }, ...toQuickFilterClauses(body?.quickFilters)];
  const mustClause = queryText.length > 0
    ? [{ query_string: { query: queryText, default_operator: "AND" } }]
    : [{ match_all: {} }];

  const searchBody = {
    from,
    size,
    sort,
    timeout: "5s",
    track_total_hits: true,
    query: {
      bool: {
        filter: boolFilter,
        must: mustClause,
      },
    },
  };

  let searchResponse;
  try {
    searchResponse = await opensearchRequest("POST", `/${SEARCH_INDEX}/_search`, searchBody);
  } catch {
    return sendSearchError(
      res,
      503,
      traceId,
      tenantId,
      "SEARCH_BACKEND_UNAVAILABLE",
      "search backend request failed",
    );
  }

  if (searchResponse.status >= 500) {
    return sendSearchError(
      res,
      503,
      traceId,
      tenantId,
      "SEARCH_BACKEND_UNAVAILABLE",
      "search backend is unavailable",
    );
  }

  if (searchResponse.status === 400) {
    const rootCause = searchResponse.payload?.error?.root_cause?.[0] ?? {};
    return sendSearchError(
      res,
      400,
      traceId,
      tenantId,
      "SEARCH_QUERY_INVALID",
      rootCause?.reason ?? "invalid search query",
      {
        type: rootCause?.type ?? null,
      },
    );
  }

  const timedOut = Boolean(searchResponse.payload?.timed_out);
  if (timedOut) {
    return sendSearchError(
      res,
      504,
      traceId,
      tenantId,
      "SEARCH_TIMEOUT",
      "search request timed out",
    );
  }

  const hits = Array.isArray(searchResponse.payload?.hits?.hits)
    ? searchResponse.payload.hits.hits
    : [];
  const items = hits.map((hit) => hit?._source ?? {}).filter((item) => item && typeof item === "object");

  if (items.some((item) => item.tenant_id !== tenantId)) {
    return sendSearchError(
      res,
      403,
      traceId,
      tenantId,
      "TENANT_ACCESS_DENIED",
      "cross-tenant search results detected and blocked",
    );
  }

  const totalValue = Number(searchResponse.payload?.hits?.total?.value ?? items.length);

  return sendJson(res, 200, {
    ok: true,
    trace_id: traceId,
    tenant_id: tenantId,
    schema_version: SEARCH_SCHEMA_VERSION,
    page: {
      from,
      size,
      total: totalValue,
    },
    sort,
    items,
  });
}

async function handleSearchPost(req, res) {
  const body = await readJsonBody(req);
  if (body === null) {
    return sendSearchError(res, 400, createTraceId(), null, "SEARCH_QUERY_INVALID", "invalid JSON payload");
  }
  return runSearchBody(body, res);
}

function parseTenantFromQuery(url) {
  const tenant = url.searchParams.get("tenant");
  if (tenant && tenants.some((item) => item.id === tenant)) {
    return tenant;
  }
  return "tenant-alpha";
}

async function handleRequest(req, res) {
  const method = req.method ?? "GET";
  const url = new URL(req.url ?? "/", "http://localhost");
  const path = url.pathname;

  if (method === "GET" && path === "/healthz") {
    return sendJson(res, 200, { ok: true, service: "api-runtime" });
  }

  if (method === "GET" && path === "/tenants") {
    return sendJson(res, 200, { ok: true, items: tenants });
  }

  if (method === "POST" && (path === "/search" || path === "/query-api/search")) {
    return handleSearchPost(req, res);
  }

  if (method === "GET" && path === "/search") {
    const tenantId = parseTenantFromQuery(url);
    const queryText = url.searchParams.get("q") ?? "";
    const payload = {
      memberships: [{ tenant_id: tenantId, role: "analyst", state: "active" }],
      requestedTenantId: tenantId,
      queryText,
      from: Number(url.searchParams.get("from") ?? 0),
      size: Number(url.searchParams.get("size") ?? 25),
      sort: [{ "@timestamp": "desc" }, { "event.id": "asc" }],
    };
    return runSearchBody(payload, res);
  }

  if (method === "GET" && path.startsWith("/alerts/")) {
    const id = path.slice("/alerts/".length);
    const alert = alerts[id];
    if (!alert) {
      return notFound(res, path);
    }
    const evidence = alert.evidenceEventIds
      .map((eventId) => seededEvents.find((item) => item.id === eventId))
      .filter(Boolean);
    return sendJson(res, 200, { ok: true, item: alert, evidence });
  }

  if (method === "GET" && path.startsWith("/cases/")) {
    const id = path.slice("/cases/".length);
    const item = cases[id];
    if (!item) {
      return notFound(res, path);
    }
    return sendJson(res, 200, { ok: true, item });
  }

  return notFound(res, path);
}

const server = http.createServer((req, res) => {
  void handleRequest(req, res).catch((error) => {
    // eslint-disable-next-line no-console
    console.error("runtime api failure", error);
    sendJson(res, 500, {
      ok: false,
      error: {
        code: "RUNTIME_API_UNHANDLED_ERROR",
        message: "runtime api unhandled error",
      },
    });
  });
});

server.listen(8080, "0.0.0.0", () => {
  // eslint-disable-next-line no-console
  console.log("api-runtime listening on 0.0.0.0:8080");
});
