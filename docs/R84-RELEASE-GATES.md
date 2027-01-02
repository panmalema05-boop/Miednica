# R84 release gates (review only)

Static inspection: wrangler.r84.candidate.jsonc declares ACHIEVEMENT_READ_FIRST_ENABLED but none of the new R84 ingest or registry flags. This is not a statement about deployed configuration.

1. Before deployment: approve isolated backend and plugin tests, verify build, backup and schema, compare existing API responses and owner Share behavior. No production changes until approval.
2. Deploy compatible backend with new flags disabled. Verify legacy clients. Enable ACHIEVEMENT_INGEST_FAST_DUPLICATE_ENABLED independently; set ACHIEVEMENT_INGEST_SCHEMA_READY only after verifying schema.
3. Enable ACHIEVEMENT_MESSAGE_DEDUP_ENABLED only after validating the accepted five-second duplicate policy and concurrent writes.
4. Registry requires ACHIEVEMENT_REPORTER_REGISTRY_ENABLED=true, valid ACHIEVEMENT_REPORTER_CLAN and ACHIEVEMENT_REPORTER_REGISTRY_EPOCH (1–32 allowed characters). Enable ACHIEVEMENT_COMMIT_ACK_ENABLED only after durable-write ACK tests. Message ACK additionally requires ACHIEVEMENT_MESSAGE_DEDUP_ENABLED and ACHIEVEMENT_MESSAGE_ACK_ENABLED and client negotiation.
5. Validate new plugin on test clients before any PluginHub change. Verify owner absent, owner Share, old client, disconnect, delayed ACK, roster change, timestamp skew and 1/5/10/25/50/100 witnesses.
6. Rollback: disable registry and ACK negotiation first; verify existing connections stop suppressing reports (reconnect if necessary). Disable message dedup and fast duplicate if implicated. Clear schema-ready flag if schema uncertain. Preserve existing rows and legacy POST API; no destructive D1 rollback. Restore previous verified deployment only with approval.

Blockers: no execution results yet; workflow_dispatch discovery requires workflow on default branch, so do not merge merely to run tests. Use an approved isolated runner or existing authorized workflow. No measured production savings. No release authorization.
