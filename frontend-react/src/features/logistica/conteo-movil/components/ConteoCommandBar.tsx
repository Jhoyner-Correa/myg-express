import React from 'react';
import {
  Download,
  Lock,
  LockOpen,
  Plus,
  QrCode,
  Radio,
  Smartphone,
  Trash2,
} from 'lucide-react';
import type { StreamPresencePayload } from '../conteo.service';
import type { ConteoSession } from '../types';
import styles from '../ConteoMovil.module.css';

interface ConteoCommandBarProps {
  sessions: ConteoSession[];
  activeSession: ConteoSession;
  presence: StreamPresencePayload;
  streamStatus: 'live' | 'reconnecting' | 'disconnected';
  canManage: boolean;
  hasRecords: boolean;
  onSelectSession: (id: number) => void;
  onOpenNewSession: () => void;
  onOpenPairing: () => void;
  onToggleStatus: () => void;
  onDeleteSession: () => void;
  onExportExcel: () => void;
}

export const ConteoCommandBar: React.FC<ConteoCommandBarProps> = ({
  sessions,
  activeSession,
  presence,
  streamStatus,
  canManage,
  hasRecords,
  onSelectSession,
  onOpenNewSession,
  onOpenPairing,
  onToggleStatus,
  onDeleteSession,
  onExportExcel,
}) => {
  const isClosed = activeSession.estado === 'cerrada';

  return (
    <section className={styles.commandRibbon} aria-label="Barra operativa de sesión">
      <div className={styles.commandLeft}>
        <div className={styles.roomBadgeChip} title="Código de sala">
          <Radio size={13} className={streamStatus === 'live' ? styles.pulseLive : ''} />
          <strong>{activeSession.codigo_sala}</strong>
        </div>

        <select
          className={styles.commandSessionSelect}
          value={activeSession.id}
          onChange={e => onSelectSession(Number(e.target.value))}
          aria-label="Cambiar sesión de conteo"
        >
          {sessions.map(s => (
            <option key={s.id} value={s.id}>
              {s.nombre} ({s.codigo_sala})
            </option>
          ))}
        </select>

        <span className={`${styles.stateBadge} ${isClosed ? styles.stateClosed : styles.stateOpen}`}>
          {isClosed ? 'CERRADA' : 'RECIBIENDO'}
        </span>

        <span className={styles.modeTag}>
          {activeSession.modo_conteo === 'unico' ? 'Guía Única' : 'Acumulativo (+1)'}
        </span>
      </div>

      <div className={styles.commandActions}>
        <button
          type="button"
          className={`${styles.cmdBtn} ${presence.mobile > 0 ? styles.cmdBtnPaired : styles.cmdBtnGhost}`}
          onClick={onOpenPairing}
        >
          {presence.mobile > 0 ? <Smartphone size={14} /> : <QrCode size={14} />}
          <span>
            {presence.mobile > 0
              ? `${presence.mobile} móvil conectado`
              : 'Vincular Celular'}
          </span>
        </button>

        {canManage && (
          <button type="button" className={`${styles.cmdBtn} ${styles.cmdBtnGhost}`} onClick={onOpenNewSession}>
            <Plus size={14} />
            <span>Nueva Sesión</span>
          </button>
        )}

        {canManage && (
          <button
            type="button"
            className={`${styles.cmdBtn} ${styles.cmdBtnGhost}`}
            onClick={onToggleStatus}
            title={isClosed ? 'Reabrir sesión para escaneo' : 'Cerrar sesión para auditoría'}
          >
            {isClosed ? <LockOpen size={14} /> : <Lock size={14} />}
            <span>{isClosed ? 'Reabrir' : 'Cerrar'}</span>
          </button>
        )}

        {canManage && (
          <button
            type="button"
            className={`${styles.cmdBtn} ${styles.cmdBtnDanger}`}
            onClick={onDeleteSession}
            title="Eliminar sesión"
            aria-label="Eliminar sesión"
          >
            <Trash2 size={14} />
          </button>
        )}

        <button
          type="button"
          className={`${styles.cmdBtn} ${styles.cmdBtnPrimary}`}
          onClick={onExportExcel}
          disabled={!hasRecords}
        >
          <Download size={14} />
          <span>Exportar Excel</span>
        </button>
      </div>
    </section>
  );
};
