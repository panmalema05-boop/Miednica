// No token or payload logging. Reject unknown keys and oversized frames.
export function parsePluginRadioMessage(raw) {
  if(typeof raw!=="string"||raw.length>256)return null;
  let m;try{m=JSON.parse(raw);}catch{return null;}
  if(!m||m.version!==1||typeof m.type!=="string")return null;
  const exact=(keys)=>Object.keys(m).length===keys.length&&keys.every(k=>Object.hasOwn(m,k));
  if(m.type==="private-session-auth"&&exact(["version","type","token"])&&typeof m.token==="string"&&/^[A-Za-z0-9_-]{40,60}$/.test(m.token))return m;
  if(m.type==="plugin-track-read"&&exact(["version","type"]))return m;
  if(m.type==="plugin-skip-read"&&exact(["version","type","videoId","startedAt"])&&typeof m.videoId==="string"&&/^[A-Za-z0-9_-]{11}$/.test(m.videoId)&&Number.isSafeInteger(m.startedAt)&&m.startedAt>0)return m;
  return null;
}
