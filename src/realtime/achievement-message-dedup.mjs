// Server arrival time, never a client clock, determines the rolling window.
// No upper bound: a concurrent request with a later arrival timestamp may commit first.
export const ACHIEVEMENT_MESSAGE_WINDOW_MS = 5000;
export function insertAchievementMessage(env, event, now) {
  return env.DB.prepare(
    "INSERT OR IGNORE INTO clan_achievements (event_key, category, player_name, item_name, value_gp, source_name, raw_message, source_timestamp, created_at) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM clan_achievements WHERE raw_message = ? AND created_at > ?)"
  ).bind(event.eventKey,event.category,event.playerName,event.itemName,event.valueGp,event.sourceName,event.rawMessage,event.sourceTimestamp,now,event.rawMessage,now-ACHIEVEMENT_MESSAGE_WINDOW_MS).run();
}
export function readRecentAchievementMessage(env, rawMessage, now) {
  return env.DB.prepare("SELECT event_key FROM clan_achievements WHERE raw_message = ? AND created_at > ? ORDER BY created_at DESC, id DESC LIMIT 1")
    .bind(rawMessage,now-ACHIEVEMENT_MESSAGE_WINDOW_MS).first();
}
