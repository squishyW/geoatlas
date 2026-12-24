import TextureSyncButton from './TextureSyncButton';
import { useState } from 'react';
import { exportTexture } from '../layers/TextureExport';
import type { RasterOverlay } from '../layers/ReliefTiles';

interface Props {
  overlay: RasterOverlay | null;
  layer: string;
  release?: string;
  disabled: boolean;
}

export default function TextureExportButton({ overlay, layer, release, disabled }: Props) {
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState('');

  async function download() {
    if (!overlay || disabled || progress !== null) return;
    setError('');
    setProgress(0);
    try {
      await exportTexture(overlay, layer, release, setProgress);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Texture export failed');
    } finally {
      setProgress(null);
    }
  }

  return <>
    <button type="button" disabled={disabled || !overlay || progress !== null}
            onClick={download} aria-describedby="texture-format">
      {progress === null ? 'Export AR texture' : progress === 100 ? 'Encoding PNG…' : `Exporting ${progress}%…`}
    </button>
    <small id="texture-format">Global PNG · 3600 × 1800 · discrete cells at full layer opacity</small>
    <TextureSyncButton overlay={overlay} layer={layer} release={release} disabled={disabled} />
    {error && <p className="error" role="alert">{error}</p>}
  </>;
}
