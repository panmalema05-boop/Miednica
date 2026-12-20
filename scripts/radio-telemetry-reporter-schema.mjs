// Explicit optional rehearsal only. Never run as an automatic migration.
export const telemetryReporterSchema = "ALTER TABLE radio_plugin_track_progress ADD COLUMN reporter_id TEXT";
export const telemetryReporterRollback = "ALTER TABLE radio_plugin_track_progress DROP COLUMN reporter_id";
