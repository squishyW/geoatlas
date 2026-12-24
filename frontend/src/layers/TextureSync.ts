// Only the file picked by the user can be updated. Never store its handle.
type PickerWindow = Window & {
  showSaveFilePicker?: (options: {
    id: string;
    suggestedName: string;
    types: { description: string; accept: Record<string, string[]> }[];
    excludeAcceptAllOption: boolean;
  }) => Promise<FileSystemFileHandle>;
};

export function syncSupported() {
  return typeof (window as PickerWindow).showSaveFilePicker === 'function';
}

export async function chooseTextureFile() {
  const picker = (window as PickerWindow).showSaveFilePicker;
  if (!picker) throw new Error('Use Export AR texture to download a single image.');
  const file = await picker.call(window, {
    id: 'geoatlas-ar',
    suggestedName: 'geoatlas-live.png',
    types: [{ description: 'GeoAtlas map', accept: { 'image/png': ['.png'] } }],
    excludeAcceptAllOption: true,
  });
  if (!file.name.toLowerCase().endsWith('.png')) throw new Error('Choose a dedicated PNG file.');
  return file;
}

export async function writeTexture(file: FileSystemFileHandle, png: Blob, signal: AbortSignal) {
  signal.throwIfAborted();
  if (png.size > 40 * 1024 * 1024) throw new Error('AR texture exceeds 40 MiB.');
  const writer = await file.createWritable();
  try {
    signal.throwIfAborted();
    await writer.write(png);
    signal.throwIfAborted();
    // Closing commits the complete file. Abort leaves the previous map intact.
    await writer.close();
  } catch (error) {
    await writer.abort().catch(() => undefined);
    throw error;
  }
}
