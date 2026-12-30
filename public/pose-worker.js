const CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
let detector;
async function init() {
  const res = await fetch(CDN + '/vision_bundle.cjs');
  if (!res.ok) throw new Error('Could not download the tracker');
  const mod = { exports: {} };
  new Function('module', 'exports', await res.text())(mod, mod.exports);
  const { FilesetResolver, PoseLandmarker } = mod.exports;
  const files = await FilesetResolver.forVisionTasks(CDN + '/wasm');
  const make = (delegate) => PoseLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: MODEL, delegate }, runningMode: 'VIDEO', numPoses: 1 });
  detector = await make('GPU').catch(() => make('CPU'));
  postMessage({ type: 'ready' });
}
onmessage = ({ data }) => {
  const start = performance.now();
  try {
    const r = detector.detectForVideo(data.bitmap, start);
    postMessage({ type: 'result', lm: r.landmarks[0] ?? null, world: r.worldLandmarks[0] ?? null, ms: performance.now() - start });
  } catch (e) { postMessage({ type: 'error', message: String(e) }); }
  finally { data.bitmap.close(); }
};
init().catch((e) => postMessage({ type: 'error', message: String(e) }));
