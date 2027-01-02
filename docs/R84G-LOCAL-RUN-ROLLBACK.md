# R84g local execution and rollback

Do not run without approval. Use an isolated checkout of review/r84d-achievement-ack, Node compatible with the installed Miniflare version, and a pinned Miniflare dependency. Dependency installation and runtime compatibility are not yet verified.

Run node tests/r84g-run-local.mjs for 96 cases; add --large-history for 384 cases. Capture stdout JSON and exit status. No production bindings or credentials. Local metadata is not a Cloudflare billing measurement. POST counts are route invocations; ideal-election is a lower-bound model, not a WebSocket test.

Check response statuses, canonical event count, duplicate count and ranking assertions before interpreting savings. Missing D1 metadata is unknown, not zero. Historical fixtures are outside current ranking periods.

Rollback: discard the isolated checkout and ephemeral databases. For repository changes, revert only the selected R84g commits in reverse order on the review branch, after checking HEAD and dependencies. Do not reset or force-push shared branches. No production migration is part of R84g. A future production rollback must disable negotiated achievement features and preserve the existing event API; verify flags and deployment state before acting.
