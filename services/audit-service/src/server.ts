import { createAuditWriter } from "./audit-writer";
import { registerAuditExportRoutes } from "./routes/audit-export";
import { OpenSearchAuditEventStore, OpenSearchClient } from "./stores/opensearch-audit-event-store";

export interface AuditServiceRuntimeDependencies {
  client: OpenSearchClient;
}

export function createAuditServiceRuntime(dependencies: AuditServiceRuntimeDependencies) {
  const store = new OpenSearchAuditEventStore(dependencies.client);
  const auditWriter = createAuditWriter({ store });
  const exportRoutes = registerAuditExportRoutes({
    readEvents: () => store.list(),
  });

  return {
    store,
    auditWriter,
    exportRoutes,
  };
}
