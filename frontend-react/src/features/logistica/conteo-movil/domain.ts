import type { ConteoRecord, ConteoSummary, ScanMethod } from './types';

export function normalizeScannedPayload(raw: string): string {
  const cleaned = String(raw || '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .trim();
  if (!cleaned) return '';

  if (cleaned.startsWith('{')) {
    try {
      const parsed = JSON.parse(cleaned) as Record<string, unknown>;
      const candidate = parsed.codigo ?? parsed.code ?? parsed.id ?? parsed.guia ?? parsed.tracking;
      if (candidate !== undefined && candidate !== null && String(candidate).trim()) {
        return String(candidate).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 160);
      }
    } catch {
      // keep raw
    }
  }

  if (/^https?:\/\//i.test(cleaned)) {
    try {
      const parsedUrl = new URL(cleaned);
      const param =
        parsedUrl.searchParams.get('code') ||
        parsedUrl.searchParams.get('id') ||
        parsedUrl.searchParams.get('guia') ||
        parsedUrl.searchParams.get('tracking');
      if (param && param.trim()) {
        return param.trim().slice(0, 160);
      }
      const segments = parsedUrl.pathname.split('/').filter(Boolean);
      const lastSeg = segments[segments.length - 1];
      if (lastSeg && lastSeg.trim()) {
        return lastSeg.trim().slice(0, 160);
      }
    } catch {
      // keep raw
    }
  }

  return cleaned.slice(0, 160);
}

export function classifyScanFormat(formatName?: string, explicitMethod?: ScanMethod): {
  metodo: ScanMethod;
  formato: string;
} {
  const rawFormat = String(formatName || '').trim().toUpperCase();
  if (explicitMethod === 'MANUAL' || rawFormat === 'MANUAL') {
    return { metodo: 'MANUAL', formato: 'MANUAL' };
  }

  const isQr =
    explicitMethod === 'QR_RESPALDO' ||
    rawFormat.includes('QR') ||
    rawFormat === 'DATA_MATRIX' ||
    rawFormat === 'AZTEC';

  if (isQr) {
    return { metodo: 'QR_RESPALDO', formato: (rawFormat || 'QR_CODE').slice(0, 40) };
  }

  return { metodo: 'BARRAS', formato: (rawFormat || 'BARCODE').slice(0, 40) };
}

export function computeSummaryFromRecords(records: readonly ConteoRecord[]): ConteoSummary {
  let totalUnidades = 0;
  let totalBarras = 0;
  let totalQr = 0;
  let totalManual = 0;

  for (const r of records) {
    const qty = Math.max(0, Number(r.cantidad) || 0);
    totalUnidades += qty;
    if (r.metodo === 'QR_RESPALDO') totalQr += qty;
    else if (r.metodo === 'MANUAL') totalManual += qty;
    else totalBarras += qty;
  }

  return {
    total_unidades: totalUnidades,
    codigos_unicos: records.length,
    total_barras: totalBarras,
    total_qr: totalQr,
    total_manual: totalManual,
    porcentaje_qr: totalUnidades > 0 ? Math.round((totalQr / totalUnidades) * 1000) / 10 : 0,
  };
}

export function buildConteoPairingUrl(origin: string, codigoSala: string): string {
  const base = origin.replace(/\/+$/, '');
  return `${base}/logistica/conteo?room=${encodeURIComponent(codigoSala.trim().toUpperCase())}&mode=mobile`;
}

export function formatTimeShort(isoOrSql: string): string {
  if (!isoOrSql) return '-';
  const d = new Date(isoOrSql);
  if (Number.isNaN(d.getTime())) return isoOrSql;
  return d.toLocaleTimeString('es-PE', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function formatDateShort(isoOrSql: string): string {
  if (!isoOrSql) return '-';
  const d = new Date(isoOrSql);
  if (Number.isNaN(d.getTime())) return isoOrSql;
  return d.toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' });
}
