'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, CameraOff, RefreshCw, X } from 'lucide-react';
import { Button, cn } from '@hnw/ui';

type Detector = { detect: (src: CanvasImageSource) => Promise<Array<{ rawValue: string }>> };
declare global { interface Window { BarcodeDetector?: new (o: { formats: string[] }) => Detector } }

/**
 * Camera QR scanner for partner desks. Uses the browser's built-in BarcodeDetector when it exists, otherwise decodes
 * frames with jsQR. Video never leaves the device; only the decoded text is passed to `onResult`.
 */
export function QrScanner({ onResult, onClose, className }: { onResult: (text: string) => void; onClose?: () => void; className?: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const raf = useRef<number>(0);
  const done = useRef(false);
  const [state, setState] = useState<'starting' | 'scanning' | 'denied' | 'unsupported' | 'error'>('starting');
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');

  const stop = useCallback(() => {
    cancelAnimationFrame(raf.current);
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  }, []);

  useEffect(() => {
    done.current = false;
    let cancelled = false;
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) { setState('unsupported'); return; }
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
        if (cancelled) { s.getTracks().forEach((t) => t.stop()); return; }
        stream.current = s;
        const v = video.current!;
        v.srcObject = s;
        await v.play();
        setState('scanning');
        const native = window.BarcodeDetector ? new window.BarcodeDetector({ formats: ['qr_code'] }) : null;
        const jsQR = native ? null : (await import('jsqr')).default;
        const ctx = canvas.current!.getContext('2d', { willReadFrequently: true })!;
        let last = 0;
        const tick = async (t: number) => {
          if (cancelled || done.current) return;
          if (t - last > 120 && v.readyState >= 2) {
            last = t;
            let text: string | null = null;
            try {
              if (native) text = (await native.detect(v))[0]?.rawValue ?? null;
              else if (jsQR) {
                const w = Math.min(640, v.videoWidth); const h = Math.round((v.videoHeight / v.videoWidth) * w);
                canvas.current!.width = w; canvas.current!.height = h;
                ctx.drawImage(v, 0, 0, w, h);
                text = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' })?.data ?? null;
              }
            } catch { /* keep scanning */ }
            if (text) {
              done.current = true;
              navigator.vibrate?.(60);
              stop();
              onResult(text);
              return;
            }
          }
          raf.current = requestAnimationFrame(tick);
        };
        raf.current = requestAnimationFrame(tick);
      } catch (e) {
        setState((e as DOMException)?.name === 'NotAllowedError' ? 'denied' : 'error');
      }
    })();
    return () => { cancelled = true; stop(); };
  }, [facing, onResult, stop]);

  return (
    <div className={cn('overflow-hidden rounded-3xl bg-black text-white', className)}>
      <div className="relative aspect-[4/3] w-full sm:aspect-video">
        <video ref={video} className="absolute inset-0 h-full w-full object-cover" playsInline muted aria-label="Camera preview" />
        <canvas ref={canvas} className="hidden" />
        {state === 'scanning' && (
          <div aria-hidden className="pointer-events-none absolute inset-0 grid place-items-center">
            <div className="relative h-[62%] aspect-square rounded-[28px] shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]">
              <span className="absolute -left-0.5 -top-0.5 h-8 w-8 rounded-tl-[28px] border-l-4 border-t-4 border-white" />
              <span className="absolute -right-0.5 -top-0.5 h-8 w-8 rounded-tr-[28px] border-r-4 border-t-4 border-white" />
              <span className="absolute -bottom-0.5 -left-0.5 h-8 w-8 rounded-bl-[28px] border-b-4 border-l-4 border-white" />
              <span className="absolute -bottom-0.5 -right-0.5 h-8 w-8 rounded-br-[28px] border-b-4 border-r-4 border-white" />
              <span className="absolute inset-x-4 top-1/2 h-0.5 animate-pulse rounded bg-orange" />
            </div>
          </div>
        )}
        {state !== 'scanning' && (
          <div className="absolute inset-0 grid place-items-center p-6 text-center" role="status">
            {state === 'starting' ? <p className="flex items-center gap-2 text-sm"><Camera className="h-5 w-5 animate-pulse" aria-hidden />Starting camera…</p> : (
              <div className="max-w-xs space-y-2">
                <CameraOff className="mx-auto h-8 w-8 text-white/70" aria-hidden />
                <p className="font-semibold">{state === 'denied' ? 'Camera permission is off' : state === 'unsupported' ? 'This browser can’t use the camera' : 'The camera couldn’t start'}</p>
                <p className="text-sm text-white/70">{state === 'denied' ? 'Allow camera access for this site in your browser settings, or type the card code instead.' : 'Use a handheld scanner or type the card code instead.'}</p>
              </div>
            )}
          </div>
        )}
      </div>
      <div className="flex items-center justify-between gap-2 bg-neutral-900 px-4 py-3">
        <p className="text-xs text-white/70">Point the camera at the member&apos;s HNW card QR.</p>
        <div className="flex gap-2">
          <Button type="button" size="sm" variant="ghost" className="text-white hover:bg-white/10" onClick={() => setFacing((f) => (f === 'environment' ? 'user' : 'environment'))} aria-label="Switch camera"><RefreshCw className="h-4 w-4" aria-hidden /></Button>
          {onClose && <Button type="button" size="sm" variant="ghost" className="text-white hover:bg-white/10" onClick={() => { stop(); onClose(); }} aria-label="Close camera"><X className="h-4 w-4" aria-hidden /></Button>}
        </div>
      </div>
    </div>
  );
}

/** A "Scan with camera" button that opens the scanner inline and hands back the decoded text. */
export function ScanButton({ onResult, label = 'Scan with camera', className }: { onResult: (text: string) => void; label?: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const handle = useCallback((t: string) => { setOpen(false); onResult(t); }, [onResult]);
  return (
    <div className={className}>
      {open ? <QrScanner onResult={handle} onClose={() => setOpen(false)} /> : (
        <Button type="button" variant="primary" size="lg" className="w-full" onClick={() => setOpen(true)}><Camera className="h-5 w-5" aria-hidden />{label}</Button>
      )}
    </div>
  );
}
