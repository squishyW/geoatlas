import { useEffect, useRef, useState } from 'react';
import { encodeTexture } from '../layers/TextureExport';
import { chooseTextureFile, syncSupported, writeTexture } from '../layers/TextureSync';
import type { RasterOverlay } from '../layers/ReliefTiles';

interface Props {
  overlay: RasterOverlay | null;
  layer: string;
  release?: string;
  disabled: boolean;
}

export default function TextureSyncButton({ overlay, layer, release, disabled }: Props) {
  const [file, setFile] = useState<FileSystemFileHandle | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const pending = useRef(Promise.resolve());

  async function connect() {
    setError('');
    try {
      setFile(await chooseTextureFile());
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
      setError(e instanceof Error ? e.message : 'Cannot open the AR file.');
    }
  }

  useEffect(() => {
    if (!file) return;
    if (!overlay || disabled) {
      setStatus('Paused · last saved map retained');
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    setStatus('Preparing map…');
    // Debounce rapid edits. Wait for any old close() before starting a new write.
    const timer = window.setTimeout(() => {
      pending.current = pending.current.then(async () => {
        if (signal.aborted) return;
        try {
          const png = await encodeTexture(overlay, layer, release, percent => {
            if (!signal.aborted) setStatus(percent === 100 ? 'Encoding PNG…' : 'Rendering ' + percent + '%');
          }, signal);
          await writeTexture(file, png, signal);
          if (!signal.aborted) setStatus('Saved ' + layer + ' · ' + new Date().toLocaleTimeString());
        } catch (e) {
          if (signal.aborted) return;
          setFile(null);
          setError('Sync stopped. ' + (e instanceof Error ? e.message : 'Cannot update the AR file.'));
        }
      });
    }, 350);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [file, overlay, layer, release, disabled]);

  if (!syncSupported()) return <small>Live AR needs a browser with local file saving. Manual export is available.</small>;
  return <>
    {file ? <>
      <button type="button" onClick={() => setFile(null)}>Stop AR sync</button>
      <small role="status">{file.name} · {status}</small>
    </> : <>
      <button type="button" onClick={connect} disabled={disabled || !overlay}
              aria-describedby="ar-sync-help">Sync AR</button>
      <small id="ar-sync-help">Choose a dedicated PNG. Map changes overwrite this file until you stop or reload.</small>
    </>}
    {error && <p className="error" role="alert">{error}</p>}
  </>;
}
