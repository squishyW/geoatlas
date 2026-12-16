const destinations = {
  preset: 'Observations → Import JSON preset',
  scene: 'Observations → Scene reasoning',
  session: 'Evaluation → Open session JSON',
};
type Importer = keyof typeof destinations;

// Only route known mismatches. Leave all validation to the original importer.
export function checkImporter(text: string, target: Importer): string {
  let schema: unknown;
  try { schema = JSON.parse(text.replace(/^\uFEFF/, ''))?.schema; }
  catch { return text; }
  const kind = schema === 'geoatlas-preset-v1' ? 'preset'
    : schema === 'geoatlas-scene-v1' ? 'scene'
    : schema === 'geoatlas-session-v1' || schema === 'geoatlas-session-v2' ? 'session' : null;
  if (kind && kind !== target) throw new Error('This is a GeoAtlas '+kind+' file. Open it in '+destinations[kind]+'.');
  return text;
}
