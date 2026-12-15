// Explicit URL overrides remain useful for comparing immutable releases.
// Never silently fall back to another release on invalid input or load failure.
export function resolveCatalogueRelease(search:string,defaultRelease:string):string {
  const release=new URLSearchParams(search).get('release')??defaultRelease;
  if(!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(release))throw new Error('Invalid published release ID');
  return release;
}
