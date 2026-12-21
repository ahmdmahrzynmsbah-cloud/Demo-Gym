import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import {
  Camera,
  CameraOff,
  RefreshCw,
  AlertCircle,
  ImageUp,
  ExternalLink,
  Flashlight,
  CheckCircle2,
} from 'lucide-react';

interface CameraBarcodeScannerProps {
  lang: 'ar' | 'en';
  isActive: boolean;
  onScan: (decodedText: string) => void;
  onClose?: () => void;
}

const SUPPORTED_FORMATS = [
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.CODE_93,
  Html5QrcodeSupportedFormats.CODABAR,
  Html5QrcodeSupportedFormats.ITF,
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.QR_CODE,
];

const NATIVE_DETECTOR_FORMATS = [
  'code_128',
  'code_39',
  'code_93',
  'codabar',
  'itf',
  'ean_13',
  'ean_8',
  'upc_a',
  'upc_e',
  'qr_code',
];

type NativeBarcodeDetectorInstance = {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue: string }>>;
};

type NativeBarcodeDetectorConstructor = {
  new (options?: { formats?: string[] }): NativeBarcodeDetectorInstance;
  getSupportedFormats?: () => Promise<string[]>;
};

async function createNativeBarcodeDetector(): Promise<NativeBarcodeDetectorInstance | null> {
  if (typeof window === 'undefined' || !('BarcodeDetector' in window)) return null;
  const DetectorCtor = (window as unknown as { BarcodeDetector?: NativeBarcodeDetectorConstructor })
    .BarcodeDetector;
  if (!DetectorCtor) return null;

  try {
    let formats = NATIVE_DETECTOR_FORMATS;
    if (typeof DetectorCtor.getSupportedFormats === 'function') {
      const supported = await DetectorCtor.getSupportedFormats();
      const filtered = NATIVE_DETECTOR_FORMATS.filter((f) => supported.includes(f));
      if (filtered.length === 0) return null;
      formats = filtered;
    }
    return new DetectorCtor({ formats });
  } catch {
    return null;
  }
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

function renderPreparedCanvas(
  img: HTMLImageElement,
  rotationDeg: number,
  maxDim = 1600,
  mode: 'normal' | 'threshold' | 'inverted' = 'normal'
): HTMLCanvasElement {
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));
  const pad = 44; // generous white quiet-zone border

  const rotated = rotationDeg === 90 || rotationDeg === 270;
  const canvas = document.createElement('canvas');
  canvas.width = (rotated ? h : w) + pad * 2;
  canvas.height = (rotated ? w : h) + pad * 2;

  const ctx = canvas.getContext('2d', { willReadFrequently: mode !== 'normal' });
  if (!ctx) return canvas;

  ctx.fillStyle = mode === 'inverted' ? '#000000' : '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((rotationDeg * Math.PI) / 180);
  // Use high-quality smoothing when downscaling so thin 1D Code-128 bars are never dropped
  ctx.imageSmoothingEnabled = scale < 1;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, -w / 2, -h / 2, w, h);
  ctx.restore();

  if (mode !== 'normal') {
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = imgData.data;
    let min = 255;
    let max = 0;
    let sum = 0;
    const pixelCount = d.length / 4;
    for (let i = 0; i < d.length; i += 4) {
      const lum = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
      if (lum < min) min = lum;
      if (lum > max) max = lum;
      sum += lum;
    }
    const avg = sum / Math.max(1, pixelCount);
    const range = Math.max(1, max - min);
    // Adaptive threshold handles dim indoor lighting and glared screens
    const normalizedThreshold = Math.max(90, Math.min(175, ((avg - min) / range) * 255 * 0.94));
    for (let i = 0; i < d.length; i += 4) {
      const lum = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
      const stretched = Math.max(0, Math.min(255, ((lum - min) / range) * 255));
      const isDark = stretched < normalizedThreshold;
      const bw = mode === 'inverted' ? (isDark ? 255 : 0) : (isDark ? 0 : 255);
      d[i] = bw;
      d[i + 1] = bw;
      d[i + 2] = bw;
    }
    ctx.putImageData(imgData, 0, 0);
  }

  return canvas;
}

function canvasToFile(canvas: HTMLCanvasElement, name: string): Promise<File> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Failed to encode canvas'));
          return;
        }
        resolve(new File([blob], name, { type: 'image/png' }));
      },
      'image/png',
      1.0
    );
  });
}

export default function CameraBarcodeScanner({
  lang,
  isActive,
  onScan,
  onClose,
}: CameraBarcodeScannerProps) {
  const isRtl = lang === 'ar';
  const scannerId = 'gym-barcode-camera-reader';
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const html5QrRef = useRef<Html5Qrcode | null>(null);
  const lastScanRef = useRef<{ code: string; time: number }>({ code: '', time: 0 });
  const isRtlRef = useRef(isRtl);
  isRtlRef.current = isRtl;
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  const [status, setStatus] = useState<'idle' | 'starting' | 'running' | 'error'>('idle');
  const [errorText, setErrorText] = useState('');
  const [errorHint, setErrorHint] = useState('');
  const [isPermissionError, setIsPermissionError] = useState(false);
  const [imageStatus, setImageStatus] = useState('');
  const [lastDetected, setLastDetected] = useState('');
  const [cameras, setCameras] = useState<{ id: string; label: string }[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [restartKey, setRestartKey] = useState(0);

  const isInIframe = typeof window !== 'undefined' && window.self !== window.top;

  const dispatchDecoded = (rawValue: string) => {
    const cleaned = (rawValue || '').trim();
    if (!cleaned) return;
    const now = Date.now();
    const last = lastScanRef.current;
    if (last.code === cleaned && now - last.time < 1800) {
      return;
    }
    lastScanRef.current = { code: cleaned, time: now };
    setLastDetected(cleaned);
    setTimeout(() => {
      setLastDetected((prev) => (prev === cleaned ? '' : prev));
    }, 1800);
    onScanRef.current(cleaned);
  };

  useEffect(() => {
    let cancelled = false;
    let nativeLoopTimer: number | null = null;

    const stopNativeLoop = () => {
      if (nativeLoopTimer !== null) {
        window.clearInterval(nativeLoopTimer);
        nativeLoopTimer = null;
      }
    };

    const stopScanner = async () => {
      stopNativeLoop();
      const instance = html5QrRef.current;
      html5QrRef.current = null;
      if (instance) {
        try {
          if (instance.isScanning) {
            await instance.stop();
          }
        } catch {
          // ignore stop race errors
        }
        try {
          instance.clear();
        } catch {
          // ignore clear errors
        }
      }
      if (!cancelled) {
        setTorchSupported(false);
        setTorchOn(false);
      }
    };

    const startScanner = async () => {
      if (!isActive) {
        await stopScanner();
        if (!cancelled) setStatus('idle');
        return;
      }

      setStatus('starting');
      setErrorText('');
      setErrorHint('');
      setIsPermissionError(false);
      setImageStatus('');

      if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        if (!cancelled) {
          setStatus('error');
          setErrorText(
            isRtl
              ? 'المتصفح الحالي لا يدعم تشغيل الكاميرا هنا (يتطلب رابط HTTPS أو نافذة مستقلة).'
              : 'This browser context does not support live camera access (requires HTTPS or standalone tab).'
          );
          setErrorHint(
            isRtl
              ? 'يمكنك فتح التطبيق في تبويب جديد أو رفع صورة الباركود أو استخدام قارئ USB.'
              : 'Open in a new tab, upload a barcode image, or use a USB scanner.'
          );
        }
        return;
      }

      try {
        await stopScanner();
        if (cancelled) return;

        const instance = new Html5Qrcode(scannerId, {
          formatsToSupport: SUPPORTED_FORMATS,
          verbose: false,
          useBarCodeDetectorIfSupported: true,
          experimentalFeatures: {
            useBarCodeDetectorIfSupported: true,
          },
        });
        html5QrRef.current = instance;

        const scannerConfig = {
          fps: 15,
          disableFlip: false,
          // Wide dynamic scan box tailored for 1D Code-128 barcodes + quiet zones
          qrbox: (viewfinderWidth: number, viewfinderHeight: number) => {
            const width = Math.max(180, Math.min(Math.floor(viewfinderWidth * 0.92), 540));
            const height = Math.max(120, Math.min(Math.floor(viewfinderHeight * 0.72), 280));
            return { width, height };
          },
          videoConstraints: {
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        };

        const handleDecoded = (decodedText: string) => {
          dispatchDecoded(decodedText);
        };

        // Html5Qrcode.start() requires the 1st arg to be a string ID or a 1-key facingMode object;
        // passing width/height inside the 1st arg causes "should have exactly 1 key" errors.
        if (selectedCameraId) {
          try {
            await instance.start(
              selectedCameraId,
              {
                ...scannerConfig,
                videoConstraints: {
                  deviceId: { exact: selectedCameraId },
                  width: { ideal: 1280 },
                  height: { ideal: 720 },
                },
              },
              handleDecoded,
              () => {}
            );
          } catch {
            // Fallback without strict resolution constraints if the camera rejects 720p
            await instance.start(selectedCameraId, { ...scannerConfig, videoConstraints: undefined }, handleDecoded, () => {});
          }
        } else {
          try {
            await instance.start(
              { facingMode: 'environment' },
              {
                ...scannerConfig,
                videoConstraints: {
                  facingMode: { ideal: 'environment' },
                  width: { ideal: 1280 },
                  height: { ideal: 720 },
                },
              },
              handleDecoded,
              () => {}
            );
          } catch {
            try {
              await instance.start(
                { facingMode: 'environment' },
                { ...scannerConfig, videoConstraints: undefined },
                handleDecoded,
                () => {}
              );
            } catch {
              // Fallback for laptops/desktops with front webcam only
              await instance.start(
                { facingMode: 'user' },
                { ...scannerConfig, videoConstraints: undefined },
                handleDecoded,
                () => {}
              );
            }
          }
        }

        if (cancelled) {
          await stopScanner();
          return;
        }

        // Try enabling continuous autofocus + detect torch capability on phones
        try {
          const caps = instance.getRunningTrackCapabilities() as MediaTrackCapabilities & {
            torch?: boolean;
            focusMode?: string[];
          };
          if (caps?.torch) {
            setTorchSupported(true);
          }
          if (Array.isArray(caps?.focusMode) && caps.focusMode.includes('continuous')) {
            await instance.applyVideoConstraints({
              advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet],
            });
          }
        } catch {
          // non-fatal on desktop webcams
        }

        // Secondary full-frame native BarcodeDetector loop (no crop restriction!)
        const nativeDetector = await createNativeBarcodeDetector();
        if (nativeDetector && !cancelled) {
          let busy = false;
          nativeLoopTimer = window.setInterval(async () => {
            if (busy || cancelled) return;
            const container = document.getElementById(scannerId);
            const video = container?.querySelector('video') as HTMLVideoElement | null;
            if (!video || video.readyState < 2 || video.videoWidth === 0) return;
            busy = true;
            try {
              const results = await nativeDetector.detect(video);
              if (results && results.length > 0 && results[0].rawValue) {
                dispatchDecoded(results[0].rawValue);
              }
            } catch {
              // ignore frame errors
            } finally {
              busy = false;
            }
          }, 220);
        }

        // Populate camera selector silently after permission is granted
        try {
          const devices = await Html5Qrcode.getCameras();
          if (!cancelled && devices && devices.length > 0) {
            setCameras(devices);
          }
        } catch {
          // non-fatal
        }

        if (!cancelled) {
          setStatus('running');
        }
      } catch (err) {
        if (cancelled) return;
        setStatus('error');
        const msg = err instanceof Error ? `${err.name} ${err.message}` : String(err || '');

        if (/notallowed|permission|denied/i.test(msg)) {
          setIsPermissionError(true);
          setErrorText(
            isRtl
              ? 'صلاحية الكاميرا مرفوضة أو محجوبة داخل نافذة المعاينة.'
              : 'Camera permission is denied or blocked inside the preview frame.'
          );
          setErrorHint(
            isInIframe
              ? isRtl
                ? 'اضغط على أيقونة القفل/الإعدادات بجانب الرابط للسماح بالكاميرا، أو افتح التطبيق في تبويب جديد، أو استخدم زر "مسح من صورة".'
                : 'Allow camera in browser site settings, open the app in a new tab, or use "Scan from image".'
              : isRtl
              ? 'اضغط على أيقونة الإعدادات بجانب رابط الموقع ثم اجعل الكاميرا "سماح (Allow)" واضغط إعادة المحاولة.'
              : 'Click the site settings icon next to the address bar, set Camera to Allow, and retry.'
          );
        } else if (/notfound|devicenotfound|no camera/i.test(msg)) {
          setErrorText(
            isRtl
              ? 'لم يتم العثور على كاميرا متصلة بهذا الجهاز.'
              : 'No camera was found on this device.'
          );
          setErrorHint(
            isRtl
              ? 'استخدم قارئ الباركود USB أو كتابة الكود يدوياً أو زر "مسح من صورة".'
              : 'Use a USB barcode scanner, manual input, or "Scan from image".'
          );
        } else if (/notreadable|trackstart|in use/i.test(msg)) {
          setErrorText(
            isRtl
              ? 'الكاميرا مستخدمة حالياً بواسطة برنامج أو تبويب آخر.'
              : 'The camera is currently in use by another app or tab.'
          );
          setErrorHint(
            isRtl
              ? 'أغلق البرامج الأخرى التي تستخدم الكاميرا ثم اضغط إعادة المحاولة.'
              : 'Close other apps using the camera and retry.'
          );
        } else {
          setErrorText(
            isRtl ? 'تعذر تشغيل الكاميرا الآن.' : 'Unable to start camera right now.'
          );
          setErrorHint(
            isRtl
              ? 'يمكنك استخدام قارئ الباركود USB أو مسح صورة البطاقة أو كتابة الكود يدوياً.'
              : 'You can use a USB scanner, scan from an image, or enter the code manually.'
          );
        }
      }
    };

    startScanner();

    return () => {
      cancelled = true;
      stopScanner();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, selectedCameraId, restartKey, isInIframe]);

  const handleToggleTorch = async () => {
    const instance = html5QrRef.current;
    if (!instance || !torchSupported) return;
    const next = !torchOn;
    try {
      await instance.applyVideoConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      // ignore unsupported torch toggle
    }
  };

  const handleScanImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setImageStatus(isRtl ? 'جاري قراءة الباركود من الصورة...' : 'Reading barcode from image...');

    const tryNativeOnSource = async (source: ImageBitmapSource): Promise<string | null> => {
      const detector = await createNativeBarcodeDetector();
      if (!detector) return null;
      try {
        const res = await detector.detect(source);
        return res?.[0]?.rawValue || null;
      } catch {
        return null;
      }
    };

    const tempContainerId = 'gym-barcode-temp-file-reader';
    let tempEl = document.getElementById(tempContainerId);
    if (!tempEl) {
      tempEl = document.createElement('div');
      tempEl.id = tempContainerId;
      tempEl.style.position = 'fixed';
      tempEl.style.left = '-9999px';
      tempEl.style.top = '0';
      tempEl.style.width = '320px';
      tempEl.style.height = '240px';
      tempEl.style.opacity = '0';
      tempEl.style.pointerEvents = 'none';
      document.body.appendChild(tempEl);
    }

    const tryHtml5ScanFile = async (targetFile: File): Promise<string | null> => {
      let scanner: Html5Qrcode | null = null;
      try {
        scanner = new Html5Qrcode(tempContainerId, {
          formatsToSupport: SUPPORTED_FORMATS,
          verbose: false,
          useBarCodeDetectorIfSupported: true,
          experimentalFeatures: { useBarCodeDetectorIfSupported: true },
        });
        const decoded = await scanner.scanFile(targetFile, false);
        return decoded || null;
      } catch {
        return null;
      } finally {
        try {
          scanner?.clear();
        } catch {
          // ignore cleanup
        }
      }
    };

    try {
      // Pass 1: direct image element with native BarcodeDetector (fastest & sharpest)
      const img = await loadImageElement(file);
      let decoded = await tryNativeOnSource(img);

      // Pass 2: original file with Html5Qrcode / ZXing
      if (!decoded) {
        decoded = await tryHtml5ScanFile(file);
      }

      // Pass 3: padded, high-quality resized, adaptive threshold, inverted & rotated canvases
      if (!decoded) {
        const attempts: Array<{ rot: number; mode: 'normal' | 'threshold' | 'inverted' }> = [
          { rot: 0, mode: 'normal' },
          { rot: 0, mode: 'threshold' },
          { rot: 90, mode: 'normal' },
          { rot: 270, mode: 'normal' },
          { rot: 90, mode: 'threshold' },
          { rot: 0, mode: 'inverted' },
        ];
        for (const attempt of attempts) {
          const canvas = renderPreparedCanvas(img, attempt.rot, 1600, attempt.mode);
          decoded = await tryNativeOnSource(canvas);
          if (!decoded) {
            const preparedFile = await canvasToFile(canvas, 'barcode-prepared.png');
            decoded = await tryHtml5ScanFile(preparedFile);
          }
          if (decoded) break;
        }
      }

      if (decoded) {
        setImageStatus('');
        dispatchDecoded(decoded);
      } else {
        setImageStatus(
          isRtl
            ? 'لم يتم العثور على باركود واضح في الصورة. تأكد من الإضاءة وقرب الصورة من الباركود بدون ميل حاد.'
            : 'No clear barcode detected in this image. Ensure good lighting and hold the camera close and level.'
        );
      }
    } catch {
      setImageStatus(
        isRtl
          ? 'تعذر قراءة ملف الصورة. جرّب صورة PNG أو JPG واضحة.'
          : 'Could not read this image file. Try a clear PNG or JPG image.'
      );
    }
  };

  if (!isActive) return null;

  return (
    <div className="bg-[#182028] border border-primary/30 rounded-2xl p-3.5 sm:p-4 space-y-3" dir={isRtl ? 'rtl' : 'ltr'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-bold text-white">
          <Camera className="w-4 h-4 text-primary shrink-0" />
          <span>{isRtl ? 'ماسح الكاميرا المباشر' : 'Live Camera Scanner'}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleScanImageFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-primary bg-primary/10 hover:bg-primary/20 border border-primary/35 rounded-lg cursor-pointer transition-colors whitespace-nowrap"
          >
            <ImageUp className="w-3.5 h-3.5" />
            <span>{isRtl ? 'مسح من صورة' : 'Scan from Image'}</span>
          </button>

          {torchSupported && status === 'running' && (
            <button
              type="button"
              onClick={handleToggleTorch}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-bold rounded-lg border cursor-pointer transition-colors ${
                torchOn
                  ? 'bg-primary text-black border-primary'
                  : 'bg-slate-gray/40 text-light-gray border-muted-teal/20 hover:border-primary/40'
              }`}
              title={isRtl ? 'تشغيل/إطفاء الفلاش' : 'Toggle Flashlight'}
            >
              <Flashlight className="w-3.5 h-3.5" />
            </button>
          )}

          {cameras.length > 1 && (
            <select
              value={selectedCameraId}
              onChange={(e) => setSelectedCameraId(e.target.value)}
              className="!py-1.5 !px-3 !text-xs !rounded-lg max-w-[160px]"
            >
              {cameras.map((cam, idx) => (
                <option key={cam.id} value={cam.id} className="bg-dark-charcoal text-white">
                  {cam.label || `${isRtl ? 'كاميرا' : 'Camera'} ${idx + 1}`}
                </option>
              ))}
            </select>
          )}

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-light-gray bg-slate-gray/40 hover:bg-slate-gray/70 border border-muted-teal/20 rounded-lg cursor-pointer transition-colors whitespace-nowrap"
            >
              <CameraOff className="w-3.5 h-3.5" />
              <span>{isRtl ? 'إغلاق' : 'Stop'}</span>
            </button>
          )}
        </div>
      </div>

      <div className="relative rounded-xl overflow-hidden bg-black min-h-[240px] sm:min-h-[280px] flex items-center justify-center border border-muted-teal/20">
        <div id={scannerId} className="w-full" />

        {lastDetected && status === 'running' && (
          <div className="absolute top-3 inset-x-3 flex justify-center pointer-events-none z-10">
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600/95 text-white text-xs font-bold shadow-lg tabular-nums">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span dir="ltr">{lastDetected}</span>
            </div>
          </div>
        )}

        {status === 'starting' && (
          <div className="absolute inset-0 bg-black/85 flex flex-col items-center justify-center gap-2 text-xs text-light-gray">
            <RefreshCw className="w-5 h-5 text-primary animate-spin" />
            <span>{isRtl ? 'جاري تشغيل الكاميرا...' : 'Starting camera...'}</span>
          </div>
        )}

        {status === 'error' && (
          <div className="absolute inset-0 bg-[#141a20] p-5 flex flex-col items-center justify-center text-center gap-2.5">
            <AlertCircle className="w-8 h-8 text-amber-400 shrink-0" />
            <p className="text-sm font-bold text-white max-w-md">{errorText}</p>
            {errorHint && (
              <p className="text-xs text-muted-teal max-w-md leading-relaxed">{errorHint}</p>
            )}
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRestartKey((k) => k + 1)}
                className="px-4 py-2 bg-primary text-black text-xs font-bold rounded-lg cursor-pointer hover:opacity-90 transition-opacity"
              >
                {isRtl ? 'إعادة المحاولة' : 'Retry'}
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-1.5 px-4 py-2 bg-slate-gray/60 hover:bg-slate-gray border border-muted-teal/30 text-white text-xs font-bold rounded-lg cursor-pointer transition-colors"
              >
                <ImageUp className="w-3.5 h-3.5 text-primary" />
                <span>{isRtl ? 'رفع صورة باركود' : 'Upload Barcode Image'}</span>
              </button>
              {isPermissionError && isInIframe && (
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1.5 px-4 py-2 bg-[#1e262d] hover:bg-[#28333c] border border-primary/30 text-primary text-xs font-bold rounded-lg transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{isRtl ? 'فتح في تبويب جديد' : 'Open in New Tab'}</span>
                </a>
              )}
            </div>
          </div>
        )}
      </div>

      {imageStatus && (
        <p className="text-xs text-amber-300 text-center font-semibold">{imageStatus}</p>
      )}

      <p className="text-[11px] text-muted-teal text-center">
        {isRtl
          ? 'وجّه الباركود أفقياً داخل الإطار مع إضاءة واضحة، أو اضغط "مسح من صورة" لرفع صورة البطاقة.'
          : 'Hold the barcode horizontally inside the frame with good light, or click "Scan from Image".'}
      </p>
    </div>
  );
}
