// Internal primitive: caller must authenticate the owner before invoking.
// Atomic conditional update limits writes across sockets. A recent renewal
// still returns the current lease so reconnecting clients receive a valid ACK.
export async function renewPartyLease(db, owner, world, now=Date.now()) {
  if(typeof owner!=="string"||!/^[a-f0-9]{64}$/.test(owner))return null;
  if(!Number.isSafeInteger(now)||now<=0)return null;
  const validWorld=Number.isInteger(world)&&world>=301&&world<=999;
  const result=await db.prepare("UPDATE party_finder SET expires=?, members=json_set(members,'$[0].world',?) WHERE owner=? AND expires>? AND expires<=? RETURNING id,expires").bind(now+30000,validWorld?world:null,owner,now,now+22000).first();
  if(result)return {id:result.id,expires:result.expires,world:validWorld?world:null};
  const current=await db.prepare("SELECT id,expires,json_extract(members,'$[0].world') AS world FROM party_finder WHERE owner=? AND expires>? LIMIT 1").bind(owner,now).first();
  return current ? {id:current.id,expires:current.expires,world:current.world}:null;
}
