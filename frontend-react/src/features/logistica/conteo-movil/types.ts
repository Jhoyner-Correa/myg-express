export type ScanMethod = 'BARRAS' | 'QR_RESPALDO' | 'MANUAL';
export type ConteoMode = 'acumular' | 'unico';
export type ConteoSessionStatus = 'abierta' | 'cerrada';
export type ScannerOpticalMode = 'AUTO' | 'QR_ONLY';
export type ConteoWorkRole = 'pc' | 'mobile';

export interface ConteoSession {
  id: number;
  codigo_sala: string;
  sede_id: number;
  sede_nombre?: string;
  usuario_id: number;
  usuario_nombre?: string;
  nombre: string;
  lote_referencia: string | null;
  modo_conteo: ConteoMode;
  estado: ConteoSessionStatus;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
  total_unidades?: number;
  codigos_unicos?: number;
  total_barras?: number;
  total_qr?: number;
  total_manual?: number;
  connected_devices?: number;
  mobile_devices?: number;
  pc_devices?: number;
}

export interface ConteoRecord {
  id: number;
  sesion_id: number;
  sede_id: number;
  codigo: string;
  metodo: ScanMethod;
  formato: string;
  cantidad: number;
  lote: string;
  operador: string;
  usuario_id: number | null;
  escaneado_at: string;
  created_at: string;
  updated_at: string;
}

export interface ConteoSummary {
  total_unidades: number;
  codigos_unicos: number;
  total_barras: number;
  total_qr: number;
  total_manual: number;
  porcentaje_qr: number;
}

export interface ConteoSessionDetail {
  sesion: ConteoSession;
  records: ConteoRecord[];
  summary: ConteoSummary;
}

export interface PendingOfflineScan {
  id: string;
  sesionId: number;
  codigo: string;
  formato: string;
  metodo: ScanMethod;
  lote?: string;
  operador?: string;
  queuedAt: string;
}
