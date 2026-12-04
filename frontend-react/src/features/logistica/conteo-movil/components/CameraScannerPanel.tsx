import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  AlertTriangle,
  Barcode,
  Camera,
  CheckCircle2,
  Flashlight,
  Link2,
  Plus,
  QrCode,
  Square,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { Button } from '../../../../components/ui/Button/Button';
import { playConteoTone } from '../audio';
import { classifyScanFormat, normalizeScannedPayload } from '../domain';
import type {
  ConteoSession,
  ConteoSummary,
  PendingOfflineScan,
  ScanMethod,
  ScannerOpticalMode,
} from '../types';
import styles from '../ConteoMovil.module.css';

export interface ScanFeedbackState {
  tone: 'idle' | 'barras' | 'qr' | 'duplicate' | 'error';
  code: string;
  label: string;
  sublabel: string;
}

interface CameraScannerPanelProps {
  session: ConteoSession;
  canManage: boolean;
  loteInput: string;
  operadorInput: string;
  onLoteInputChange: (value: string) => void;
  onOperadorInputChange: (value: string) => void;
  pendingOffline: PendingOfflineScan[];
  onRetryOffline: () => void;
  onJoinRoomCode: (code: string) => Promise<void>;
  onScanSubmit: (payload: {
    codigo: string;
    formato: string;
    metodo: ScanMethod;
    lote?: string;
    operador?: string;
  }) => Promise<{ duplicate: boolean; action: 'created' | 'incremented' | 'duplicate'; summary?: ConteoSummary }>;
}

export const CameraScannerPanel: React.FC<CameraScannerPanelProps> = ({
  session,
  canManage,
  loteInput,
  operadorInput,
  onLoteInputChange,
  onOperadorInputChange,
  pendingOffline,
  onRetryOffline,
  onJoinRoomCode,
  onScanSubmit,
}) => {
  const readerId = useId().replace(/:/g, '_');
  const [opticalMode, setOpticalMode] = useState<ScannerOpticalMode>('AUTO');
  const [isScanning, setIsScanning] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [showBlurHint, setShowBlurHint] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [roomCodeDraft, setRoomCodeDraft] = useState('');
  const [joiningRoom, setJoiningRoom] = useState(false);
  const [flashKind, setFlashKind] = useState<'none' | 'barras' | 'qr' | 'duplicate'>('none');
  const [feedback, setFeedback] = useState<ScanFeedbackState>({
    tone: 'idle',
    code: '',
    label: 'Listo para escanear',
    sublabel: 'Activa la cámara en Auto (Barras + QR) o usa el ingreso rápido.',
  });

  const scannerInstanceRef = useRef<{
    stop: () => Promise<void>;
    applyVideoConstraints: (constraints: MediaTrackConstraints) => Promise<void>;
    clear?: () => void;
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
      blurTimerRef.current = window.setTimeout(() => {
        setShowBlurHint(true);
      }, 4000);
    }
  }, [clearBlurTimer]);

  const triggerVisualFlash = useCallback((kind: 'barras' | 'qr' | 'duplicate') => {
    setFlashKind(kind);
    if (flashTimerRef.current !== null) {
      window.clearTimeout(flashTimerRef.current);
    }
    flashTimerRef.current = window.setTimeout(() => setFlashKind('none'), 280);
  }, []);

  const processDecodedValue = useCallback(async (
    rawValue: string,
    formatName: string,
    explicitMethod?: ScanMethod,
  ) => {
    const code = normalizeScannedPayload(rawValue);
    if (!code) return;

    const now = Date.now();
    if (explicitMethod !== 'MANUAL' && lastScanRef.current.code === code && now - lastScanRef.current.ts < 1400) {
      return;
    }
    lastScanRef.current = { code, ts: now };

    if (isScanningRef.current) {
      scheduleBlurHint(opticalMode);
    }

    const { metodo, formato } = classifyScanFormat(formatName, explicitMethod);

    try {
      const result = await latestSubmitRef.current({
        codigo: code,
        formato,
        metodo,
        lote: latestLoteRef.current.trim() || undefined,
        operador: latestOperadorRef.current.trim() || undefined,
      });

      if (result.duplicate) {
        playConteoTone('duplicate', latestSoundRef.current);
        triggerVisualFlash('duplicate');
        setFeedback({
          tone: 'duplicate',
          code,
          label: 'Código ya registrado (modo único)',
          sublabel: `${formato} · sin incrementar cantidad`,
        });
      } else {
        const toneKind = metodo === 'QR_RESPALDO' ? 'qr' : 'barras';
        playConteoTone(toneKind, latestSoundRef.current);
        triggerVisualFlash(toneKind);
        setFeedback({
          tone: toneKind,
          code,
          label: result.action === 'incremented' ? 'Cantidad incrementada (+1)' : 'Código registrado',
          sublabel: `${metodo === 'QR_RESPALDO' ? 'QR Respaldo' : metodo === 'MANUAL' ? 'Manual' : 'Barras'} · ${formato}`,
        });
      }
    } catch (err: unknown) {
      playConteoTone('error', latestSoundRef.current);
      const msg = err instanceof Error ? err.message : 'No se pudo registrar';
      setFeedback({
        tone: 'error',
        code,
        label: 'Error al registrar lectura',
        sublabel: msg,
      });
    }
  }, [opticalMode, scheduleBlurHint, triggerVisualFlash]);

  const stopCamera = useCallback(async () => {
    clearBlurTimer();
    const instance = scannerInstanceRef.current;
    if (instance && isScanningRef.current) {
      try {
        await instance.stop();
      } catch {
        // Ignorar si ya estaba detenido
      }
      isScanningRef.current = false;
      setIsScanning(false);
      setTorchOn(false);
    }
  }, [clearBlurTimer]);

  const startCamera = useCallback(async (mode: ScannerOpticalMode) => {
    if (!canManage || isClosed) return;
    setCameraError(null);
    setOpticalMode(mode);

    if (isScanningRef.current) {
      await stopCamera();
    }

    try {
      const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import('html5-qrcode');
      if (!scannerInstanceRef.current) {
        scannerInstanceRef.current = new Html5Qrcode(`conteo_reader_${readerId}`, false) as unknown as typeof scannerInstanceRef.current;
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

      const instance = scannerInstanceRef.current as unknown as {
        start: (
          cameraConfig: { facingMode: string },
          config: { fps: number; qrbox: { width: number; height: number }; formatsToSupport: number[] },
          onSuccess: (text: string, decoded: { result?: { format?: { formatName?: string } } }) => void,
          onFailure: () => void,
        ) => Promise<void>;
      };

      await instance.start(
        { facingMode: 'environment' },
        {
          fps: 15,
          qrbox: { width: 250, height: 185 },
          formatsToSupport: formats,
        },
        (decodedText, decodedResult) => {
          const detectedFmt =
            decodedResult?.result?.format?.formatName ||
            (mode === 'QR_ONLY' ? 'QR_CODE' : 'BARCODE');
          void processDecodedValue(decodedText, detectedFmt);
        },
        () => {},
      );

      isScanningRef.current = true;
      setIsScanning(true);
      scheduleBlurHint(mode);
    } catch (err: unknown) {
      isScanningRef.current = false;
      setIsScanning(false);
      const message = err instanceof Error ? err.message : '';
      setCameraError(
        message.toLowerCase().includes('permission') || message.toLowerCase().includes('notallowed')
          ? 'Permiso de cámara denegado. Habilita la cámara en el navegador para escanear.'
          : 'No se pudo iniciar la cámara en este dispositivo. Puedes usar el ingreso manual o lector USB.',
      );
    }
  }, [canManage, isClosed, processDecodedValue, readerId, scheduleBlurHint, stopCamera]);

  const toggleTorch = async () => {
    const instance = scannerInstanceRef.current;
    if (!instance || !isScanningRef.current) return;
    try {
      const next = !torchOn;
      await instance.applyVideoConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchOn(false);
      setCameraError('Este dispositivo o navegador no soporta control de linterna web.');
    }
  };

  useEffect(() => {
    return () => {
      clearBlurTimer();
      if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
      if (scannerInstanceRef.current && isScanningRef.current) {
        scannerInstanceRef.current.stop().catch(() => {});
        isScanningRef.current = false;
      }
    };
  }, [clearBlurTimer]);

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim() || !canManage || isClosed) return;
    const raw = manualCode;
    setManualCode('');
    await processDecodedValue(raw, 'MANUAL', 'MANUAL');
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomCodeDraft.trim()) return;
    try {
      setJoiningRoom(true);
      await onJoinRoomCode(roomCodeDraft.trim());
      setRoomCodeDraft('');
    } finally {
      setJoiningRoom(false);
    }
  };

  return (
    <div className={styles.scannerPanelStack}>
      {/* Metadata rapida de conteo */}
      <div className={styles.metaInputsRow}>
        <label className={styles.compactInputGroup}>
          <span>Lote / Guía ref.</span>
          <input
            type="text"
            value={loteInput}
            onChange={e => onLoteInputChange(e.target.value)}
            placeholder={session.lote_referencia || 'GENERAL'}
            maxLength={100}
            disabled={isClosed}
          />
        </label>
        <label className={styles.compactInputGroup}>
          <span>Operador</span>
          <input
            type="text"
            value={operadorInput}
            onChange={e => onOperadorInputChange(e.target.value)}
            placeholder="Operador actual"
            maxLength={120}
            disabled={isClosed}
          />
        </label>
      </div>

      {/* Visor de camara optica */}
      <div className={styles.cameraStage}>
        <div id={`conteo_reader_${readerId}`} className={styles.cameraViewport} />
        {!isScanning && (
          <div className={styles.cameraPlaceholder}>
            <Camera size={28} />
            <strong>Escáner óptico en espera</strong>
            <span>Pulsa Iniciar Auto para leer códigos de barras y QR automáticamente.</span>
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

      {/* Barra de estado optico */}
      <div className={styles.opticalStatusRow}>
        <span className={styles.opticalModeTag}>
          {opticalMode === 'QR_ONLY' ? <QrCode size={13} /> : <Barcode size={13} />}
          <span>Detección: <strong>{opticalMode === 'QR_ONLY' ? 'SOLO QR' : 'AUTO (Barras + QR)'}</strong></span>
        </span>
        <button
          type="button"
          className={styles.soundToggleBtn}
          onClick={() => setSoundEnabled(v => !v)}
          title={soundEnabled ? 'Silenciar alertas sonoras' : 'Activar alertas sonoras'}
        >
          {soundEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
          <span>{soundEnabled ? 'Sonido ON' : 'Sonido OFF'}</span>
        </button>
      </div>

      {/* Alerta inteligente si codigo de barras no enfoca */}
      {showBlurHint && isScanning && opticalMode === 'AUTO' && (
        <div className={styles.blurHintBar}>
          <div>
            <AlertTriangle size={15} />
            <span>¿Código de barras borroso? Cambia a enfoque rápido QR.</span>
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

      {/* Botonera tactil de control */}
      <div className={styles.cameraControlsGrid}>
        <Button
          variant="primary"
          size="md"
          icon={<Camera size={15} />}
          onClick={() => void startCamera('AUTO')}
          disabled={!canManage || isClosed}
        >
          {isScanning && opticalMode === 'AUTO' ? 'Reiniciar Auto' : 'Iniciar Auto (Barras/QR)'}
        </Button>
        <Button
          variant="secondary"
          size="md"
          icon={<QrCode size={15} />}
          onClick={() => void startCamera('QR_ONLY')}
          disabled={!canManage || isClosed}
        >
          Enfocar Solo QR
        </Button>
        <Button
          variant="secondary"
          size="sm"
          icon={<Flashlight size={14} />}
          onClick={toggleTorch}
          disabled={!isScanning}
        >
          {torchOn ? 'Linterna ON' : 'Linterna OFF'}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          icon={<Square size={14} />}
          onClick={() => void stopCamera()}
          disabled={!isScanning}
        >
          Detener cámara
        </Button>
      </div>

      {/* HUD de ultima lectura */}
      <div
        className={`${styles.feedbackHud} ${
          feedback.tone === 'barras'
            ? styles.hudBarras
            : feedback.tone === 'qr'
              ? styles.hudQr
              : feedback.tone === 'duplicate'
                ? styles.hudDuplicate
                : feedback.tone === 'error'
                  ? styles.hudError
                  : ''
        }`}
      >
        <CheckCircle2 size={16} />
        <div className={styles.hudCopy}>
          <strong>{feedback.code ? `${feedback.code} — ${feedback.label}` : feedback.label}</strong>
          <span>{feedback.sublabel}</span>
        </div>
      </div>

      {/* Cola offline si fallo red temporalmente */}
      {pendingOffline.length > 0 && (
        <div className={styles.offlineQueueBanner}>
          <span>{pendingOffline.length} lecturas pendientes de sincronizar</span>
          <Button variant="secondary" size="sm" onClick={onRetryOffline}>
            Reintentar ahora
          </Button>
        </div>
      )}

      {/* Ingreso manual o lector USB/Bluetooth */}
      <form className={styles.inlineActionForm} onSubmit={handleManualSubmit}>
        <input
          type="text"
          value={manualCode}
          onChange={e => setManualCode(e.target.value)}
          placeholder="Código manual o lectura con pistola USB..."
          disabled={!canManage || isClosed}
        />
        <Button type="submit" variant="secondary" size="sm" icon={<Plus size={14} />} disabled={!canManage || isClosed || !manualCode.trim()}>
          Agregar
        </Button>
      </form>

      {/* Cambiar a otra sala PC */}
      <form className={styles.inlineActionForm} onSubmit={handleJoinSubmit}>
        <input
          type="text"
          value={roomCodeDraft}
          onChange={e => setRoomCodeDraft(e.target.value.toUpperCase())}
          placeholder={`Sala actual: ${session.codigo_sala} · Vincular otra (ej. CNT-4821)`}
          maxLength={16}
        />
        <Button type="submit" variant="secondary" size="sm" icon={<Link2 size={14} />} loading={joiningRoom} disabled={!roomCodeDraft.trim()}>
          Vincular
        </Button>
      </form>
    </div>
  );
};
