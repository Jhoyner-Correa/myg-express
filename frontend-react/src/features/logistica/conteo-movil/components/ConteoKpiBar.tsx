import React from 'react';
import { Barcode, Boxes, Layers, QrCode, Smartphone } from 'lucide-react';
import type { StreamPresencePayload } from '../conteo.service';
import type { ConteoSummary } from '../types';
import styles from '../ConteoMovil.module.css';

interface ConteoKpiBarProps {
  summary: ConteoSummary;
  presence: StreamPresencePayload;
}

export const ConteoKpiBar: React.FC<ConteoKpiBarProps> = ({ summary, presence }) => {
  const total = Math.max(summary.total_unidades, 1);
  const barPct = summary.total_unidades > 0 ? Math.round((summary.total_barras / total) * 100) : 0;
  const qrPct = summary.total_unidades > 0 ? Math.round((summary.total_qr / total) * 100) : 0;
  const manPct = summary.total_unidades > 0 ? Math.max(0, 100 - barPct - qrPct) : 0;

  return (
    <section className={styles.telemetryCard} aria-label="Telemetría del conteo en vivo">
      <div className={styles.telemetryStrip}>
        <div className={styles.telemetryMetric}>
          <span className={styles.telemetryLabel}>
            <Boxes size={13} className={styles.teleIconGreen} />
            Total Piezas
          </span>
          <strong className={styles.telemetryValue}>{summary.total_unidades}</strong>
        </div>

        <div className={styles.telemetryDivider} />

        <div className={styles.telemetryMetric}>
          <span className={styles.telemetryLabel}>
            <Layers size={13} className={styles.teleIconSlate} />
            Guías Únicas
          </span>
          <strong className={styles.telemetryValue}>{summary.codigos_unicos}</strong>
        </div>

        <div className={styles.telemetryDivider} />

        <div className={styles.telemetryMetric}>
          <span className={styles.telemetryLabel}>
            <Barcode size={13} className={styles.teleIconBlue} />
            Barras
          </span>
          <strong className={styles.telemetryValue}>{summary.total_barras}</strong>
        </div>

        <div className={styles.telemetryDivider} />

        <div className={styles.telemetryMetric}>
          <span className={styles.telemetryLabel}>
            <QrCode size={13} className={styles.teleIconAmber} />
            Respaldo QR
          </span>
          <div className={styles.telemetryInline}>
            <strong className={styles.telemetryValue}>{summary.total_qr}</strong>
            <span className={styles.telemetryPct}>{summary.porcentaje_qr}%</span>
          </div>
        </div>

        <div className={styles.telemetryDivider} />

        <div className={styles.telemetryMetric}>
          <span className={styles.telemetryLabel}>
            <Smartphone size={13} className={styles.teleIconGreen} />
            Terminales
          </span>
          <strong className={styles.telemetryValue}>
            {presence.mobile} <small>móvil</small> · {presence.pc} <small>PC</small>
          </strong>
        </div>
      </div>

      {/* Barra proporcional de captura */}
      <div className={styles.compositionTrack} title={`Barras ${barPct}% · QR ${qrPct}% · Manual ${manPct}%`}>
        {summary.total_unidades > 0 ? (
          <>
            <div className={styles.compBar} style={{ width: `${barPct}%` }} />
            <div className={styles.compQr} style={{ width: `${qrPct}%` }} />
            <div className={styles.compManual} style={{ width: `${manPct}%` }} />
          </>
        ) : (
          <div className={styles.compEmpty} />
        )}
      </div>
    </section>
  );
};
