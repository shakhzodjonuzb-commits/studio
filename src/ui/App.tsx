import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { sizeOf, useCamera } from '../camera/useCamera';
import { Tracker } from '../tracking/tracker';
import { CATALOG, type Item } from '../wardrobe/catalog';
import { anchor, buildRig, drawOutfit, HOMES, lightSampler, ORDER, type PhotoFit, type Photos, type Rig } from '../renderer/draw';
import { loadPng } from '../wardrobe/loadPng';
import { requestTryOn } from '../ai-sync/aiSync';
import type { Calibration, Outfit, PieceState, Quality, Slot } from '../types';

const WIDTH: Record<Quality, number> = { 'Low-End': 320, Balanced: 480, High: 720 };
const ZERO: Calibration = { scale: 1, x: 0, y: 0, z: 0, lock: null };
const makeStates = (target: 0 | 1) => Object.fromEntries(ORDER.map((s) => [s, { t: target, target, home: { ...HOMES[s] } }])) as Record<Slot, PieceState>;
const loadPresets = (): Outfit[] => {
  try { const v: unknown = JSON.parse(localStorage.getItem('presets') ?? '[]'); return Array.isArray(v) ? v.filter((o): o is Outfit => !!o && typeof o === 'object') : []; }
  catch { return []; }
};
const download = (blob: Blob, name: string) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

export function App() {
  const camera = useCamera();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [outfit, setOutfit] = useState<Outfit>({});
  const [cal, setCal] = useState(ZERO);
  const [split, setSplit] = useState(0);
  const [quality, setQuality] = useState<Quality>('Balanced');
  const [ai, setAi] = useState(false);
  const [hud, setHud] = useState('');
  const [showHud, setShowHud] = useState(false);
  const [note, setNote] = useState('');
  const [presets, setPresets] = useState(loadPresets);
  const [recording, setRecording] = useState(false);
  const [photos, setPhotos] = useState<Photos>({});
  const [fit, setFit] = useState<PhotoFit>({ width: 1, length: 1, lift: 0 });
  const states = useRef(makeStates(1));
  const rig = useRef<Rig | null>(null);
  const tracker = useRef<Tracker | null>(null);
  const drag = useRef<Slot | null>(null);
  const live = useRef({ outfit, cal, split, quality, ai, photos, fit });
  live.current = { outfit, cal, split, quality, ai, photos, fit };

  useEffect(() => {
    const t = new Tracker();
    tracker.current = t;
    const light = lightSampler();
    const abort = new AbortController();
    let id = 0, frames = 0, since = performance.now(), asked = 0, pending = false, sentAt = { x: 0, y: 0 };
    let overlay: { img: HTMLImageElement; at: number } | null = null, alpha = 0;
    const loop = (now: number) => {
      id = requestAnimationFrame(loop);
      const src = camera.source.current, el = canvas.current, g = el?.getContext('2d');
      if (!src || !el || !g) return;
      try {
        const { w, h } = sizeOf(src);
        if (!w) return;
        if (el.width !== w) { el.width = w; el.height = h; }
        const o = live.current;
        void t.send(src, WIDTH[o.quality]);
        const video = () => { g.save(); g.translate(w, 0); g.scale(-1, 1); g.drawImage(src, 0, 0, w, h); g.restore(); };
        video();
        if (frames % 20 === 0) light.sample(src);
        const pose = t.pose && now - t.pose.at < 1500 ? t.pose : null;
        const r = buildRig(pose, w, h, o.cal);
        rig.current = r;
        g.save(); g.beginPath(); g.rect(o.split * w, 0, w, h); g.clip();
        drawOutfit(g, o.outfit, r, states.current, light.shade, o.photos, o.fit, light.filter());
        // Redraw hands that cross the torso so they sit in front of the clothes.
        const a = r.at(0, .5);
        if (pose && states.current.jacket.target) [15, 16].forEach((i) => {
          const q = r.p(i);
          if (pose.lm[i].visibility > .6 && Math.abs(q.x - a.x) < r.hw * .8 && Math.abs(q.y - a.y) < r.torso * .5) {
            g.save(); g.beginPath(); g.arc(q.x, q.y + r.torso * .05, r.torso * .12, 0, 7); g.clip(); video(); g.restore();
          }
        });
        // AI layer: throttled, never awaited by the loop, faded out when stale.
        if (o.ai && pose && !pending && now - asked > 5000) {
          asked = now; pending = true; sentAt = a;
          const image = el.toDataURL('image/jpeg', .8);
          const m = document.createElement('canvas'); m.width = w; m.height = h;
          const mg = m.getContext('2d')!;
          drawOutfit(mg, o.outfit, r, makeStates(1), () => '#fff');
          requestTryOn(image, m.toDataURL('image/png'), abort.signal)
            .then((res) => { if (res.image) overlay = { img: res.image, at: performance.now() }; setNote(res.mock ? 'AI is in mock mode. Showing the live overlay.' : ''); })
            .catch(() => { overlay = null; setNote('AI sync failed. Showing the live overlay.'); })
            .finally(() => { pending = false; });
        }
        const fresh = o.ai && overlay && now - overlay.at < 3000 && Math.hypot(a.x - sentAt.x, a.y - sentAt.y) < w * .05;
        alpha += ((fresh ? 1 : 0) - alpha) * .12;
        if (overlay && alpha > .02) { g.globalAlpha = alpha; g.drawImage(overlay.img, 0, 0, w, h); g.globalAlpha = 1; }
        g.restore();
        if (o.split > 0) { g.fillStyle = '#e8d36b'; g.fillRect(o.split * w - 1, 0, 3, h); }
        frames++;
        if (now - since > 500) {
          const conf = pose ? (pose.lm[11].visibility + pose.lm[12].visibility) / 2 : 0;
          setHud(`${Math.round((frames * 1000) / (now - since))} FPS, confidence ${Math.round(conf * 100)}%, inference ${Math.round(t.latency)} ms`);
          if (t.error) setNote(t.error);
          frames = 0; since = now;
        }
      } catch (e) { setNote(e instanceof Error ? e.message : 'Rendering error'); }
    };
    id = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(id); abort.abort(); t.dispose(); };
  }, [camera.source]);

  const point = (e: PointerEvent<HTMLCanvasElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    return { x: (e.clientX - b.left) / b.width, y: (e.clientY - b.top) / b.height };
  };
  const grab = (e: PointerEvent<HTMLCanvasElement>) => {
    const q = point(e), el = e.currentTarget, r = rig.current;
    if (!r) return;
    const distance = (s: Slot) => {
      const st = states.current[s], a = anchor(s, r);
      const c = st.target ? { x: a.x / el.width, y: a.y / el.height } : st.home;
      return Math.hypot((c.x - q.x) * el.width, (c.y - q.y) * el.height);
    };
    const hit = ORDER.filter((s) => outfit[s] && distance(s) < el.width * .12).sort((a, b) => distance(a) - distance(b))[0];
    if (!hit) return;
    el.setPointerCapture(e.pointerId);
    drag.current = hit;
    states.current[hit] = { t: 0, target: 0, home: q };
  };
  const release = (e: PointerEvent<HTMLCanvasElement>) => {
    const s = drag.current, r = rig.current, el = e.currentTarget, q = point(e);
    drag.current = null;
    if (!s || !r) return;
    const a = anchor(s, r);
    if (Math.hypot(q.x * el.width - a.x, q.y * el.height - a.y) < r.torso * .5) states.current[s].target = 1;
  };
  const assemble = (target: 0 | 1) => ORDER.forEach((s) => { states.current[s].target = target; if (!target) states.current[s].home = { ...HOMES[s] }; });
  const equip = (item: Item) => {
    setPhotos((p) => Object.fromEntries(Object.entries(p).filter(([s]) => !(s in item.parts))));
    setOutfit((o) => ({ ...o, ...item.parts }));
  };
  const wear = async (file: File | undefined, kind?: 'jacket' | 'trousers') => {
    if (!file) return;
    if (!/^image\/(png|webp)$/.test(file.type)) return setNote('Choose a PNG or WebP garment with a transparent background.');
    try {
      const { image, clear } = await loadPng(file);
      const slot = kind ?? (image.height / image.width > 1.6 ? 'trousers' : 'jacket');
      setPhotos((p) => ({ ...p, [slot]: image }));
      setOutfit((o) => {
        const next: Outfit = { ...o, [slot]: '#ffffff' };
        if (slot === 'jacket') (['shirt', 'vest', 'tie', 'cuffs'] as const).forEach((s) => delete next[s]);
        return next;
      });
      states.current[slot] = { t: 0, target: 1, home: { ...HOMES[slot] } };
      setNote(clear ? '' : 'This picture has no transparent areas, so its background will show.');
    } catch { setNote('That picture could not be read.'); }
  };
  const addSuit = () => { setPhotos({}); equip(CATALOG[0]); states.current = makeStates(0); };
  const save = () => {
    const next = [...presets, Object.fromEntries(Object.entries(outfit).filter(([s]) => !(s in photos)))].slice(-5);
    setPresets(next);
    try { localStorage.setItem('presets', JSON.stringify(next)); } catch { setNote('This browser blocked saving presets.'); }
  };
  const record = () => {
    try {
      const stream = canvas.current!.captureStream(30), rec = new MediaRecorder(stream), chunks: Blob[] = [];
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.onstop = () => { stream.getTracks().forEach((t) => t.stop()); setRecording(false); download(new Blob(chunks, { type: rec.mimeType }), rec.mimeType.includes('mp4') ? 'try-on.mp4' : 'try-on.webm'); };
      rec.start(); setRecording(true);
      setTimeout(() => { if (rec.state !== 'inactive') rec.stop(); }, 6000);
    } catch { setNote('Recording is not supported in this browser.'); }
  };
  const slider = (label: string, value: number, min: number, max: number, set: (v: number) => void) => (
    <label key={label}>{label}<input type="range" min={min} max={max} step={.01} value={value} onChange={(e) => set(Number(e.target.value))} /></label>
  );

  return (
    <main onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void wear(e.dataTransfer.files[0]); }}>
      <section>
        <h1>Try-On Studio</h1>
        <button onClick={() => void camera.start()}>Start camera</button>
        {camera.devices.length > 1 && <select aria-label="Camera" onChange={(e) => void camera.start(e.target.value)}>{camera.devices.map((d) => <option key={d.deviceId} value={d.deviceId}>{d.label}</option>)}</select>}
        <label>Or upload a photo or video <input type="file" accept="image/*,video/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) { tracker.current?.reset(); void camera.upload(f); } }} /></label>
        <p role="status">{camera.error || note}</p>
        <canvas ref={canvas} onPointerDown={grab} onPointerMove={(e) => { if (drag.current) states.current[drag.current].home = point(e); }} onPointerUp={release} onPointerCancel={() => { drag.current = null; }} />
        {slider('Before / after', split, 0, 1, setSplit)}
        <button onClick={() => canvas.current?.toBlob((b) => b && download(b, 'try-on.png'))}>Save PNG</button>
        <button disabled={recording} onClick={record}>{recording ? 'Recording…' : 'Record 6 s clip'}</button>
        <button className={ai ? 'on' : ''} onClick={() => setAi(!ai)}>AI Photoreal Sync</button>
        <button onClick={() => setShowHud(!showHud)}>Performance</button>
        {showHud && <p>{hud}, {quality} quality</p>}
      </section>
      <aside>
        <button className="main" onClick={addSuit}>Add Suit</button>
        <button onClick={() => assemble(1)}>Assemble / Snap On</button>
        <button onClick={() => assemble(0)}>Scatter pieces</button>
        {(['Suits', 'Jackets', 'Shirts', 'Trousers', 'Accessories'] as const).map((c) => (
          <div key={c}><h2>{c}</h2>{CATALOG.filter((i) => i.category === c).map((i) => <button key={i.name} onClick={() => equip(i)}>{i.name}</button>)}</div>
        ))}
        <button onClick={() => { setPhotos({}); setOutfit({}); }}>Remove all</button>
        <h2>Your PNG clothes</h2>
        <label>Top <input type="file" accept="image/png,image/webp" onChange={(e) => { void wear(e.target.files?.[0], 'jacket'); e.target.value = ''; }} /></label>
        <label>Trousers <input type="file" accept="image/png,image/webp" onChange={(e) => { void wear(e.target.files?.[0], 'trousers'); e.target.value = ''; }} /></label>
        {slider('Width', fit.width, .6, 1.7, (width) => setFit({ ...fit, width }))}
        {slider('Length', fit.length, .6, 1.6, (length) => setFit({ ...fit, length }))}
        {slider('Raise', fit.lift, -.4, .4, (lift) => setFit({ ...fit, lift }))}
        <h2>Fit</h2>
        {slider('Scale', cal.scale, .7, 1.4, (scale) => setCal({ ...cal, scale }))}
        {slider('X', cal.x, -.2, .2, (x) => setCal({ ...cal, x }))}
        {slider('Y', cal.y, -.2, .2, (y) => setCal({ ...cal, y }))}
        {slider('Depth', cal.z, -.2, .2, (z) => setCal({ ...cal, z }))}
        <button className={cal.lock ? 'on' : ''} onClick={() => { const r = rig.current; setCal({ ...cal, lock: cal.lock || !r ? null : r.hw / r.torso }); }}>Lock shoulder width</button>
        <button onClick={() => { setCal(ZERO); tracker.current?.reset(); }}>Reset Pose</button>
        <select aria-label="Quality" value={quality} onChange={(e) => setQuality(e.target.value as Quality)}>{Object.keys(WIDTH).map((q) => <option key={q}>{q}</option>)}</select>
        <h2>Presets</h2>
        <button onClick={save}>Save outfit</button>
        {presets.map((p, i) => <button key={i} onClick={() => { setPhotos({}); setOutfit(p); }}>Outfit {i + 1}</button>)}
      </aside>
    </main>
  );
}
