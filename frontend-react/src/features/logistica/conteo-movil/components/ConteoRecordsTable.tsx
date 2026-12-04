import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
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
  canManage: boolean;
  onChangeQty: (regId: number, delta: number) => void;
  onDeleteRecord: (regId: number) => void;
  onClearAll: () => void;
  onExportExcel: () => void;
}

export const ConteoRecordsTable: React.FC<ConteoRecordsTableProps> = ({
  session,
  records,
  canManage,
  onChangeQty,
  onDeleteRecord,
  onClearAll,
  onExportExcel,
}) => {
  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState<'ALL' | ScanMethod>('ALL');
  const [copiedId, setCopiedId] = useState<number | null>(null);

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

  return (
    <section className={styles.recordsCard} aria-label="Registros contabilizados">
      <div className={styles.recordsToolbar}>
        <div className={styles.searchBox}>
          <Search size={15} />
          <input
            type="text"
            placeholder="Buscar código, lote, operador o formato..."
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
            ['QR_RESPALDO', 'QR'],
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

        <div className={styles.recordsActions}>
          <Button
            variant="primary"
            size="sm"
            icon={<Download size={14} />}
            onClick={onExportExcel}
            disabled={records.length === 0}
          >
            Exportar Excel
          </Button>
          {canManage && !isClosed && records.length > 0 && (
            <Button
              variant="secondary"
              size="sm"
              icon={<Trash2 size={14} />}
              onClick={onClearAll}
            >
              Limpiar
            </Button>
          )}
        </div>
      </div>

      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>#</th>
              <th>Código / Guía</th>
              <th>Método</th>
              <th>Formato</th>
              <th>Cant.</th>
              <th>Lote / Ref.</th>
              <th>Operador</th>
              <th>Hora</th>
              {canManage && !isClosed && <th className={styles.alignRight}>Acción</th>}
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={canManage && !isClosed ? 9 : 8} className={styles.emptyCell}>
                  {records.length === 0
                    ? 'Aún no hay paquetes escaneados en esta sesión. Inicia la cámara en el celular o digita un código para comenzar.'
                    : 'No hay registros que coincidan con el filtro aplicado.'}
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
                  rec.metodo === 'QR_RESPALDO' ? 'QR' : rec.metodo === 'BARRAS' ? 'BARRAS' : 'MANUAL';

                return (
                  <tr key={rec.id}>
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
                          <strong className={styles.qtyNum}>{rec.cantidad}</strong>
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
