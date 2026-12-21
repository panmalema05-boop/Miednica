// Internal primitive: caller must authenticate the owner before invoking.
export async function renewPartyLease(db, owner, world, now=Date.now()) {
  if(typeof owner!=="string"||!/^[a-f0-9]{64}$/.test(owner))return null;
  if(!Number.isSafeInteger(now)||now<=0)return null;
  const validWorld=Number.isInteger(world)&&world>=301&&world<=999;
  const result=await db.prepare("UPDATE party_finder SET expires=?, members=json_set(members,'$[0].world',?) WHERE owner=? AND expires>? RETURNING id,expires").bind(now+30000,validWorld?world:null,owner,now).first();
  return result ? {id:result.id,expires:result.expires,world:validWorld?world:null}:null;
}
