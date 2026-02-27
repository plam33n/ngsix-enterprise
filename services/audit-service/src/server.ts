import { generateKeyPairSync } from "node:crypto";

import { createAuditWriter } from "./audit-writer";
import { registerAuditExportRoutes } from "./routes/audit-export";
import { registerEvidenceExportRoutes } from "./routes/evidence-export";
import { OpenSearchAuditEventStore, OpenSearchClient } from "./stores/opensearch-audit-event-store";

export interface AuditServiceRuntimeDependencies {
  client: OpenSearchClient;
  evidenceSigningKey?: {
    privateKeyPem: string;
    keyId: string;
  };
}

function createDefaultEvidenceSigningKey() {
  const { privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    privateKeyEncoding: { type: "pkcs1", format: "pem" },
    publicKeyEncoding: { type: "pkcs1", format: "pem" },
  });

  return {
    privateKeyPem: privateKey,
    keyId: "runtime-default",
  };
}

export function createAuditServiceRuntime(dependencies: AuditServiceRuntimeDependencies) {
  const store = new OpenSearchAuditEventStore(dependencies.client);
  const auditWriter = createAuditWriter({ store });
  const exportRoutes = registerAuditExportRoutes({
    readEvents: () => store.list(),
  });

  const evidenceSigningKey = dependencies.evidenceSigningKey ?? createDefaultEvidenceSigningKey();

  const evidenceRoutes = registerEvidenceExportRoutes({
    readEvents: () => store.list(),
    sign: {
      keyId: evidenceSigningKey.keyId,
      privateKeyPem: evidenceSigningKey.privateKeyPem,
    },
  });

  return {
    store,
    auditWriter,
    exportRoutes,
    evidenceRoutes,
  };
}
