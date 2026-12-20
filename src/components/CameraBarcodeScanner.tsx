import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { Camera, CameraOff, RefreshCw, AlertCircle, ImageUp, ExternalLink } from 'lucide-react';

interface CameraBarcodeScannerProps {
  lang: 'ar' | 'en';
  isActive: boolean;
  onScan: (decodedText: string) => void;
  onClose?: () => void;
}

const SUPPORTED_FORMATS = [
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.QR_CODE,
  Html5QrcodeSupportedFormats.UPC_A,
];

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
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  const [status, setStatus] = useState<'idle' | 'starting' | 'running' | 'error'>('idle');
  const [errorText, setErrorText] = useState('');
  const [errorHint, setErrorHint] = useState('');
  const [isPermissionError, setIsPermissionError] = useState(false);
  const [imageStatus, setImageStatus] = useState('');
  const [cameras, setCameras] = useState<{ id: string; label: string }[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [restartKey, setRestartKey] = useState(0);

  const isInIframe = typeof window !== 'undefined' && window.self !== window.top;

  useEffect(() => {
    let cancelled = false;

    const stopScanner = async () => {
      const instance = html5QrRef.current;
      if (instance) {
        try {
          if (instance.isScanning) {
            await instance.stop();
          }
          instance.clear();
        } catch {
          // ignore cleanup errors
        }
        html5QrRef.current = null;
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

      // Check browser mediaDevices support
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

        const instance = new Html5Qrcode(scannerId, {
          formatsToSupport: SUPPORTED_FORMATS,
          verbose: false,
        });
        html5QrRef.current = instance;

        const scannerConfig = {
          fps: 10,
          qrbox: { width: 260, height: 140 },
          aspectRatio: 1.777,
        };

        const handleDecoded = (decodedText: string) => {
          const now = Date.now();
          const last = lastScanRef.current;
          if (last.code === decodedText && now - last.time < 2000) {
            return;
          }
          lastScanRef.current = { code: decodedText, time: now };
          onScanRef.current(decodedText);
        };

        // Try explicitly selected camera first, else prefer back camera then any available camera
        if (selectedCameraId) {
          await instance.start(selectedCameraId, scannerConfig, handleDecoded, () => {});
        } else {
          try {
            await instance.start({ facingMode: 'environment' }, scannerConfig, handleDecoded, () => {});
          } catch {
            // Fallback to default/front camera on laptops & desktops
            await instance.start({ facingMode: 'user' }, scannerConfig, handleDecoded, () => {});
          }
        }

        // Populate camera dropdown silently after permission is already granted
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
                ? 'اضغط على أيقونة القفل/الإعدادات بجانب الرابط للسماح بالكاميرا، أو افتح التطبيق في تبويب جديد (Open in new tab)، أو استخدم زر "مسح من صورة".'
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
            isRtl
              ? 'تعذر تشغيل الكاميرا الآن.'
              : 'Unable to start camera right now.'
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
  }, [isActive, selectedCameraId, restartKey, isRtl, isInIframe]);

  const handleScanImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setImageStatus(isRtl ? 'جاري قراءة الباركود من الصورة...' : 'Reading barcode from image...');

    const tempContainerId = 'gym-barcode-temp-file-reader';
    let tempEl = document.getElementById(tempContainerId);
    if (!tempEl) {
      tempEl = document.createElement('div');
      tempEl.id = tempContainerId;
      tempEl.style.display = 'none';
      document.body.appendChild(tempEl);
    }

    try {
      const fileScanner = new Html5Qrcode(tempContainerId, {
        formatsToSupport: SUPPORTED_FORMATS,
        verbose: false,
      });
      const decoded = await fileScanner.scanFile(file, false);
      fileScanner.clear();
      setImageStatus('');
      onScanRef.current(decoded);
    } catch {
      setImageStatus(
        isRtl
          ? 'لم يتم العثور على باركود واضح في الصورة. جرّب صورة أوضح أو أقرب.'
          : 'No clear barcode detected in this image. Try a sharper, closer photo.'
      );
    }
  };

  if (!isActive) return null;

  return (
    <div className="bg-[#182028] border border-primary/30 rounded-2xl p-4 space-y-3" dir={isRtl ? 'rtl' : 'ltr'}>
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
            capture="environment"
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

          {cameras.length > 1 && (
            <select
              value={selectedCameraId}
              onChange={(e) => setSelectedCameraId(e.target.value)}
              className="!py-1.5 !px-3 !text-xs !rounded-lg max-w-[180px]"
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
              <span>{isRtl ? 'إغلاق الكاميرا' : 'Stop Camera'}</span>
            </button>
          )}
        </div>
      </div>

      <div className="relative rounded-xl overflow-hidden bg-black min-h-[240px] flex items-center justify-center border border-muted-teal/20">
        <div id={scannerId} className="w-full" />

        {status === 'starting' && (
          <div className="absolute inset-0 bg-black/85 flex flex-col items-center justify-center gap-2 text-xs text-light-gray">
            <RefreshCw className="w-5 h-5 text-primary animate-spin" />
            <span>{isRtl ? 'جاري تشغيل الكاميرا...' : 'Starting camera...'}</span>
          </div>
        )}

        {status === 'error' && (
          <div className="absolute inset-0 bg-[#141a20] p-6 flex flex-col items-center justify-center text-center gap-2.5">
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
          ? 'وجّه باركود بطاقة العضو أو المدرب داخل الإطار، أو اضغط "مسح من صورة" لالتقاط أو رفع صورة البطاقة.'
          : 'Align the barcode inside the frame, or click "Scan from Image" to snap/upload a card photo.'}
      </p>
    </div>
  );
}
