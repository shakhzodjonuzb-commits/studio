export interface AiResult { image: HTMLImageElement | null; mock: boolean }
export async function requestTryOn(image: string, mask: string, signal: AbortSignal): Promise<AiResult> {
  const timeout = new AbortController();
  const abort = () => timeout.abort();
  signal.addEventListener('abort', abort);
  const timer = setTimeout(abort, 15000);
  try {
    const res = await fetch('/api/tryon', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ image, mask }), signal: timeout.signal });
    if (!res.ok) throw new Error(`AI request failed (${res.status})`);
    const body: unknown = await res.json();
    if (typeof body !== 'object' || body === null) throw new Error('Bad AI response');
    if ('mock' in body) return { image: null, mock: true };
    if (!('image' in body) || typeof body.image !== 'string') throw new Error('Bad AI response');
    const img = new Image();
    img.src = body.image;
    await img.decode();
    return { image: img, mock: false };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}
