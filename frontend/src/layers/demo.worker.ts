import { generateDemoRasters, type DemoKey } from './DemoLibrary.ts';

self.onmessage = ({ data }: MessageEvent<DemoKey[]>) => {
  const rasters = generateDemoRasters(data);
  self.postMessage(rasters, { transfer: rasters.map(r => r.values.buffer as ArrayBuffer) });
};
