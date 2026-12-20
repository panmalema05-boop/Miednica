// Optional isolated/staging schema only; never included in automatic migrations.
// Apply exactListenerCountSchema first. Execute each exported array atomically via D1 batch.
// This separate singleton avoids altering the earlier exact-count schema.
export const expiryGuardSchema = [
  "CREATE TABLE IF NOT EXISTS radio_listener_expiry_guard (id INTEGER PRIMARY KEY CHECK(id=1), lower_bound INTEGER NOT NULL)",
  "INSERT INTO radio_listener_expiry_guard(id,lower_bound) SELECT 1,COALESCE(MIN(last_seen),9007199254740991) FROM radio_listeners WHERE 1 ON CONFLICT(id) DO UPDATE SET lower_bound=excluded.lower_bound",
  "CREATE TRIGGER IF NOT EXISTS radio_listener_guard_insert AFTER INSERT ON radio_listeners BEGIN UPDATE radio_listener_expiry_guard SET lower_bound=NEW.last_seen WHERE id=1 AND NEW.last_seen<lower_bound; END",
  "CREATE TRIGGER IF NOT EXISTS radio_listener_guard_backdated AFTER UPDATE OF last_seen ON radio_listeners WHEN NEW.last_seen<OLD.last_seen BEGIN UPDATE radio_listener_expiry_guard SET lower_bound=NEW.last_seen WHERE id=1 AND NEW.last_seen<lower_bound; END"
];
export const expiryGuardRemoveIndex = [
  "DROP INDEX IF EXISTS idx_radio_listeners_last_seen"
];
// First disable the flag for every Worker. Restore index before removing optional schema.
export const expiryGuardRollback = [
  "CREATE INDEX IF NOT EXISTS idx_radio_listeners_last_seen ON radio_listeners(last_seen)",
  "DROP TRIGGER IF EXISTS radio_listener_guard_insert",
  "DROP TRIGGER IF EXISTS radio_listener_guard_backdated",
  "DROP TABLE IF EXISTS radio_listener_expiry_guard"
];
