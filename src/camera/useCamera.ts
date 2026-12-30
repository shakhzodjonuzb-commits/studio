import { useCallback, useEffect, useRef, useState } from 'react';
export type Source = HTMLVideoElement | HTMLImageElement;

export function useCamera() {
  const source = useRef<Source | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const request = useRef(0);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [error, setError] = useState('');

  const stop = useCallback(() => {
    request.current++;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    source.current = null;
  }, []);
  const video = async (set: (v: HTMLVideoElement) => void) => {
    const v = document.createElement('video');
    v.muted = v.playsInline = v.loop = true;
    set(v);
    await v.play();
    source.current = v;
  };
  const start = useCallback(async (deviceId?: string) => {
    stop();
    const id = request.current;
    setError('');
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: deviceId ? { deviceId: { exact: deviceId } } : { facingMode: 'user', width: { ideal: 1280 } } });
      if (id !== request.current) return s.getTracks().forEach((t) => t.stop());
      stream.current = s;
      s.getVideoTracks()[0].onended = () => setError('Camera disconnected. Start it again or upload a file.');
      await video((v) => { v.srcObject = s; });
      setDevices((await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput'));
    } catch (e) {
      const name = e instanceof DOMException ? e.name : '';
      setError(name === 'NotAllowedError' ? 'Camera blocked. Allow it in your browser settings, or upload a file.'
        : name === 'NotFoundError' ? 'No camera found. Upload a photo or video.'
        : 'Camera unavailable. Close other apps using it, or upload a file.');
    }
  }, [stop]);
  const upload = useCallback(async (file: File) => {
    stop();
    setError('');
    const url = URL.createObjectURL(file);
    try {
      if (file.type.startsWith('video')) await video((v) => { v.src = url; });
      else {
        const img = new Image();
        img.src = url;
        await img.decode();
        source.current = img;
      }
    } catch { setError('That file could not be opened. Try a JPG, PNG or MP4.'); }
  }, [stop]);
  useEffect(() => stop, [stop]);
  return { source, devices, error, start, upload };
}
export const sizeOf = (s: Source) => s instanceof HTMLVideoElement
  ? { w: s.videoWidth, h: s.videoHeight } : { w: s.naturalWidth, h: s.naturalHeight };
