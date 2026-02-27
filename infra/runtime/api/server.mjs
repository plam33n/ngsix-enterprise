import http from "node:http";
import { URL } from "node:url";

const tenants = [
  { id: "tenant-alpha", name: "Tenant Alpha" },
  { id: "tenant-bravo", name: "Tenant Bravo" },
];

const events = [
  {
    id: "evt-001",
    tenantId: "tenant-alpha",
    ts: "2026-02-27T13:01:12Z",
    source: "windows_event",
    user: "alice",
    host: "wkst-alpha-01",
    summary: "Interactive logon from corp subnet",
    severity: 2,
  },
  {
    id: "evt-002",
    tenantId: "tenant-alpha",
    ts: "2026-02-27T13:02:49Z",
    source: "edr",
    user: "alice",
    host: "wkst-alpha-01",
    summary: "Unsigned process spawned from temp path",
    severity: 4,
  },
  {
    id: "evt-101",
    tenantId: "tenant-bravo",
    ts: "2026-02-27T12:55:10Z",
    source: "cloud_audit",
    user: "svc-report",
    host: "aws",
    summary: "IAM policy changed by automation role",
    severity: 3,
  },
];

const alerts = {
  "alert-phase8-seed-001": {
    id: "alert-phase8-seed-001",
    tenantId: "tenant-alpha",
    title: "Suspicious privilege escalation chain",
    severity: "high",
    status: "new",
    evidenceEventIds: ["evt-001", "evt-002"],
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

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
  });
  res.end(body);
}

function notFound(res, path) {
  sendJson(res, 404, {
    ok: false,
    error: { code: "NOT_FOUND", message: `route not found: ${path}` },
  });
}

function parseTenant(url) {
  const tenant = url.searchParams.get("tenant");
  if (tenant && tenants.some((item) => item.id === tenant)) {
    return tenant;
  }
  return "tenant-alpha";
}

const server = http.createServer((req, res) => {
  const method = req.method ?? "GET";
  const url = new URL(req.url ?? "/", "http://localhost");
  const path = url.pathname;

  if (method === "GET" && path === "/healthz") {
    return sendJson(res, 200, { ok: true, service: "api-runtime" });
  }

  if (method === "GET" && path === "/tenants") {
    return sendJson(res, 200, { ok: true, items: tenants });
  }

  if (method === "GET" && path === "/search") {
    const tenantId = parseTenant(url);
    const q = (url.searchParams.get("q") ?? "").toLowerCase();
    const items = events.filter((event) => {
      if (event.tenantId !== tenantId) {
        return false;
      }
      if (!q) {
        return true;
      }
      return (
        event.summary.toLowerCase().includes(q) ||
        event.user.toLowerCase().includes(q) ||
        event.host.toLowerCase().includes(q) ||
        event.source.toLowerCase().includes(q)
      );
    });
    return sendJson(res, 200, { ok: true, tenantId, total: items.length, items });
  }

  if (method === "GET" && path.startsWith("/alerts/")) {
    const id = path.slice("/alerts/".length);
    const alert = alerts[id];
    if (!alert) {
      return notFound(res, path);
    }
    const evidence = alert.evidenceEventIds
      .map((eventId) => events.find((item) => item.id === eventId))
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
});

server.listen(8080, "0.0.0.0", () => {
  // eslint-disable-next-line no-console
  console.log("api-runtime listening on 0.0.0.0:8080");
});
