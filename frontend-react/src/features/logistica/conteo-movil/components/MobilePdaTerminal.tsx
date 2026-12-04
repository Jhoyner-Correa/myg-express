import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Barcode,
  Camera,
  CheckCircle2,
  Download,
  Flashlight,
  Link2,
  ListChecks,
  Minus,
  Monitor,
  Plus,
  QrCode,
  Radio,
  RefreshCw,
  Search,
  Settings2,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { Button } from '../../../../components/ui/Button/Button';
import { playConteoTone } from '../audio';
import { classifyScanFormat, formatTimeShort, normalizeScannedPayload } from '../domain';
import type {
  ConteoRecord,
  ConteoSession,
  ConteoSummary,
  PendingOfflineScan,
  ScanMethod,
  ScannerOpticalMode,
} from '../types';
import styles from '../ConteoMovil.module.css';

interface CameraOption {
  id: string;
  label: string;
}

interface MobilePdaTerminalProps {
  session: ConteoSession;
  sessions: ConteoSession[];
  records: ConteoRecord[];
  summary: ConteoSummary;
  streamStatus: 'live' | 'reconnecting' | 'disconnected';
  canManage: boolean;
  loteInput: string;
  operadorInput: string;
  pendingOffline: PendingOfflineScan[];
  onLoteInputChange: (val: string) => void;
  onOperadorInputChange: (val: string) => void;
  onRetryOffline: () => void;
  onJoinRoomCode: (code: string) => Promise<void>;
  onSelectSession: (id: number) => void;
  onSwitchToPcView: () => void;
  onExportExcel: () => void;
  onChangeQty: (regId: number, delta: number) => void;
  onDeleteRecord: (regId: number) => void;
  onScanSubmit: (payload: {
    codigo: string;
    formato: string;
    metodo: ScanMethod;
    lote?: string;
    operador?: string;
  }) => Promise<{ duplicate: boolean; action: 'created' | 'incremented' | 'duplicate'; summary?: ConteoSummary }>;
}

type PdaTab = 'scanner' | 'list' | 'config';

export const MobilePdaTerminal: React.FC<MobilePdaTerminalProps> = ({
  session,
  sessions,
  records,
  summary,
  streamStatus,
  canManage,
  loteInput,
  operadorInput,
  pendingOffline,
  onLoteInputChange,
  onOperadorInputChange,
  onRetryOffline,
  onJoinRoomCode,
  onSelectSession,
  onSwitchToPcView,
  onExportExcel,
  onChangeQty,
  onDeleteRecord,
  onScanSubmit,
}) => {
  const readerId = useId().replace(/:/g, '_');
  const [activeTab, setActiveTab] = useState<PdaTab>('scanner');
  const [opticalMode, setOpticalMode] = useState<ScannerOpticalMode>('AUTO');
  const [isScanning, setIsScanning] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [showBlurHint, setShowBlurHint] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameras, setCameras] = useState<CameraOption[]>([]);
  const [activeCameraIdx, setActiveCameraIdx] = useState(0);
  const [zoomRange, setZoomRange] = useState<{ min: number; max: number; step: number; current: number } | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [roomDraft, setRoomDraft] = useState('');
  const [joiningRoom, setJoiningRoom] = useState(false);
  const [listSearch, setListSearch] = useState('');
  const [flashKind, setFlashKind] = useState<'none' | 'barras' | 'qr' | 'duplicate'>('none');
  const [hud, setHud] = useState<{
    tone: 'idle' | 'barras' | 'qr' | 'duplicate' | 'error';
    code: string;
    title: string;
    detail: string;
  }>({
    tone: 'idle',
    code: '',
    title: 'Terminal lista',
    detail: 'Pulsa Iniciar Escáner para leer Barras y QR en tiempo real.',
  });

  const scannerRef = useRef<{
    stop: () => Promise<void>;
    applyVideoConstraints: (c: MediaTrackConstraints) => Promise<void>;
    getRunningTrackCapabilities?: () => MediaTrackCapabilities & { zoom?: { min: number; max: number; step: number } };
  } | null>(null);
  const isScanningRef = useRef(false);
  const lastScanRef = useRef<{ code: string; ts: number }>({ code: '', ts: 0 });
  const blurTimerRef = useRef<number | null>(null);
  const flashTimerRef = useRef<number | null>(null);
  const latestSubmitRef = useRef(onScanSubmit);
  const latestLoteRef = useRef(loteInput);
  const latestOperadorRef = useRef(operadorInput);
  const latestSoundRef = useRef(soundEnabled);

  latestSubmitRef.current = onScanSubmit;
  latestLoteRef.current = loteInput;
  latestOperadorRef.current = operadorInput;
  latestSoundRef.current = soundEnabled;

  const isClosed = session.estado === 'cerrada';

  const clearBlurTimer = useCallback(() => {
    if (blurTimerRef.current !== null) {
      window.clearTimeout(blurTimerRef.current);
      blurTimerRef.current = null;
    }
    setShowBlurHint(false);
  }, []);

  const scheduleBlurHint = useCallback((mode: ScannerOpticalMode) => {
    clearBlurTimer();
    if (mode === 'AUTO' && isScanningRef.current) {
      blurTimerRef.current = window.setTimeout(() => setShowBlurHint(true), 4000);
    }
  }, [clearBlurTimer]);

  const triggerFlash = useCallback((kind: 'barras' | 'qr' | 'duplicate') => {
    setFlashKind(kind);
    if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => setFlashKind('none'), 260);
  }, []);

  const handleDecoded = useCallback(async (raw: string, fmt: string, explicitMethod?: ScanMethod) => {
    const code = normalizeScannedPayload(raw);
    if (!code) return;

    const now = Date.now();
    if (explicitMethod !== 'MANUAL' && lastScanRef.current.code === code && now - lastScanRef.current.ts < 1400) {
      return;
    }
    lastScanRef.current = { code, ts: now };

    if (isScanningRef.current) scheduleBlurHint(opticalMode);

    const { metodo, formato } = classifyScanFormat(fmt, explicitMethod);

    try {
      const res = await latestSubmitRef.current({
        codigo: code,
        formato,
        metodo,
        lote: latestLoteRef.current.trim() || undefined,
        operador: latestOperadorRef.current.trim() || undefined,
      });

      if (res.duplicate) {
        playConteoTone('duplicate', latestSoundRef.current);
        triggerFlash('duplicate');
        setHud({
          tone: 'duplicate',
          code,
          title: 'Ya registrado (Modo único)',
          detail: `${formato} · sin duplicar cantidad`,
        });
      } else {
        const toneKind = metodo === 'QR_RESPALDO' ? 'qr' : 'barras';
        playConteoTone(toneKind, latestSoundRef.current);
        triggerFlash(toneKind);
        setHud({
          tone: toneKind,
          code,
          title: res.action === 'incremented' ? 'Conteo +1 actualizado' : 'Registrado y enviado a PC',
          detail: `${metodo === 'QR_RESPALDO' ? 'QR Respaldo' : metodo === 'MANUAL' ? 'Manual' : 'Barras'} · ${formato}`,
        });
      }
    } catch (err: unknown) {
      playConteoTone('error', latestSoundRef.current);
      setHud({
        tone: 'error',
        code,
        title: 'Pendiente / Error de red',
        detail: err instanceof Error ? err.message : 'No se pudo enviar lectura',
      });
    }
  }, [opticalMode, scheduleBlurHint, triggerFlash]);

  const stopCamera = useCallback(async () => {
    clearBlurTimer();
    const instance = scannerRef.current;
    if (instance && isScanningRef.current) {
      try {
        await instance.stop();
      } catch {
        // Ignore already stopped
      }
      isScanningRef.current = false;
      setIsScanning(false);
      setTorchOn(false);
      setZoomRange(null);
    }
  }, [clearBlurTimer]);

  const startCamera = useCallback(async (mode: ScannerOpticalMode, overrideCamIdx?: number) => {
    if (!canManage || isClosed) return;
    setCameraError(null);
    setOpticalMode(mode);

    if (isScanningRef.current) {
      await stopCamera();
    }

    try {
      const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import('html5-qrcode');

      if (!scannerRef.current) {
        scannerRef.current = new Html5Qrcode(`pda_reader_${readerId}`, false) as unknown as typeof scannerRef.current;
      }

      const formats = mode === 'QR_ONLY'
        ? [Html5QrcodeSupportedFormats.QR_CODE, Html5QrcodeSupportedFormats.DATA_MATRIX]
        : [
            Html5QrcodeSupportedFormats.QR_CODE,
            Html5QrcodeSupportedFormats.CODE_128,
            Html5QrcodeSupportedFormats.EAN_13,
            Html5QrcodeSupportedFormats.EAN_8,
            Html5QrcodeSupportedFormats.CODE_39,
            Html5QrcodeSupportedFormats.UPC_A,
            Html5QrcodeSupportedFormats.UPC_E,
            Html5QrcodeSupportedFormats.ITF,
            Html5QrcodeSupportedFormats.DATA_MATRIX,
          ];

      const instance = scannerRef.current as unknown as {
        start: (
          cam: string | { facingMode: string },
          config: {
            fps: number;
            qrbox: (vw: number, vh: number) => { width: number; height: number };
            formatsToSupport: number[];
          },
          onSuccess: (text: string, decoded: { result?: { format?: { formatName?: string } } }) => void,
          onFailure: () => void,
        ) => Promise<void>;
      };

      const scanConfig = {
        fps: 15,
        qrbox: (vw: number, vh: number) => ({
          width: Math.max(160, Math.floor(vw * 0.78)),
          height: Math.max(120, Math.floor(Math.min(vh * 0.62, 200))),
        }),
        formatsToSupport: formats,
      };

      const onSuccess = (decodedText: string, decodedResult: { result?: { format?: { formatName?: string } } }) => {
        const detectedFmt =
          decodedResult?.result?.format?.formatName ||
          (mode === 'QR_ONLY' ? 'QR_CODE' : 'BARCODE');
        void handleDecoded(decodedText, detectedFmt);
      };

      if (overrideCamIdx !== undefined && cameras[overrideCamIdx]?.id) {
        await instance.start(cameras[overrideCamIdx]!.id, scanConfig, onSuccess, () => {});
      } else {
        try {
          await instance.start({ facingMode: 'environment' }, scanConfig, onSuccess, () => {});
        } catch (envErr) {
          // Respaldo automático si el dispositivo no tiene cámara trasera (ej. webcam frontal o PC)
          if (typeof Html5Qrcode.getCameras === 'function') {
            const detected = await Html5Qrcode.getCameras();
            if (Array.isArray(detected) && detected.length > 0) {
              const mapped = detected.map(c => ({ id: c.id, label: c.label || 'Cámara' }));
              setCameras(mapped);
              await instance.start(mapped[0]!.id, scanConfig, onSuccess, () => {});
            } else {
              throw envErr;
            }
          } else {
            throw envErr;
          }
        }
      }

      isScanningRef.current = true;
      setIsScanning(true);
      scheduleBlurHint(mode);

      // Cargar lista de lentes disponibles tras conceder permiso de cámara
      if (cameras.length === 0 && typeof Html5Qrcode.getCameras === 'function') {
        Html5Qrcode.getCameras()
          .then((detected) => {
            if (!Array.isArray(detected) || detected.length === 0) return;
            const sorted = [...detected]
              .sort((a, b) => {
                const aBack = /back|rear|traser|environment/i.test(a.label) ? 0 : 1;
                const bBack = /back|rear|traser|environment/i.test(b.label) ? 0 : 1;
                return aBack - bBack;
              })
              .map(c => ({ id: c.id, label: c.label || 'Cámara' }));
            setCameras(sorted);
          })
          .catch(() => {});
      }

      // Detectar zoom óptico disponible
      try {
        const caps = scannerRef.current?.getRunningTrackCapabilities?.();
        if (caps?.zoom && caps.zoom.max > caps.zoom.min) {
          setZoomRange({
            min: caps.zoom.min,
            max: Math.min(caps.zoom.max, 5),
            step: caps.zoom.step || 0.2,
            current: caps.zoom.min,
          });
        }
      } catch {
        // Sin soporte zoom
      }
    } catch (err: unknown) {
      console.warn('Error al iniciar cámara:', err);
      isScanningRef.current = false;
      setIsScanning(false);
      const rawMsg = typeof err === 'string' ? err : err instanceof Error ? err.message : '';
      const lower = rawMsg.toLowerCase();
      if (lower.includes('permission') || lower.includes('notallowed') || lower.includes('denied')) {
        setCameraError('Permiso de cámara bloqueado. Recarga la página y acepta el acceso a la cámara.');
      } else if (lower.includes('notreadable') || lower.includes('in use') || lower.includes('trackstart')) {
        setCameraError('La cámara está siendo usada por otra aplicación. Ciérrala e intenta de nuevo.');
      } else if (lower.includes('notfound') || lower.includes('no camera')) {
        setCameraError('No se detectó ninguna cámara disponible en este dispositivo.');
      } else {
        setCameraError('No se pudo iniciar la cámara. Prueba recargar o usar el ingreso manual.');
      }
    }
  }, [cameras, canManage, handleDecoded, isClosed, readerId, scheduleBlurHint, stopCamera]);

  const handleCycleCamera = async () => {
    if (cameras.length <= 1) return;
    const nextIdx = (activeCameraIdx + 1) % cameras.length;
    setActiveCameraIdx(nextIdx);
    if (isScanningRef.current) {
      await startCamera(opticalMode, nextIdx);
    }
  };

  const handleToggleTorch = async () => {
    if (!scannerRef.current || !isScanningRef.current) return;
    try {
      const next = !torchOn;
      await scannerRef.current.applyVideoConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchOn(false);
      setCameraError('Este teléfono no permite controlar el flash desde el navegador.');
    }
  };

  const handleZoomChange = async (val: number) => {
    if (!scannerRef.current || !isScanningRef.current || !zoomRange) return;
    setZoomRange(prev => (prev ? { ...prev, current: val } : prev));
    try {
      await scannerRef.current.applyVideoConstraints({
        advanced: [{ zoom: val } as unknown as MediaTrackConstraintSet],
      });
    } catch {
      // Ignore unsupported zoom constraint
    }
  };

  // Detener cámara si cambia de pestaña o sale de la página
  useEffect(() => {
    if (activeTab !== 'scanner' && isScanningRef.current) {
      void stopCamera();
    }
  }, [activeTab, stopCamera]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && isScanningRef.current) {
        void stopCamera();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      clearBlurTimer();
      if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
      if (scannerRef.current && isScanningRef.current) {
        scannerRef.current.stop().catch(() => {});
        isScanningRef.current = false;
      }
    };
  }, [clearBlurTimer, stopCamera]);

  const filteredMobileRecords = useMemo(() => {
    const q = listSearch.trim().toLowerCase();
    if (!q) return records;
    return records.filter(
      r =>
        r.codigo.toLowerCase().includes(q) ||
        r.lote.toLowerCase().includes(q) ||
        r.formato.toLowerCase().includes(q),
    );
  }, [records, listSearch]);

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim() || !canManage || isClosed) return;
    const val = manualCode;
    setManualCode('');
    await handleDecoded(val, 'MANUAL', 'MANUAL');
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomDraft.trim()) return;
    try {
      setJoiningRoom(true);
      await onJoinRoomCode(roomDraft.trim());
      setRoomDraft('');
      setActiveTab('scanner');
    } finally {
      setJoiningRoom(false);
    }
  };

  return (
    <div className={styles.pdaShell}>
      {/* Cabecera compacta estilo Terminal PDA */}
      <div className={styles.pdaTopStrip}>
        <div className={styles.pdaTopIdentity}>
          <span className={styles.pdaRoomPill}>
            <Radio size={12} className={streamStatus === 'live' ? styles.pulseLive : ''} />
            <strong>{session.codigo_sala}</strong>
          </span>
          <div className={styles.pdaSessionCopy}>
            <strong>{session.nombre}</strong>
            <span>{session.modo_conteo === 'unico' ? 'Guía única' : 'Acumular (+1)'} · {isClosed ? 'Cerrada' : 'En vivo'}</span>
          </div>
        </div>

        <div className={styles.pdaTopCounters}>
          <div className={styles.pdaTotalPill}>
            <strong>{summary.total_unidades}</strong>
            <span>pzs</span>
          </div>
          <button
            type="button"
            className={styles.pdaSwitchPcBtn}
            onClick={() => {
              void stopCamera();
              onSwitchToPcView();
            }}
            title="Cambiar a vista Estación PC"
          >
            <Monitor size={14} />
            <span>PC</span>
          </button>
        </div>
      </div>

      {/* Cola offline si hubo corte de señal */}
      {pendingOffline.length > 0 && (
        <div className={styles.offlineQueueBanner}>
          <span>{pendingOffline.length} escaneo(s) sin sincronizar</span>
          <Button variant="secondary" size="sm" onClick={onRetryOffline}>
            Sincronizar ahora
          </Button>
        </div>
      )}

      {/* TAB 1: ESCÁNER ÓPTICO FULL-WIDTH */}
      {activeTab === 'scanner' && (
        <div className={styles.pdaScannerBody}>
          <div className={styles.pdaViewfinder}>
            <div id={`pda_reader_${readerId}`} className={styles.pdaReaderHost} />

            {/* Miras de esquina tipo PDA industrial */}
            <div className={styles.reticleFrame} aria-hidden="true">
              <span className={styles.cornerTL} />
              <span className={styles.cornerTR} />
              <span className={styles.cornerBL} />
              <span className={styles.cornerBR} />
              {isScanning && <div className={styles.laserSweep} />}
            </div>

            {/* Overlay superior flotante */}
            <div className={styles.pdaOverlayBar}>
              <div className={styles.pdaModeChipGroup}>
                <button
                  type="button"
                  className={`${styles.pdaOverlayPill} ${opticalMode === 'AUTO' ? styles.pdaOverlayPillActive : ''}`}
                  onClick={() => (isScanning ? void startCamera('AUTO') : setOpticalMode('AUTO'))}
                  disabled={isClosed}
                >
                  <Barcode size={12} />
                  <span>Auto</span>
                </button>
                <button
                  type="button"
                  className={`${styles.pdaOverlayPill} ${opticalMode === 'QR_ONLY' ? styles.pdaOverlayPillQr : ''}`}
                  onClick={() => (isScanning ? void startCamera('QR_ONLY') : setOpticalMode('QR_ONLY'))}
                  disabled={isClosed}
                >
                  <QrCode size={12} />
                  <span>Solo QR</span>
                </button>
              </div>

              <div className={styles.pdaOverlayTools}>
                {cameras.length > 1 && (
                  <button
                    type="button"
                    className={styles.pdaIconOverlayBtn}
                    onClick={() => void handleCycleCamera()}
                    title="Cambiar lente de cámara"
                    aria-label="Cambiar cámara"
                  >
                    <RefreshCw size={14} />
                  </button>
                )}
                <button
                  type="button"
                  className={`${styles.pdaIconOverlayBtn} ${torchOn ? styles.pdaOverlayPillQr : ''}`}
                  onClick={handleToggleTorch}
                  disabled={!isScanning}
                  aria-label="Linterna"
                >
                  <Flashlight size={14} />
                </button>
                <button
                  type="button"
                  className={styles.pdaIconOverlayBtn}
                  onClick={() => setSoundEnabled(v => !v)}
                  aria-label="Sonido"
                >
                  {soundEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
                </button>
              </div>
            </div>

            {!isScanning && (
              <div className={styles.pdaCameraIdleCover}>
                <div className={styles.pdaIdleIcon}>
                  <Camera size={28} />
                </div>
                <strong>{isClosed ? 'Sesión cerrada' : 'Cámara en espera'}</strong>
                <span>
                  {isClosed
                    ? 'Reabre la sesión desde PC para continuar escaneando.'
                    : 'Auto-detección activa para Códigos de Barras y QR de respaldo.'}
                </span>
              </div>
            )}

            <div
              className={`${styles.scanFlashOverlay} ${
                flashKind === 'barras'
                  ? styles.flashBarras
                  : flashKind === 'qr'
                    ? styles.flashQr
                    : flashKind === 'duplicate'
                      ? styles.flashDuplicate
                      : ''
              }`}
            />
          </div>

          {/* Slider Zoom óptico si el celular lo soporta */}
          {isScanning && zoomRange && (
            <div className={styles.pdaZoomRow}>
              <span>Zoom {zoomRange.current.toFixed(1)}x</span>
              <input
                type="range"
                min={zoomRange.min}
                max={zoomRange.max}
                step={zoomRange.step}
                value={zoomRange.current}
                onChange={e => void handleZoomChange(Number(e.target.value))}
              />
            </div>
          )}

          {/* Alerta automática para etiquetas de barras borrosas */}
          {showBlurHint && isScanning && opticalMode === 'AUTO' && (
            <div className={styles.blurHintBar}>
              <div>
                <AlertTriangle size={15} />
                <span>¿Barras borroso? Enfoca directo al QR.</span>
              </div>
              <Button variant="secondary" size="sm" icon={<Zap size={13} />} onClick={() => void startCamera('QR_ONLY')}>
                Solo QR
              </Button>
            </div>
          )}

          {cameraError && (
            <div className={styles.errorBanner}>
              <AlertTriangle size={15} />
              <span>{cameraError}</span>
            </div>
          )}

          {/* Gatillo principal táctil */}
          <div className={styles.pdaTriggerRow}>
            {!isScanning ? (
              <Button
                variant="primary"
                size="md"
                icon={<Camera size={17} />}
                onClick={() => void startCamera(opticalMode)}
                disabled={!canManage || isClosed}
                className={styles.pdaTriggerMainBtn}
              >
                Iniciar Escáner ({opticalMode === 'QR_ONLY' ? 'Solo QR' : 'Auto Barras + QR'})
              </Button>
            ) : (
              <Button
                variant="secondary"
                size="md"
                icon={<Square size={16} />}
                onClick={() => void stopCamera()}
                className={styles.pdaTriggerMainBtn}
              >
                Detener Cámara
              </Button>
            )}
          </div>

          {/* HUD de última lectura */}
          <div
            className={`${styles.feedbackHud} ${
              hud.tone === 'barras'
                ? styles.hudBarras
                : hud.tone === 'qr'
                  ? styles.hudQr
                  : hud.tone === 'duplicate'
                    ? styles.hudDuplicate
                    : hud.tone === 'error'
                      ? styles.hudError
                      : ''
            }`}
          >
            <CheckCircle2 size={18} />
            <div className={styles.hudCopy}>
              <strong>{hud.code ? `${hud.code} · ${hud.title}` : hud.title}</strong>
              <span>{hud.detail}</span>
            </div>
          </div>

          {/* Mini ticker de las últimas 3 lecturas */}
          {records.length > 0 && (
            <div className={styles.pdaMiniFeed}>
              <div className={styles.pdaMiniFeedHead}>
                <span>Últimas lecturas</span>
                <button type="button" onClick={() => setActiveTab('list')}>
                  Ver todas ({records.length})
                </button>
              </div>
              {records.slice(0, 3).map(r => (
                <div key={r.id} className={styles.pdaMiniFeedRow}>
                  <strong>{r.codigo}</strong>
                  <span>
                    {r.metodo === 'QR_RESPALDO' ? 'QR' : r.metodo === 'BARRAS' ? 'BAR' : 'MAN'} · x{r.cantidad}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: LISTA TÁCTIL DE CONTEO EN MÓVIL */}
      {activeTab === 'list' && (
        <div className={styles.pdaListBody}>
          <div className={styles.pdaListToolbar}>
            <div className={styles.searchBox}>
              <Search size={15} />
              <input
                type="text"
                placeholder="Buscar guía o lote..."
                value={listSearch}
                onChange={e => setListSearch(e.target.value)}
              />
            </div>
            <Button
              variant="primary"
              size="sm"
              icon={<Download size={14} />}
              onClick={onExportExcel}
              disabled={records.length === 0}
            >
              Excel
            </Button>
          </div>

          <div className={styles.pdaCardsList}>
            {filteredMobileRecords.length === 0 ? (
              <div className={styles.pdaEmptyCards}>
                No hay paquetes contabilizados en esta sesión.
              </div>
            ) : (
              filteredMobileRecords.map(rec => (
                <article key={rec.id} className={styles.pdaRecordCard}>
                  <div className={styles.pdaCardTop}>
                    <strong>{rec.codigo}</strong>
                    <span
                      className={`${styles.methodBadge} ${
                        rec.metodo === 'QR_RESPALDO'
                          ? styles.badgeQr
                          : rec.metodo === 'BARRAS'
                            ? styles.badgeBar
                            : styles.badgeManual
                      }`}
                    >
                      {rec.metodo === 'QR_RESPALDO' ? 'QR' : rec.metodo === 'BARRAS' ? 'BARRAS' : 'MANUAL'}
                    </span>
                  </div>
                  <div className={styles.pdaCardMeta}>
                    <span>{rec.lote} · {rec.formato} · {formatTimeShort(rec.escaneado_at)}</span>
                  </div>
                  {canManage && !isClosed && (
                    <div className={styles.pdaCardActions}>
                      <div className={styles.pdaQtyStepper}>
                        <button
                          type="button"
                          onClick={() => onChangeQty(rec.id, -1)}
                          aria-label={`Restar 1 a ${rec.codigo}`}
                        >
                          <Minus size={15} />
                        </button>
                        <strong>{rec.cantidad}</strong>
                        <button
                          type="button"
                          onClick={() => onChangeQty(rec.id, 1)}
                          aria-label={`Sumar 1 a ${rec.codigo}`}
                        >
                          <Plus size={15} />
                        </button>
                      </div>
                      <button
                        type="button"
                        className={styles.pdaDeleteCardBtn}
                        onClick={() => onDeleteRecord(rec.id)}
                        aria-label={`Eliminar ${rec.codigo}`}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  )}
                </article>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 3: MANUAL, LOTE Y CAMBIO DE SALA */}
      {activeTab === 'config' && (
        <div className={styles.pdaConfigBody}>
          <form className={styles.pdaConfigCard} onSubmit={handleManualSubmit}>
            <strong>Ingreso manual rápido</strong>
            <div className={styles.inlineActionForm}>
              <input
                type="text"
                placeholder="Digita código o guía..."
                value={manualCode}
                onChange={e => setManualCode(e.target.value)}
                disabled={!canManage || isClosed}
              />
              <Button type="submit" variant="primary" size="sm" icon={<Plus size={14} />} disabled={!canManage || isClosed || !manualCode.trim()}>
                Agregar
              </Button>
            </div>
          </form>

          <div className={styles.pdaConfigCard}>
            <strong>Datos de lote y operador</strong>
            <div className={styles.metaInputsRow}>
              <label className={styles.compactInputGroup}>
                <span>Lote / Guía ref.</span>
                <input
                  type="text"
                  value={loteInput}
                  onChange={e => onLoteInputChange(e.target.value)}
                  placeholder={session.lote_referencia || 'GENERAL'}
                />
              </label>
              <label className={styles.compactInputGroup}>
                <span>Operador</span>
                <input
                  type="text"
                  value={operadorInput}
                  onChange={e => onOperadorInputChange(e.target.value)}
                  placeholder="Operador"
                />
              </label>
            </div>
          </div>

          <form className={styles.pdaConfigCard} onSubmit={handleJoinSubmit}>
            <strong>Vincular a otra sala PC</strong>
            <div className={styles.inlineActionForm}>
              <input
                type="text"
                placeholder="Código de sala (ej. CNT-7K2P)"
                value={roomDraft}
                onChange={e => setRoomDraft(e.target.value.toUpperCase())}
                maxLength={16}
              />
              <Button type="submit" variant="secondary" size="sm" icon={<Link2 size={14} />} loading={joiningRoom} disabled={!roomDraft.trim()}>
                Vincular
              </Button>
            </div>

            {sessions.length > 1 && (
              <select
                className={styles.sessionSelect}
                value={session.id}
                onChange={e => onSelectSession(Number(e.target.value))}
                aria-label="Cambiar de sesión"
              >
                {sessions.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.codigo_sala} · {s.nombre}
                  </option>
                ))}
              </select>
            )}
          </form>
        </div>
      )}

      {/* Barra inferior táctil de navegación PDA */}
      <nav className={styles.pdaBottomNav} aria-label="Navegación de terminal móvil">
        <button
          type="button"
          className={`${styles.pdaNavBtn} ${activeTab === 'scanner' ? styles.pdaNavBtnActive : ''}`}
          onClick={() => setActiveTab('scanner')}
        >
          <Camera size={17} />
          <span>Escáner</span>
        </button>
        <button
          type="button"
          className={`${styles.pdaNavBtn} ${activeTab === 'list' ? styles.pdaNavBtnActive : ''}`}
          onClick={() => setActiveTab('list')}
        >
          <ListChecks size={17} />
          <span>Conteo ({records.length})</span>
        </button>
        <button
          type="button"
          className={`${styles.pdaNavBtn} ${activeTab === 'config' ? styles.pdaNavBtnActive : ''}`}
          onClick={() => setActiveTab('config')}
        >
          <Settings2 size={17} />
          <span>Manual / Sala</span>
        </button>
      </nav>
    </div>
  );
};
