import type { Landmark, Pose, WorkerMessage } from '../types';
import { sizeOf, type Source } from '../camera/useCamera';

/** One frame in flight at a time, so the newest frame always wins. */
export class Tracker {
  private worker = new Worker('/pose-worker.js');
  private ready = false;
  private busySince = 0;
  pose: Pose | null = null;
  latency = 0;
  error = '';

  constructor() {
    this.worker.onmessage = ({ data }: MessageEvent<WorkerMessage>) => {
      if (data.type === 'ready') { this.ready = true; return; }
      this.busySince = 0;
      if (data.type === 'error') { this.error = data.message; return; }
      this.latency = data.ms;
      if (data.lm && data.world) this.pose = { lm: this.smooth(data.lm), world: data.world, at: performance.now() };
    };
    this.worker.onerror = () => { this.error = 'Tracking failed to load. Check your connection and reload.'; };
  }
  private smooth(next: Landmark[]): Landmark[] {
    const prev = this.pose?.lm;
    if (!prev) return next;
    return next.map((n, i) => {
      const p = prev[i];
      if (n.visibility < 0.5) return { ...p, visibility: n.visibility };
      const a = Math.min(1, 0.35 + Math.hypot(n.x - p.x, n.y - p.y) * 12); // fast moves, less lag
      return { x: p.x + (n.x - p.x) * a, y: p.y + (n.y - p.y) * a, z: n.z, visibility: n.visibility };
    });
  }
  async send(src: Source, width: number) {
    const now = performance.now();
    if (!this.ready || (this.busySince && now - this.busySince < 3000)) return;
    const { w, h } = sizeOf(src);
    if (!w) return;
    this.busySince = now;
    try {
      const bitmap = await createImageBitmap(src, { resizeWidth: width, resizeHeight: Math.round((width * h) / w) });
      this.worker.postMessage({ bitmap }, [bitmap]);
    } catch { this.busySince = 0; }
  }
  reset() { this.pose = null; }
  dispose() { this.worker.terminate(); }
}
