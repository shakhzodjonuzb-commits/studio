import type { Calibration, Outfit, PieceState, Pose, Slot } from '../types';
export interface Pt { x: number; y: number }
export interface Rig { p: (i: number) => Pt; at: (u: number, v: number) => Pt; hw: number; torso: number; yaw: number; front: boolean }
export const ORDER: Slot[] = ['trousers', 'shirt', 'tie', 'vest', 'jacket', 'cuffs'];
export const HOMES: Record<Slot, Pt> = { jacket: { x: .14, y: .3 }, shirt: { x: .86, y: .3 }, vest: { x: .14, y: .72 }, trousers: { x: .86, y: .72 }, tie: { x: .3, y: .14 }, cuffs: { x: .7, y: .14 } };
const mix = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

export function buildRig(pose: Pose | null, w: number, h: number, cal: Calibration): Rig {
  const fallback: Record<number, [number, number]> = { 11: [-.13, .3], 12: [.13, .3], 13: [-.18, .48], 14: [.18, .48], 15: [-.19, .64], 16: [.19, .64], 23: [-.08, .62], 24: [.08, .62], 25: [-.08, .8], 26: [.08, .8], 27: [-.08, .98], 28: [.08, .98] };
  const raw = (i: number): Pt => {
    const l = pose?.lm[i];
    return l ? { x: (1 - l.x) * w, y: l.y * h } : { x: w / 2 + fallback[i][0] * h, y: fallback[i][1] * h };
  };
  const seen = (i: number) => !pose || pose.lm[i].visibility > .4;
  const S = mix(raw(11), raw(12), .5);
  const sw = Math.hypot(raw(11).x - raw(12).x, raw(11).y - raw(12).y);
  const H = seen(23) && seen(24) ? mix(raw(23), raw(24), .5) : { x: S.x, y: S.y + Math.max(sw * 1.4, h * .2) };
  const c = mix(S, H, .5), k = cal.scale * (1 + cal.z);
  const adjust = (q: Pt): Pt => ({ x: c.x + (q.x - c.x) * k + cal.x * w, y: c.y + (q.y - c.y) * k + cal.y * h });
  const s = adjust(S), hip = adjust(H);
  const torso = Math.hypot(hip.x - s.x, hip.y - s.y) || 1;
  const dx = (hip.x - s.x) / torso, dy = (hip.y - s.y) / torso;
  const a = pose?.world[11], b = pose?.world[12];
  const yaw = a && b ? Math.atan2(b.z - a.z, Math.abs(a.x - b.x)) : 0;
  // Floor on width keeps the garment visible in side profile.
  const hw = cal.lock ? torso * cal.lock * Math.max(Math.abs(Math.cos(yaw)), .45) : Math.max((sw * k) / 2, torso * .22);
  const limbDown: Record<number, number> = { 13: 11, 14: 12, 15: 13, 16: 14, 25: 23, 26: 24, 27: 25, 28: 26 };
  const p = (i: number): Pt => {
    if (seen(i) || !(i in limbDown)) return adjust(raw(i));
    const parent = p(limbDown[i]);
    return { x: parent.x, y: parent.y + torso * .7 };
  };
  const front = !pose || pose.lm[11].x > pose.lm[12].x;
  return { p, hw, torso, yaw, front, at: (u, v) => ({ x: s.x + dy * u * hw + dx * v * torso, y: s.y - dx * u * hw + dy * v * torso }) };
}

export function anchor(slot: Slot, r: Rig): Pt {
  if (slot === 'cuffs') return mix(r.p(15), r.p(16), .5);
  return r.at(0, { trousers: 1.6, shirt: .35, tie: .25, vest: .65, jacket: .5 }[slot]);
}

const add = (a: Pt, b: Pt, k = 1): Pt => ({ x: a.x + b.x * k, y: a.y + b.y * k });
const unit = (a: Pt, b: Pt): Pt => { const l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: (b.x - a.x) / l, y: (b.y - a.y) / l }; };
const sharp = (q: Pt): Pt[] => [q, q];
let weave: CanvasPattern | null = null;
function fabric(g: CanvasRenderingContext2D) {
  if (weave) return weave;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d')!;
  for (let i = 0; i < 64; i += 2) for (let j = 0; j < 64; j += 2) {
    x.fillStyle = (i + j) % 8 < 4 ? `rgba(255,255,255,${Math.random() * .09})` : `rgba(0,0,0,${Math.random() * .14})`;
    x.fillRect(i, j, 2, 2);
  }
  return (weave = g.createPattern(c, 'repeat'));
}
/** Curved fabric shape with volume shading. Repeated points make sharp corners. */
function cloth(g: CanvasRenderingContext2D, pts: Pt[], color: string, from: Pt, to: Pt, flat: boolean, depth = .45) {
  g.beginPath();
  const start = mix(pts[pts.length - 1], pts[0], .5);
  g.moveTo(start.x, start.y);
  pts.forEach((q, i) => { const m = mix(q, pts[(i + 1) % pts.length], .5); g.quadraticCurveTo(q.x, q.y, m.x, m.y); });
  g.closePath();
  g.save();
  if (!flat) { g.shadowColor = 'rgba(0,0,0,.4)'; g.shadowBlur = 10; g.shadowOffsetY = 3; }
  g.fillStyle = color; g.fill();
  g.restore();
  if (flat) return;
  const s = g.createLinearGradient(from.x, from.y, to.x, to.y);
  [[0, `rgba(0,0,0,${depth})`], [.22, 'rgba(0,0,0,.06)'], [.4, 'rgba(255,255,255,.13)'], [.7, 'rgba(0,0,0,.05)'], [1, `rgba(0,0,0,${depth})`]]
    .forEach(([at, c]) => s.addColorStop(Number(at), String(c)));
  g.fillStyle = s; g.fill();
  const f = fabric(g);
  if (f) { g.fillStyle = f; g.fill(); }
  g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 1; g.stroke();
}
function line(g: CanvasRenderingContext2D, a: Pt, bend: Pt, b: Pt, width: number, color = 'rgba(0,0,0,.28)') {
  g.beginPath(); g.moveTo(a.x, a.y); g.quadraticCurveTo(bend.x, bend.y, b.x, b.y);
  g.lineCap = 'round'; g.lineWidth = width; g.strokeStyle = color; g.stroke();
}
function button(g: CanvasRenderingContext2D, q: Pt, size: number, color: string) {
  g.beginPath(); g.arc(q.x, q.y, size, 0, 7); g.fillStyle = color; g.fill();
  g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 1; g.stroke();
}
/** Tapered sleeve or trouser leg through three joints, with creases at the middle one. */
function tube(g: CanvasRenderingContext2D, [a, b, c]: Pt[], [wa, wb, wc]: number[], color: string, flat: boolean) {
  const d0 = unit(a, b), d1 = unit(b, c);
  const n = (d: Pt): Pt => ({ x: -d.y, y: d.x });
  const n0 = n(d0), n2 = n(d1), n1 = unit({ x: 0, y: 0 }, add(n0, n2));
  const side = (s: number) => [add(a, n0, s * wa / 2), add(mix(a, b, .5), n0, s * (wa + wb) * .27), add(b, n1, s * wb / 2), ...sharp(add(c, n2, s * wc / 2))];
  cloth(g, [add(a, d0, -wa * .3), ...side(1), ...side(-1).reverse()], color, add(b, n1, -wb * .6), add(b, n1, wb * .6), flat);
  if (flat) return;
  [-.22, 0, .25].forEach((o) => {
    const q = add(b, d0, o * wb);
    line(g, add(q, n1, -wb * .4), add(q, d0, wb * .16), add(q, n1, wb * .25), Math.max(1, wb * .035));
  });
}

export function drawPiece(g: CanvasRenderingContext2D, slot: Slot, color: string, r: Rig) {
  const flat = color === '#fff';
  const k = r.front ? Math.sin(r.yaw) * .35 : 0;
  const P = (u: number, v: number) => r.at(u, v);
  const t = (list: number[][]) => list.map(([u, v]) => P(u, v));
  const body = (pts: Pt[], fill = color, depth = .45) => cloth(g, pts, fill, P(-1.2, .5), P(1.2, .5), flat, depth);
  const px = r.torso * .012;
  const arms = (scale: number) => [[11, 13, 15], [12, 14, 16]].forEach(([s, e, w]) => {
    const u = r.p(s).x < P(0, 0).x ? -.9 : .9;
    tube(g, [P(u, .08), r.p(e), mix(r.p(e), r.p(w), .9)], [r.torso * .27 * scale, r.torso * .19 * scale, r.torso * .12 * scale], color, flat);
  });
  if (slot === 'trousers') {
    [[23, 25, 27], [24, 26, 28]].forEach((ids) => {
      const [hip, knee, ankle] = ids.map(r.p);
      tube(g, [hip, knee, ankle], [r.torso * .34, r.torso * .22, r.torso * .16], color, flat);
      if (!flat) { line(g, mix(hip, knee, .15), knee, ankle, px, 'rgba(255,255,255,.2)'); }
    });
    body(t([[-.78, .88], [0, .9], [.78, .88], [.9, 1.14], [.15, 1.2], [0, 1.34], [-.15, 1.2], [-.9, 1.14]]));
    body(t([[-.79, .88], [-.79, .88], [.79, .88], [.79, .88], [.8, .95], [.8, .95], [-.8, .95], [-.8, .95]]), flat ? color : '#1d1a18', .3);
  } else if (slot === 'shirt') {
    arms(.85);
    body(t([[-.3, -.14], [0, -.04], [.3, -.14], [1.02, -.02], [1.05, .2], [.82, .45], [.76, .75], [.82, 1.04], [-.82, 1.04], [-.76, .75], [-.82, .45], [-1.05, .2], [-1.02, -.02]]), color, .3);
    if (!r.front) return;
    line(g, P(k, .02), P(k, .5), P(k, 1), px * .7);
    [.14, .32, .5, .68, .86].forEach((v) => button(g, P(k, v), px, color));
    [-1, 1].forEach((d) => body([...sharp(P(d * .3, -.16)), ...sharp(P(k, -.02)), ...sharp(P(k + d * .24, .14)), P(d * .4, -.04)], color, .2));
  } else if (slot === 'tie') {
    if (!r.front) return;
    const blade = (pts: number[][]) => cloth(g, pts.flatMap(([u, v]) => sharp(P(k + u, v))), color, P(k - .16, .4), P(k + .16, .4), flat);
    blade([[-.06, .04], [.06, .04], [.15, .68], [0, .81], [-.15, .68]]);
    blade([[-.11, -.05], [.11, -.05], [.065, .07], [-.065, .07]]);
  } else if (slot === 'vest') {
    body([...sharp(P(-.62, -.02)), ...sharp(P(-.3, -.08)), P(k - .12, .3), ...sharp(P(k, .5)), P(k + .12, .3), ...sharp(P(.3, -.08)), ...sharp(P(.62, -.02)), P(.62, .3), P(.72, .7), P(.8, .98), ...sharp(P(k + .12, 1.1)), P(k, 1.03), ...sharp(P(k - .12, 1.1)), P(-.8, .98), P(-.72, .7), P(-.62, .3)]);
    if (!r.front) return;
    line(g, P(k, .5), P(k, .8), P(k, 1.02), px * .7);
    [.57, .7, .83, .96].forEach((v) => button(g, P(k + .04, v), px * 1.2, '#2a2523'));
  } else if (slot === 'jacket') {
    arms(1);
    const hem = [[.86, .74], [.97, 1.18]];
    if (!r.front) {
      body(t([[-.34, -.15], [0, -.1], [.34, -.15], [1.05, -.04], [1.18, .14], [.95, .42], ...hem, [0, 1.2], [-.97, 1.18], [-.86, .74], [-.95, .42], [-1.18, .14], [-1.05, -.04]]));
      line(g, P(0, 0), P(.02, .6), P(0, 1.18), px);
      return;
    }
    [-1, 1].forEach((d) => {
      body([...sharp(P(d * .32, -.15)), P(d * .72, -.1), P(d * 1.1, .0), P(d * 1.17, .16), P(d * .96, .42), P(d * hem[0][0], hem[0][1]), ...sharp(P(d * hem[1][0], hem[1][1])), P(k + d * .3, 1.22), P(k + d * .08, 1.12), ...sharp(P(k + d * .02, .68)), P(k + d * .22, .3)]);
      line(g, P(d * .42, .86), P(d * .6, .87), P(d * .78, .85), px * 1.6);
      line(g, P(d * .8, .2), P(d * .66, .34), P(d * .7, .5), px);
      body([P(d * .31, -.15), ...sharp(P(d * .58, .08)), ...sharp(P(d * .45, .15)), ...sharp(P(d * .62, .19)), P(k + d * .36, .44), ...sharp(P(k + d * .02, .68)), P(k + d * .2, .3)], color, .15);
    });
    line(g, P(.4, .28), P(.52, .29), P(.66, .26), px * 1.5);
    button(g, P(k, .72), px * 1.8, '#231f1d');
  } else {
    [[13, 15], [14, 16]].forEach(([e, w]) => {
      const q = [.86, .91, .96].map((v) => mix(r.p(e), r.p(w), v));
      tube(g, q, [r.torso * .13, r.torso * .125, r.torso * .12], color, flat);
    });
  }
}

export type Photos = Partial<Record<Slot, HTMLCanvasElement>>;
export interface PhotoFit { width: number; length: number; lift: number }

function drawPhoto(g: CanvasRenderingContext2D, slot: Slot, img: HTMLCanvasElement, r: Rig, fit: PhotoFit) {
  const { width: w, height: h } = img;
  // Maps source columns [sx, sx+sw] so that top-left is o, top-right is x and bottom-left is y.
  const place = (sx: number, sw: number, o: Pt, x: Pt, y: Pt) => {
    g.save();
    g.transform((x.x - o.x) / sw, (x.y - o.y) / sw, (y.x - o.x) / h, (y.y - o.y) / h, o.x, o.y);
    g.drawImage(img, sx, 0, sw, h, 0, 0, sw + 1, h);
    g.restore();
  };
  if (slot === 'trousers') {
    const legs = [[23, 27], [24, 28]].sort((a, b) => r.p(a[0]).x - r.p(b[0]).x);
    legs.forEach(([hip, ankle], i) => {
      const u = fit.width * .72, o = r.at(i ? 0 : -u, .9 - fit.lift), x = r.at(i ? u : 0, .9 - fit.lift);
      const a = r.p(ankle), b = r.p(hip);
      place((i * w) / 2, w / 2, o, x, { x: o.x + (a.x - b.x) * fit.length, y: o.y + (a.y - b.y) * fit.length + r.torso * .1 });
    });
  } else {
    const u = fit.width * 1.5, top = -.22 - fit.lift;
    const tall = Math.min(2.6, 2 * u * .36 * (h / w)) * fit.length;
    place(0, w, r.at(-u, top), r.at(u, top), r.at(-u, top + tall));
  }
}

export function drawOutfit(g: CanvasRenderingContext2D, outfit: Outfit, r: Rig, states: Record<Slot, PieceState>, shade: (c: string) => string, photos: Photos = {}, fit: PhotoFit = { width: 1, length: 1, lift: 0 }, filter = 'none') {
  const { width: w, height: h } = g.canvas;
  for (const slot of ORDER) {
    const color = outfit[slot];
    if (!color) continue;
    const s = states[slot];
    s.t += (s.target - s.t) * .18;
    const a = anchor(slot, r), at = mix({ x: s.home.x * w, y: s.home.y * h }, a, s.t), size = .45 + .55 * s.t;
    g.save(); g.translate(at.x, at.y); g.scale(size, size); g.translate(-a.x, -a.y);
    const photo = photos[slot];
    if (photo) { g.filter = filter; drawPhoto(g, slot, photo, r, fit); }
    else drawPiece(g, slot, shade(color), r);
    g.restore();
  }
}

export function lightSampler() {
  const c = document.createElement('canvas'); c.width = c.height = 8;
  const g = c.getContext('2d', { willReadFrequently: true });
  let light = 1, warm = 0;
  return {
    sample(src: CanvasImageSource) {
      if (!g) return;
      g.drawImage(src, 0, 0, 8, 8);
      const d = g.getImageData(0, 0, 8, 8).data;
      let red = 0, green = 0, blue = 0;
      for (let i = 0; i < d.length; i += 4) { red += d[i]; green += d[i + 1]; blue += d[i + 2]; }
      light = Math.max(.65, Math.min(1.2, (red + green + blue) / (64 * 3 * 128)));
      warm = (red - blue) / 64 / 8;
    },
    filter: () => `brightness(${light})`,
    shade(hex: string) {
      const n = parseInt(hex.slice(1), 16);
      return `rgb(${(n >> 16) * light + warm},${((n >> 8) & 255) * light},${(n & 255) * light - warm})`;
    },
  };
}
