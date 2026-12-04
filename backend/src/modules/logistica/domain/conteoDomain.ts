import crypto from 'crypto';

export type ScanMethod = 'BARRAS' | 'QR_RESPALDO' | 'MANUAL';
export type ConteoMode = 'acumular' | 'unico';

const ROOM_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

/**
 * Normaliza la lectura cruda de cámara o pistola extrayendo códigos limpios
 * cuando un QR contiene JSON o una URL de seguimiento.
 */
export function normalizeScannedPayload(raw: unknown): string {
  const cleaned = String(raw ?? '')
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
      // Continuar con el texto literal si no es JSON válido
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
      // Continuar con el texto literal si la URL es inválida
    }
  }

  return cleaned.slice(0, 160);
}

/**
 * Clasifica el formato decodificado en método operativo:
 * BARRAS, QR_RESPALDO o MANUAL.
 */
export function classifyScanMethod(
  formatName: unknown,
  explicitMethod?: unknown,
): { metodo: ScanMethod; formato: string } {
  const rawFormat = String(formatName ?? '').trim().toUpperCase();
  const rawMethod = String(explicitMethod ?? '').trim().toUpperCase();

  if (rawMethod === 'MANUAL' || rawFormat === 'MANUAL') {
    return { metodo: 'MANUAL', formato: 'MANUAL' };
  }

  const isQr =
    rawMethod === 'QR_RESPALDO' ||
    rawFormat.includes('QR') ||
    rawFormat === 'DATA_MATRIX' ||
    rawFormat === 'AZTEC';

  if (isQr) {
    return {
      metodo: 'QR_RESPALDO',
      formato: (rawFormat || 'QR_CODE').slice(0, 40),
    };
  }

  return {
    metodo: 'BARRAS',
    formato: (rawFormat || 'BARCODE').slice(0, 40),
  };
}

export function cleanConteoText(value: unknown, maxLen: number): string {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function normalizeConteoRoomCode(raw: unknown): string {
  return String(raw ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .trim()
    .slice(0, 16);
}

export function generateConteoRoomCode(): string {
  const bytes = crypto.randomBytes(4);
  let suffix = '';
  for (let i = 0; i < 4; i += 1) {
    suffix += ROOM_ALPHABET[bytes[i] % ROOM_ALPHABET.length];
  }
  return `CNT-${suffix}`;
}

export function normalizeConteoMode(raw: unknown): ConteoMode {
  return String(raw ?? '').trim().toLowerCase() === 'unico' ? 'unico' : 'acumular';
}

export interface ConteoRecordSummaryInput {
  metodo: string;
  cantidad: number;
}

export interface ConteoSessionSummary {
  total_unidades: number;
  codigos_unicos: number;
  total_barras: number;
  total_qr: number;
  total_manual: number;
  porcentaje_qr: number;
}

export function buildConteoSummary(records: readonly ConteoRecordSummaryInput[]): ConteoSessionSummary {
  let totalUnidades = 0;
  let totalBarras = 0;
  let totalQr = 0;
  let totalManual = 0;

  for (const row of records) {
    const qty = Math.max(0, Number(row.cantidad) || 0);
    totalUnidades += qty;
    if (row.metodo === 'QR_RESPALDO') totalQr += qty;
    else if (row.metodo === 'MANUAL') totalManual += qty;
    else totalBarras += qty;
  }

  const porcentajeQr = totalUnidades > 0
    ? Math.round((totalQr / totalUnidades) * 1000) / 10
    : 0;

  return {
    total_unidades: totalUnidades,
    codigos_unicos: records.length,
    total_barras: totalBarras,
    total_qr: totalQr,
    total_manual: totalManual,
    porcentaje_qr: porcentajeQr,
  };
}
