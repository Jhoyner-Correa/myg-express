import React, { useState } from 'react';
import { Layers, Plus } from 'lucide-react';
import { Modal } from '../../../../components/ui/Modal/Modal';
import { Button } from '../../../../components/ui/Button/Button';
import type { ConteoMode } from '../types';
import styles from '../ConteoMovil.module.css';

interface ConteoSessionModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (payload: { nombre: string; lote_referencia?: string; modo_conteo: ConteoMode }) => Promise<void>;
}

export const ConteoSessionModal: React.FC<ConteoSessionModalProps> = ({
  open,
  onClose,
  onCreate,
}) => {
  const [nombre, setNombre] = useState('');
  const [loteRef, setLoteRef] = useState('');
  const [modo, setModo] = useState<ConteoMode>('acumular');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nombre.trim()) return;
    try {
      setSubmitting(true);
      await onCreate({
        nombre: nombre.trim(),
        lote_referencia: loteRef.trim() || undefined,
        modo_conteo: modo,
      });
      setNombre('');
      setLoteRef('');
      setModo('acumular');
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={submitting ? () => {} : onClose}
      title="Nueva Sesión de Conteo"
      description="Configura una mesa de recepción o auditoría para vincular escáneres."
      icon={<Layers />}
      maxWidth={480}
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose} disabled={submitting}>
            Cancelar
          </Button>
          <Button
            type="submit"
            form="conteo-new-session-form"
            variant="primary"
            size="sm"
            icon={<Plus size={14} />}
            loading={submitting}
            disabled={!nombre.trim()}
          >
            Crear sesión y código QR
          </Button>
        </>
      }
    >
      <form id="conteo-new-session-form" className={styles.sessionModalForm} onSubmit={handleSubmit}>
        <label className={styles.modalField}>
          <span>Nombre de la sesión</span>
          <input
            type="text"
            placeholder="Ej. Descarga Turno Mañana · La Merced"
            value={nombre}
            onChange={e => setNombre(e.target.value)}
            maxLength={160}
            required
            autoFocus
          />
        </label>

        <label className={styles.modalField}>
          <span>Lote / Manifiesto de referencia (opcional)</span>
          <input
            type="text"
            placeholder="Ej. JNT-2026-12-04"
            value={loteRef}
            onChange={e => setLoteRef(e.target.value)}
            maxLength={100}
          />
        </label>

        <div className={styles.modalField}>
          <span>Regla de conteo al leer el mismo código</span>
          <div className={styles.modeCardsGrid}>
            <button
              type="button"
              className={`${styles.modeChoiceCard} ${modo === 'acumular' ? styles.modeChoiceActive : ''}`}
              onClick={() => setModo('acumular')}
            >
              <strong>Acumular (+1 unidad)</strong>
              <span>Cada lectura suma al total del mismo código o lote.</span>
            </button>
            <button
              type="button"
              className={`${styles.modeChoiceCard} ${modo === 'unico' ? styles.modeChoiceActive : ''}`}
              onClick={() => setModo('unico')}
            >
              <strong>Guía única (anti-repetido)</strong>
              <span>Mantiene cantidad en 1 y alerta si la guía ya pasó.</span>
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
};
