// Only recognised SQLite schema errors permit legacy self-bootstrap. Never
// swallow network, quota, authorization or other operational failures.
export function missingTable(error, names) {
  const match=String(error?.message||error).match(/no such table:\s*(?:main\.)?([a-z0-9_]+)/i);
  return !!match && names.includes(match[1].toLowerCase());
}
export function missingColumn(error, names) {
  const match=String(error?.message||error).match(/no such column:\s*(?:[a-z0-9_]+\.)?([a-z0-9_]+)/i);
  return !!match && names.includes(match[1].toLowerCase());
}
export async function readWithSchemaFallback(read, missing, initialize) {
  try { return await read(); }
  catch(error) {
    if(!missing(error)) throw error;
    await initialize();
    return read();
  }
}
