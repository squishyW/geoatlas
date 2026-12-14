import type { DemoKey } from './DemoLibrary.ts';
import type { ScalarRaster } from './ScalarRaster.ts';

export async function requestDemoRasters(keys: DemoKey[], signal: AbortSignal): Promise<ScalarRaster[]> {
  signal.throwIfAborted();
  const worker = new Worker(new URL('./demo.worker.ts', import.meta.url), { type: 'module' });
  let abort: (() => void) | undefined;
  try {
    return await new Promise<ScalarRaster[]>((resolve, reject) => {
      abort = () => reject(signal.reason);
      signal.addEventListener('abort', abort, { once: true });
      worker.onmessage = event => resolve(event.data);
      worker.onerror = event => reject(new Error(event.message || 'Demo generation failed'));
      worker.onmessageerror = () => reject(new Error('Could not read the generated demo data'));
      worker.postMessage(keys);
    });
  } finally {
    if (abort) signal.removeEventListener('abort', abort);
    worker.terminate();
  }
}
