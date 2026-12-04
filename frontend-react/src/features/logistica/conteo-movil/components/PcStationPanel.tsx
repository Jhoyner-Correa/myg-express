import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Barcode,
  Check,
  Copy,
  Lock,
  LockOpen,
  Plus,
  QrCode,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { Button } from '../../../../components/ui/Button/Button';
import { buildConteoPairingUrl } from '../domain';
import type { ConteoMode, ConteoSession, ScanMethod } from '../types';
import styles from '../ConteoMovil.module.css';

interface PcStationPanelProps {
  sessions: ConteoSession[];
  activeSession: ConteoSession;
  connectedBreakdown: { total: number; mobile: number; pc: number };
  canManage: boolean;
  loteInput: string;
  operadorInput: string;
  onLoteInputChange: (value: string) => void;
  onOperadorInputChange: (value: string) => void;
  onSelectSession: (id: number) => void;
  onCreateSession: (payload: { nombre: string; lote_referencia?: string; modo_conteo: ConteoMode }) => Promise<void>;
  onToggleSessionStatus: () => Promise<void>;
  onDeleteSession: () => Promise<void>;
  onQuickScan: (payload: {
    codigo: string;
    formato: string;
    metodo: ScanMethod;
    lote?: string;
    operador?: string;
  }) => Promise<void>;
}

export const PcStationPanel: React.FC<PcStationPanelProps> = ({
  sessions,
  activeSession,
  connectedBreakdown,
  canManage,
  loteInput,
  operadorInput,
  onLoteInputChange,
  onOperadorInputChange,
  onSelectSession,
  onCreateSession,
  onToggleSessionStatus,
  onDeleteSession,
  onQuickScan,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedKey, setCopiedKey] = useState<'code' | 'link' | null>(null);
  const [showNewForm, setShowNewForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newLoteRef, setNewLoteRef] = useState('');
  const [newMode, setNewMode] = useState<ConteoMode>('acumular');
  const [creating, setCreating] = useState(false);
  const [quickCode, setQuickCode] = useState('');

  const pairingUrl = typeof window !== 'undefined'
    ? buildConteoPairingUrl(window.location.origin, activeSession.codigo_sala)
    : '';

  useEffect(() => {
    let active = true;
    if (!pairingUrl) return;
    QRCode.toDataURL(pairingUrl, {
      width: 176,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url: string) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => { active = false; };
  }, [pairingUrl]);

  const copyValue = (text: string, key: 'code' | 'link') => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    try {
      setCreating(true);
      await onCreateSession({
        nombre: newName.trim(),
        lote_referencia: newLoteRef.trim() || undefined,
        modo_conteo: newMode,
      });
      setNewName('');
      setNewLoteRef('');
      setShowNewForm(false);
    } finally {
      setCreating(false);
    }
  };

  const handleQuickSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickCode.trim();
    if (!trimmed || activeSession.estado === 'cerrada') return;
    setQuickCode('');
    await onQuickScan({
      codigo: trimmed,
      formato: 'USB_BARCODE',
      metodo: 'BARRAS',
      lote: loteInput.trim() || undefined,
      operador: operadorInput.trim() || undefined,
    });
  };

  const isClosed = activeSession.estado === 'cerrada';

  return (
    <div className={styles.pcPanelStack}>
      {/* Selector de sesion de conteo */}
      <div className={styles.pcBlock}>
        <div className={styles.pcBlockHead}>
          <span className={styles.pcBlockTitle}>Sesión de conteo</span>
          {canManage && (
            <button
              type="button"
              className={styles.textLinkBtn}
              onClick={() => setShowNewForm(v => !v)}
            >
              <Plus size={13} />
              <span>{showNewForm ? 'Cancelar' : 'Nueva sesión'}</span>
            </button>
          )}
        </div>

        {showNewForm ? (
          <form className={styles.newSessionForm} onSubmit={handleCreateSubmit}>
            <input
              type="text"
              placeholder="Ej. Recepción J&T Turno Mañana"
              value={newName}
              onChange={e => setNewName(e.target.value)}
              maxLength={160}
              required
              autoFocus
            />
            <input
              type="text"
              placeholder="Lote / Guía referencia (opcional)"
              value={newLoteRef}
              onChange={e => setNewLoteRef(e.target.value)}
              maxLength={100}
            />
            <select
              value={newMode}
              onChange={e => setNewMode(e.target.value as ConteoMode)}
              aria-label="Modo de conteo"
            >
              <option value="acumular">Acumular (+1 por lectura repetida)</option>
              <option value="unico">Guía única (alertar si ya fue leída)</option>
            </select>
            <Button type="submit" variant="primary" size="sm" loading={creating}>
              Crear sesión y generar QR
            </Button>
          </form>
        ) : (
          <div className={styles.sessionSelectGroup}>
            <select
              className={styles.sessionSelect}
              value={activeSession.id}
              onChange={e => onSelectSession(Number(e.target.value))}
              aria-label="Seleccionar sesión de conteo"
            >
              {sessions.map(s => (
                <option key={s.id} value={s.id}>
                  {s.codigo_sala} · {s.nombre} ({s.estado === 'cerrada' ? 'Cerrada' : 'Abierta'})
                </option>
              ))}
            </select>

            <div className={styles.sessionMetaChips}>
              <span className={isClosed ? styles.chipClosed : styles.chipOpen}>
                {isClosed ? 'Sesión cerrada' : 'Sesión abierta'}
              </span>
              <span className={styles.chipNeutral}>
                {activeSession.modo_conteo === 'unico' ? 'Modo: Guía única' : 'Modo: Acumular (+1)'}
              </span>
            </div>

            {canManage && (
              <div className={styles.sessionActionRow}>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={isClosed ? <LockOpen size={13} /> : <Lock size={13} />}
                  onClick={onToggleSessionStatus}
                >
                  {isClosed ? 'Reabrir' : 'Cerrar conteo'}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<Trash2 size={13} />}
                  onClick={onDeleteSession}
                >
                  Eliminar
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Vinculacion QR con celular */}
      <div className={styles.pairingCard}>
        <div className={styles.pairingHead}>
          <div className={styles.pairingTitleRow}>
            <QrCode size={16} />
            <strong>Vincular Celular en Vivo</strong>
          </div>
          <span className={`${styles.presenceBadge} ${connectedBreakdown.mobile > 0 ? styles.presenceOnline : ''}`}>
            <Smartphone size={12} />
            <span>
              {connectedBreakdown.mobile > 0
                ? `${connectedBreakdown.mobile} celular${connectedBreakdown.mobile > 1 ? 'es' : ''} conectado${connectedBreakdown.mobile > 1 ? 's' : ''}`
                : 'Esperando celular'}
            </span>
          </span>
        </div>

        <p className={styles.pairingHint}>
          Escanea este QR con la cámara del celular o ingresa el código de sala en el modo móvil. Todo escaneo aparecerá al instante aquí.
        </p>

        <div className={styles.qrPreviewFrame}>
          {qrDataUrl ? (
            <img src={qrDataUrl} alt={`QR para vincular sala ${activeSession.codigo_sala}`} className={styles.qrImage} />
          ) : (
            <div className={styles.qrFallbackBox}>Generando QR...</div>
          )}
        </div>

        <div className={styles.roomCodeBox}>
          <span>Código de sala</span>
          <strong>{activeSession.codigo_sala}</strong>
        </div>

        <div className={styles.pairingActions}>
          <Button
            variant="secondary"
            size="sm"
            icon={copiedKey === 'code' ? <Check size={13} /> : <Copy size={13} />}
            onClick={() => copyValue(activeSession.codigo_sala, 'code')}
          >
            {copiedKey === 'code' ? 'Código copiado' : 'Copiar código'}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon={copiedKey === 'link' ? <Check size={13} /> : <Copy size={13} />}
            onClick={() => copyValue(pairingUrl, 'link')}
          >
            {copiedKey === 'link' ? 'Enlace copiado' : 'Copiar enlace'}
          </Button>
        </div>
      </div>

      {/* Captura directa en PC (pistola USB / ingreso rapido) */}
      {canManage && !isClosed && (
        <div className={styles.pcBlock}>
          <div className={styles.pcBlockHead}>
            <span className={styles.pcBlockTitle}>Lectura desde PC (Pistola USB / Manual)</span>
          </div>
          <div className={styles.metaInputsRow}>
            <label className={styles.compactInputGroup}>
              <span>Lote / Guía ref.</span>
              <input
                type="text"
                value={loteInput}
                onChange={e => onLoteInputChange(e.target.value)}
                placeholder={activeSession.lote_referencia || 'GENERAL'}
                maxLength={100}
              />
            </label>
            <label className={styles.compactInputGroup}>
              <span>Operador</span>
              <input
                type="text"
                value={operadorInput}
                onChange={e => onOperadorInputChange(e.target.value)}
                placeholder="Operador PC"
                maxLength={120}
              />
            </label>
          </div>
          <form className={styles.inlineActionForm} onSubmit={handleQuickSubmit}>
            <input
              type="text"
              value={quickCode}
              onChange={e => setQuickCode(e.target.value)}
              placeholder="Dispara la pistola USB o escribe el código + Enter"
            />
            <Button type="submit" variant="primary" size="sm" icon={<Barcode size={14} />} disabled={!quickCode.trim()}>
              Contar
            </Button>
          </form>
        </div>
      )}
    </div>
  );
};
