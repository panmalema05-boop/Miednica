// Public fields already exposed by GET /api/radio. No identity, wallet,
// per-client flags or listener count; those remain authoritative per request.
const STATE_SQL = "SELECT s.current_queue_id, s.video_id, s.started_at, q.title, q.thumbnail_url, q.requested_by FROM radio_state s LEFT JOIN radio_queue q ON q.id = s.current_queue_id WHERE s.id = 1";
const QUEUE_SQL = "SELECT q.id, q.video_id AS videoId, q.title, q.thumbnail_url AS thumbnailUrl, q.requested_by AS requestedBy, q.created_at AS createdAt, (SELECT COUNT(*) FROM radio_queue_skip_votes v WHERE v.queue_id = q.id) AS skipVoteCount FROM radio_queue q WHERE q.status = 'queued' AND NOT EXISTS (SELECT 1 FROM radio_banned_tracks b WHERE b.video_id = q.video_id) ORDER BY COALESCE(q.queue_position, q.id) ASC, q.id ASC LIMIT 30";
const STATE_WITH_VOTES_SQL = STATE_SQL.replace(" FROM radio_state", ", (SELECT COUNT(*) FROM radio_skip_votes v WHERE v.video_id = s.video_id AND v.started_at = s.started_at) AS public_skip_count FROM radio_state");

export async function readPublicRadioSnapshot(db, atomic = false){
  if(atomic){
    // One D1 transaction: the state, aggregate track votes and queue share
    // a consistent read snapshot. No client-specific data enters the DO.
    const [stateResult,queueResult]=await db.batch([
      db.prepare(STATE_WITH_VOTES_SQL),
      db.prepare(QUEUE_SQL)
    ]);
    const row=stateResult.results[0];
    if(!row)return {state:null,queue:queueResult.results,skipVotes:null};
    const {public_skip_count,...state}=row;
    return {state,queue:queueResult.results,skipVotes:state.video_id?{count:public_skip_count}:null};
  }
  const state=await db.prepare(STATE_SQL).first();
  const {results:queue}=await db.prepare(QUEUE_SQL).all();
  const skipVotes=state?.video_id?await db.prepare("SELECT COUNT(*) AS count FROM radio_skip_votes WHERE video_id = ? AND started_at = ?").bind(state.video_id,state.started_at).first():null;
  return {state:state||null,queue,skipVotes};
}
