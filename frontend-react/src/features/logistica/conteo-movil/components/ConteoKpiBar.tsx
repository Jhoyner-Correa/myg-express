import React from 'react';
import { Barcode, Boxes, Layers, QrCode } from 'lucide-react';
import type { ConteoSummary } from '../types';
import styles from '../ConteoMovil.module.css';

interface ConteoKpiBarProps {
  summary: ConteoSummary;
}

export const ConteoKpiBar: React.FC<ConteoKpiBarProps> = ({ summary }) => {
  return (
    <section className={styles.kpiGrid} aria-label="Indicadores del conteo en tiempo real">
      <article className={styles.kpiCard}>
        <div className={styles.kpiHead}>
          <span>Total Unidades</span>
          <span className={`${styles.kpiIcon} ${styles.kpiIconGreen}`}>
            <Boxes size={15} />
          </span>
        </div>
        <strong className={styles.kpiValue}>{summary.total_unidades}</strong>
        <span className={styles.kpiHint}>Piezas contabilizadas</span>
      </article>

      <article className={styles.kpiCard}>
        <div className={styles.kpiHead}>
          <span>Códigos Únicos</span>
          <span className={`${styles.kpiIcon} ${styles.kpiIconSlate}`}>
            <Layers size={15} />
          </span>
        </div>
        <strong className={styles.kpiValue}>{summary.codigos_unicos}</strong>
        <span className={styles.kpiHint}>Guías / etiquetas distintas</span>
      </article>

      <article className={styles.kpiCard}>
        <div className={styles.kpiHead}>
          <span>Código de Barras</span>
          <span className={`${styles.kpiIcon} ${styles.kpiIconBlue}`}>
            <Barcode size={15} />
          </span>
        </div>
        <strong className={styles.kpiValue}>{summary.total_barras}</strong>
        <span className={styles.kpiHint}>Lectura lineal óptica o USB</span>
      </article>

      <article className={styles.kpiCard}>
        <div className={styles.kpiHead}>
          <span>Respaldo QR</span>
          <span className={`${styles.kpiIcon} ${styles.kpiIconAmber}`}>
            <QrCode size={15} />
          </span>
        </div>
        <div className={styles.kpiRowInline}>
          <strong className={styles.kpiValue}>{summary.total_qr}</strong>
          <span className={styles.kpiShareBadge}>{summary.porcentaje_qr}%</span>
        </div>
        <span className={styles.kpiHint}>Alternativa en etiquetas borrosas</span>
      </article>
    </section>
  );
};
