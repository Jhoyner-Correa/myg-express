import React, { useMemo, useRef, useState } from 'react';
import {
  Barcode,
  Check,
  Copy,
  Minus,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { Button } from '../../../../components/ui/Button/Button';
import { formatTimeShort } from '../domain';
import type { ConteoRecord, ConteoSession, ScanMethod } from '../types';
import styles from '../ConteoMovil.module.css';

interface ConteoRecordsTableProps {
  session: ConteoSession;
  records: ConteoRecord[];
  highlightedRecordId: number | null;
  canManage: boolean;
  loteInput: string;
  operadorInput: string;
  onLoteInputChange: (value: string) => void;
  onOperadorInputChange: (value: string) => void;
  onQuickScan: (payload: {
    codigo: string;
    formato: string;
    metodo: ScanMethod;
    lote?: string;
    operador?: string;
  }) => Promise<void>;
  onChangeQty: (regId: number, delta: number) => void;
  onSetQty: (regId: number, qty: number) => void;
  onDeleteRecord: (regId: number) => void;
  onClearAll: () => void;
}

export const ConteoRecordsTable: React.FC<ConteoRecordsTableProps> = ({
  session,
  records,
  highlightedRecordId,
  canManage,
  loteInput,
  operadorInput,
  onLoteInputChange,
  onOperadorInputChange,
  onQuickScan,
  onChangeQty,
  onSetQty,
  onDeleteRecord,
  onClearAll,
}) => {
  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState<'ALL' | ScanMethod>('ALL');
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [quickCode, setQuickCode] = useState('');
  const [editingQtyId, setEditingQtyId] = useState<number | null>(null);
  const [editingQtyDraft, setEditingQtyDraft] = useState('');
  const quickInputRef = useRef<HTMLInputElement>(null);

  const isClosed = session.estado === 'cerrada';

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter(r => {
      if (methodFilter !== 'ALL' && r.metodo !== methodFilter) return false;
      if (!q) return true;
      return (
        r.codigo.toLowerCase().includes(q) ||
        r.lote.toLowerCase().includes(q) ||
        r.operador.toLowerCase().includes(q) ||
        r.formato.toLowerCase().includes(q)
      );
    });
  }, [records, search, methodFilter]);

  const handleCopy = (id: number, codigo: string) => {
    navigator.clipboard?.writeText(codigo);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1400);
  };

  const handleQuickSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = quickCode.trim();
    if (!val || isClosed || !canManage) return;
    setQuickCode('');
    await onQuickScan({
      codigo: val,
      formato: 'USB_BARCODE',
      metodo: 'BARRAS',
      lote: loteInput.trim() || undefined,
      operador: operadorInput.trim() || undefined,
    });
    quickInputRef.current?.focus();
  };

  const commitInlineQty = (regId: number) => {
    const parsed = Number(editingQtyDraft);
    setEditingQtyId(null);
    if (Number.isFinite(parsed) && parsed >= 0) {
      onSetQty(regId, Math.round(parsed));
    }
  };

  return (
    <section className={styles.workbenchCard} aria-label="Consola de captura y registros contabilizados">
      {/* Dock de captura rápida USB / Manual a todo lo ancho */}
      {canManage && !isClosed && (
        <form className={styles.captureDock} onSubmit={handleQuickSubmit}>
          <div className={styles.captureDockFieldSmall}>
            <label htmlFor="pc-dock-lote">Lote / Ref.</label>
            <input
              id="pc-dock-lote"
              type="text"
              value={loteInput}
              onChange={e => onLoteInputChange(e.target.value)}
              placeholder={session.lote_referencia || 'GENERAL'}
              maxLength={100}
            />
          </div>

          <div className={styles.captureDockFieldSmall}>
            <label htmlFor="pc-dock-operador">Operador</label>
            <input
              id="pc-dock-operador"
              type="text"
              value={operadorInput}
              onChange={e => onOperadorInputChange(e.target.value)}
              placeholder="Operador PC"
              maxLength={120}
            />
          </div>

          <div className={styles.captureDockFieldMain}>
            <label htmlFor="pc-dock-code">Lectura directa con pistola USB o ingreso manual</label>
            <div className={styles.captureDockInputRow}>
              <Barcode size={16} />
              <input
                ref={quickInputRef}
                id="pc-dock-code"
                type="text"
                value={quickCode}
                onChange={e => setQuickCode(e.target.value)}
                placeholder="Escanea con lector USB o escribe el código + Enter..."
              />
            </div>
          </div>

          <Button type="submit" variant="primary" size="md" icon={<Plus size={15} />} disabled={!quickCode.trim()}>
            Contar
          </Button>
        </form>
      )}

      {/* Barra de búsqueda y filtros */}
      <div className={styles.recordsToolbar}>
        <div className={styles.searchBox}>
          <Search size={15} />
          <input
            type="text"
            placeholder="Filtrar por código, lote, operador o formato..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            aria-label="Buscar registros de conteo"
          />
          {search && (
            <button
              type="button"
              className={styles.iconClearBtn}
              onClick={() => setSearch('')}
              aria-label="Limpiar búsqueda"
            >
              <X size={14} />
            </button>
          )}
        </div>

        <div className={styles.methodPills} role="group" aria-label="Filtrar por método">
          {([
            ['ALL', 'Todos'],
            ['BARRAS', 'Barras'],
            ['QR_RESPALDO', 'QR Respaldo'],
            ['MANUAL', 'Manual'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`${styles.methodPill} ${methodFilter === key ? styles.methodPillActive : ''}`}
              onClick={() => setMethodFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>

        {canManage && !isClosed && records.length > 0 && (
          <Button variant="secondary" size="sm" icon={<Trash2 size={14} />} onClick={onClearAll}>
            Limpiar lista
          </Button>
        )}
      </div>

      {/* Tabla principal de alta densidad */}
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>#</th>
              <th>Código / Guía</th>
              <th>Método</th>
              <th>Formato</th>
              <th>Cantidad</th>
              <th>Lote / Ref.</th>
              <th>Operador</th>
              <th>Última lectura</th>
              {canManage && !isClosed && <th className={styles.alignRight}>Acción</th>}
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={canManage && !isClosed ? 9 : 8} className={styles.emptyCell}>
                  {records.length === 0
                    ? 'Esperando lecturas... Vincula un celular desde "Vincular Celular" o dispara una guía arriba con pistola USB.'
                    : 'No se encontraron registros con los filtros actuales.'}
                </td>
              </tr>
            ) : (
              filtered.map((rec, index) => {
                const badgeClass =
                  rec.metodo === 'QR_RESPALDO'
                    ? styles.badgeQr
                    : rec.metodo === 'BARRAS'
                      ? styles.badgeBar
                      : styles.badgeManual;
                const metodoLabel =
                  rec.metodo === 'QR_RESPALDO' ? 'QR RESPALDO' : rec.metodo === 'BARRAS' ? 'BARRAS' : 'MANUAL';
                const isHighlighted = highlightedRecordId === rec.id;

                return (
                  <tr key={rec.id} className={isHighlighted ? styles.rowPulseHighlight : ''}>
                    <td className={styles.colIndex}>{index + 1}</td>
                    <td>
                      <button
                        type="button"
                        className={styles.codeCopyBtn}
                        onClick={() => handleCopy(rec.id, rec.codigo)}
                        title="Copiar código"
                      >
                        <strong>{rec.codigo}</strong>
                        {copiedId === rec.id ? <Check size={12} className={styles.copiedIcon} /> : <Copy size={12} />}
                      </button>
                    </td>
                    <td>
                      <span className={`${styles.methodBadge} ${badgeClass}`}>{metodoLabel}</span>
                    </td>
                    <td className={styles.colFormat}>{rec.formato}</td>
                    <td>
                      {canManage && !isClosed ? (
                        <div className={styles.qtyControl}>
                          <button
                            type="button"
                            className={styles.qtyBtn}
                            onClick={() => onChangeQty(rec.id, -1)}
                            aria-label={`Restar 1 a ${rec.codigo}`}
                          >
                            <Minus size={12} />
                          </button>

                          {editingQtyId === rec.id ? (
                            <input
                              type="number"
                              min={0}
                              max={999999}
                              className={styles.qtyDirectInput}
                              value={editingQtyDraft}
                              onChange={e => setEditingQtyDraft(e.target.value)}
                              onBlur={() => commitInlineQty(rec.id)}
                              onKeyDown={e => {
                                if (e.key === 'Enter') commitInlineQty(rec.id);
                                if (e.key === 'Escape') setEditingQtyId(null);
                              }}
                              autoFocus
                            />
                          ) : (
                            <button
                              type="button"
                              className={styles.qtyNumBtn}
                              onClick={() => {
                                setEditingQtyId(rec.id);
                                setEditingQtyDraft(String(rec.cantidad));
                              }}
                              title="Clic para editar cantidad exacta"
                            >
                              {rec.cantidad}
                            </button>
                          )}

                          <button
                            type="button"
                            className={styles.qtyBtn}
                            onClick={() => onChangeQty(rec.id, 1)}
                            aria-label={`Sumar 1 a ${rec.codigo}`}
                          >
                            <Plus size={12} />
                          </button>
                        </div>
                      ) : (
                        <strong className={styles.qtyNum}>{rec.cantidad}</strong>
                      )}
                    </td>
                    <td>{rec.lote}</td>
                    <td className={styles.colOperator}>{rec.operador}</td>
                    <td className={styles.colTime}>{formatTimeShort(rec.escaneado_at)}</td>
                    {canManage && !isClosed && (
                      <td className={styles.alignRight}>
                        <button
                          type="button"
                          className={styles.deleteRowBtn}
                          onClick={() => onDeleteRecord(rec.id)}
                          aria-label={`Eliminar ${rec.codigo}`}
                          title="Eliminar registro"
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};
