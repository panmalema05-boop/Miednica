// Optional, additive D1 schema. Never applied by normal migration workflows.
// Apply all statements in ONE D1 batch, after inspecting the deployed schema.
// Only ordinary INSERT/UPSERT and DELETE are currently used by production.
export const exactListenerCountSchema = [
  "CREATE TABLE IF NOT EXISTS radio_listener_exact_count (id INTEGER PRIMARY KEY CHECK(id=1), count INTEGER NOT NULL CHECK(count>=0))",
  "CREATE TRIGGER IF NOT EXISTS radio_listener_exact_insert AFTER INSERT ON radio_listeners BEGIN UPDATE radio_listener_exact_count SET count=count+1 WHERE id=1; END",
  "CREATE TRIGGER IF NOT EXISTS radio_listener_exact_delete AFTER DELETE ON radio_listeners BEGIN UPDATE radio_listener_exact_count SET count=count-1 WHERE id=1; END",
  "INSERT INTO radio_listener_exact_count(id,count) SELECT 1, COUNT(*) FROM radio_listeners WHERE 1 ON CONFLICT(id) DO UPDATE SET count=excluded.count"
];
