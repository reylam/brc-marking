import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CameraOff,
  KeyRound,
  Loader2,
  LogOut,
  QrCode,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import {
  Html5Qrcode,
  Html5QrcodeScannerState,
  Html5QrcodeSupportedFormats,
} from 'html5-qrcode';
import logoImg from '../assets/logo.jpg';
import { mapCameraError, parseVenueQrPayload } from '../lib/attendance';
import type { Category, Team } from '../types';

interface AttendanceScanViewProps {
  team: Team;
  category: Category;
  onVerifyCheckIn: (token: string) => Promise<void>;
  onLogout: () => void;
}

const SCANNER_ELEMENT_ID = 'brc-qr-reader';
const SUPPORTED_FORMATS = [
  Html5QrcodeSupportedFormats.QR_CODE,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
];

export const AttendanceScanView: React.FC<AttendanceScanViewProps> = ({
  team,
  category,
  onVerifyCheckIn,
  onLogout,
}) => {
  const [cameraStatus, setCameraStatus] = useState<'starting' | 'active' | 'error'>('starting');
  const [cameraError, setCameraError] = useState('');
  const [scanError, setScanError] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [restartTick, setRestartTick] = useState(0);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const busyRef = useRef(false);
  const lastInvalidRef = useRef<{ raw: string; at: number }>({ raw: '', at: 0 });
  const verifyRef = useRef(onVerifyCheckIn);
  verifyRef.current = onVerifyCheckIn;

  const stopScannerSafely = useCallback(async () => {
    const instance = scannerRef.current;
    if (!instance) return;
    try {
      const state = instance.getState();
      if (
        state === Html5QrcodeScannerState.SCANNING ||
        state === Html5QrcodeScannerState.PAUSED
      ) {
        await instance.stop();
      }
      instance.clear();
    } catch {
      // ignore cleanup errors when camera already stopped
    }
  }, []);

  const submitPayload = useCallback(
    async (raw: string, fromCamera: boolean) => {
      if (busyRef.current) return;

      const parsed = parseVenueQrPayload(raw);
      if (!parsed.ok) {
        if (fromCamera) {
          const now = Date.now();
          if (
            lastInvalidRef.current.raw === raw &&
            now - lastInvalidRef.current.at < 2500
          ) {
            return;
          }
          lastInvalidRef.current = { raw, at: now };
        }
        setScanError(parsed.error);
        return;
      }

      busyRef.current = true;
      setVerifying(true);
      setScanError('');

      try {
        await verifyRef.current(parsed.token);
        await stopScannerSafely();
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Verifikasi gagal. Periksa koneksi internet Anda lalu coba lagi.';
        setScanError(message);
        if (fromCamera) {
          lastInvalidRef.current = { raw, at: Date.now() };
          setTimeout(() => {
            busyRef.current = false;
          }, 2000);
        } else {
          busyRef.current = false;
        }
      } finally {
        setVerifying(false);
      }
    },
    [stopScannerSafely]
  );

  useEffect(() => {
    let cancelled = false;

    const startCamera = async () => {
      setCameraStatus('starting');
      setCameraError('');

      if (typeof window !== 'undefined' && !window.isSecureContext) {
        setCameraStatus('error');
        setCameraError(mapCameraError(null, false));
        return;
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraStatus('error');
        setCameraError(
          'Browser ini tidak mendukung akses kamera web. Gunakan input kode manual di bawah.'
        );
        return;
      }

      await stopScannerSafely();
      if (cancelled) return;

      const scanner = new Html5Qrcode(SCANNER_ELEMENT_ID, {
        formatsToSupport: SUPPORTED_FORMATS,
        verbose: false,
      });
      scannerRef.current = scanner;

      try {
        await scanner.start(
          { facingMode: 'environment' },
          {
            fps: 10,
            qrbox: (viewfinderWidth, viewfinderHeight) => {
              const edge = Math.max(160, Math.min(260, Math.floor(Math.min(viewfinderWidth, viewfinderHeight) * 0.72)));
              return { width: edge, height: edge };
            },
            aspectRatio: 1,
          },
          (decodedText) => {
            if (!cancelled) {
              void submitPayload(decodedText, true);
            }
          },
          () => {
            // Frame without QR code detected; ignore normal scan misses
          }
        );

        if (cancelled) {
          await stopScannerSafely();
          return;
        }
        setCameraStatus('active');
      } catch (err) {
        if (cancelled) return;
        setCameraStatus('error');
        setCameraError(mapCameraError(err, window.isSecureContext));
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      void stopScannerSafely();
    };
  }, [restartTick, stopScannerSafely, submitPayload]);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitPayload(manualCode, false);
  };

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-neutral-900">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 border-b border-neutral-200 bg-white">
        <div className="mx-auto flex max-w-2xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <img
              src={logoImg}
              alt="BRC 2026"
              className="h-8 w-8 rounded-md border border-neutral-200 object-cover"
            />
            <div>
              <p className="text-sm font-semibold leading-tight text-neutral-900">
                Verifikasi Kehadiran BRC 2026
              </p>
              <p className="text-[11px] text-neutral-500">Registrasi Ulang Lokasi Lomba</p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="hidden rounded border border-neutral-200 bg-neutral-50 px-2.5 py-1 font-mono text-xs font-medium text-neutral-700 sm:inline-block">
              {team.team_code}
            </span>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 px-3 py-1.5 text-xs font-medium text-neutral-600 transition hover:bg-neutral-100 hover:text-neutral-900"
            >
              <LogOut className="h-3.5 w-3.5" />
              Keluar
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-5 px-4 py-6 sm:px-6 sm:py-8">
        {/* Team Summary Banner */}
        <section className="rounded-xl border border-neutral-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-[#0B1F33] px-2 py-0.5 font-mono text-xs font-semibold text-white">
                  {team.team_code}
                </span>
                <span className="text-xs font-medium text-neutral-500">{category.name}</span>
              </div>
              <h1 className="mt-2 text-lg font-semibold tracking-tight text-neutral-900">
                {team.team_name}
              </h1>
              <p className="text-xs text-neutral-500">
                Ketua Tim: <span className="font-medium text-neutral-700">{team.leader_name || '-'}</span>
                {team.institution ? ` · ${team.institution}` : ''}
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800">
              <QrCode className="h-3.5 w-3.5" />
              Wajib Scan di Venue
            </span>
          </div>
          <p className="mt-3 border-t border-neutral-100 pt-3 text-xs leading-relaxed text-neutral-600">
            Sebelum mengakses Dashboard Portal Peserta, pindai <b>QR Code / Barcode Kehadiran</b> resmi
            yang tersedia di meja registrasi panitia BINUS Robotics Cup 2026.
          </p>
        </section>

        {/* Camera Scanner Card */}
        <section className="overflow-hidden rounded-xl border border-neutral-200 bg-white">
          <div className="flex items-center justify-between border-b border-neutral-100 px-5 py-3.5">
            <div className="flex items-center gap-2">
              <Camera className="h-4 w-4 text-[#0B1F33]" />
              <h2 className="text-sm font-semibold text-neutral-900">Pindai QR Code / Barcode Venue</h2>
            </div>

            <div className="flex items-center gap-2">
              {cameraStatus === 'active' && !verifying && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Kamera Aktif
                </span>
              )}
              {cameraStatus === 'starting' && (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-neutral-500">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Menyiapkan...
                </span>
              )}
              {cameraStatus === 'error' && (
                <button
                  type="button"
                  onClick={() => setRestartTick((n) => n + 1)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 px-2.5 py-1 text-xs font-medium text-neutral-700 transition hover:bg-neutral-50"
                >
                  <RefreshCw className="h-3 w-3" />
                  Muat Ulang Kamera
                </button>
              )}
            </div>
          </div>

          <div className="p-5">
            {/* Viewport */}
            <div className="relative mx-auto aspect-square w-full max-w-sm overflow-hidden rounded-xl border border-neutral-200 bg-[#0B1F33]">
              <div
                id={SCANNER_ELEMENT_ID}
                className="h-full w-full [&_video]:h-full [&_video]:w-full [&_video]:object-cover"
              />

              {cameraStatus === 'starting' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#0B1F33] text-slate-300">
                  <Loader2 className="h-7 w-7 animate-spin text-[#F39200]" />
                  <p className="text-xs font-medium">Mengaktifkan kamera perangkat...</p>
                </div>
              )}

              {cameraStatus === 'error' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-neutral-900/95 p-6 text-center text-white">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white/10">
                    <CameraOff className="h-6 w-6 text-amber-400" />
                  </div>
                  <p className="text-sm font-semibold">Kamera Tidak Dapat Diakses</p>
                  <p className="text-xs leading-relaxed text-slate-300">{cameraError}</p>
                  <button
                    type="button"
                    onClick={() => setRestartTick((n) => n + 1)}
                    className="mt-1 inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-semibold text-[#0B1F33] transition hover:bg-slate-100"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Coba Aktifkan Kamera Lagi
                  </button>
                </div>
              )}

              {verifying && (
                <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-[#0B1F33]/85 text-white backdrop-blur-[2px]">
                  <Loader2 className="h-8 w-8 animate-spin text-emerald-400" />
                  <p className="text-sm font-semibold">Memverifikasi Kehadiran...</p>
                  <p className="text-xs text-slate-300">Mohon tunggu sebentar</p>
                </div>
              )}
            </div>

            {cameraStatus === 'active' && (
              <p className="mt-3 text-center text-xs text-neutral-500">
                Arahkan kamera ke QR Code atau Barcode yang disediakan panitia di meja registrasi.
              </p>
            )}

            {scanError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-xs text-red-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <div className="space-y-0.5">
                  <p className="font-semibold">Verifikasi Gagal</p>
                  <p className="leading-relaxed">{scanError}</p>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Manual Code Fallback Card */}
        <section className="rounded-xl border border-neutral-200 bg-white p-5">
          <div className="flex items-start gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-neutral-100 text-[#0B1F33]">
              <KeyRound className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-neutral-900">
                Input Kode Manual (Cadangan)
              </h2>
              <p className="mt-0.5 text-xs text-neutral-500">
                Jika kamera perangkat bermasalah, mintalah kode token venue dari panitia meja registrasi
                lalu masukkan di bawah ini.
              </p>
            </div>
          </div>

          <form onSubmit={handleManualSubmit} className="mt-4 flex flex-col gap-2.5 sm:flex-row">
            <input
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value.toUpperCase())}
              disabled={verifying}
              placeholder="Masukkan kode token venue"
              aria-label="Kode verifikasi kehadiran manual"
              className="flex-1 rounded-lg border border-neutral-300 bg-white px-3.5 py-2.5 font-mono text-sm uppercase tracking-wider text-neutral-900 placeholder:font-sans placeholder:normal-case placeholder:tracking-normal placeholder:text-neutral-400 focus:border-[#0B1F33] focus:outline-none disabled:bg-neutral-50"
            />
            <button
              type="submit"
              disabled={verifying || !manualCode.trim()}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0B1F33] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#14304d] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {verifying ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ShieldCheck className="h-4 w-4" />
              )}
              <span>Verifikasi Kehadiran</span>
            </button>
          </form>
        </section>
      </main>
    </div>
  );
};
