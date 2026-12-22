// Read-only, token-scoped SKIP status. Expired listeners are excluded without cleanup writes.
export async function readRealtimeSkipStatus(db, hash, videoId, startedAt, now) {
  if (!/^[a-f0-9]{64}$/.test(hash) || !/^[A-Za-z0-9_-]{11}$/.test(videoId) || !Number.isSafeInteger(startedAt) || startedAt <= 0) throw new Error("Invalid SKIP identity");
  const cutoff=now-45000;
  const row=await db.prepare("SELECT s.video_id, s.started_at, (SELECT COUNT(*) FROM radio_listeners WHERE last_seen>=?) AS listeners, (SELECT COUNT(*) FROM radio_skip_votes v JOIN radio_listeners l ON l.client_id=v.client_id WHERE v.video_id=s.video_id AND v.started_at=s.started_at AND l.last_seen>=?) AS votes, EXISTS(SELECT 1 FROM radio_skip_votes v WHERE v.client_id=p.client_id AND v.video_id=s.video_id AND v.started_at=s.started_at) AS own_vote FROM radio_plugin_pairings p JOIN radio_listeners own ON own.client_id=p.client_id AND own.last_seen>=? LEFT JOIN radio_state s ON s.id=1 WHERE p.token_hash=? AND NOT EXISTS(SELECT 1 FROM radio_plugin_revocations r WHERE r.token_hash=p.token_hash)").bind(cutoff,cutoff,cutoff,hash).first();
  if(!row)return {active:false,votes:0,listeners:0,voted:false};
  if(row.video_id!==videoId||Number(row.started_at)!==startedAt)return {active:true,votes:0,listeners:0,voted:false,trackChanged:true};
  return {active:true,votes:Number(row.votes||0),listeners:Number(row.listeners||0),voted:Number(row.own_vote||0)>0};
}
