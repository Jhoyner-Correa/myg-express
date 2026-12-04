import apiClient from '../../../core/api/apiClient';
import type { ApiEnvelope } from '../../../core/api/types';
import { unwrapApiData } from '../../../core/api/types';
import type {
  ConteoMode,
  ConteoRecord,
  ConteoSession,
  ConteoSessionDetail,
  ConteoSessionStatus,
  ConteoSummary,
  ConteoWorkRole,
  ScanMethod,
} from './types';

export interface ScanRecordResponse {
  duplicate: boolean;
  action: 'created' | 'incremented' | 'duplicate';
  message?: string;
  record: ConteoRecord;
  summary: ConteoSummary;
}

export interface StreamPresencePayload {
  total: number;
  mobile: number;
  pc: number;
}

export interface StreamHandlers {
  onConnected?: (presence: StreamPresencePayload) => void;
  onPresence?: (presence: StreamPresencePayload) => void;
  onRecordUpserted?: (payload: { action: string; record: ConteoRecord; summary: ConteoSummary }) => void;
  onRecordDeleted?: (payload: { id: number; summary: ConteoSummary }) => void;
  onBatchSynced?: (payload: { records: ConteoRecord[]; summary: ConteoSummary; synced_count: number }) => void;
  onSessionCleared?: (payload: { sesion_id: number; summary: ConteoSummary }) => void;
  onSessionStatus?: (payload: { sesion: ConteoSession }) => void;
  onConnectionChange?: (status: 'live' | 'reconnecting' | 'disconnected') => void;
}

export const conteoService = {
  async listSessions(signal?: AbortSignal): Promise<ConteoSession[]> {
    const res = await apiClient.get<ApiEnvelope<ConteoSession[]>>('/conteo/sesiones', { signal });
    return unwrapApiData(res.data, []);
  },

  async createSession(payload: {
    nombre?: string;
    lote_referencia?: string;
    modo_conteo?: ConteoMode;
  }): Promise<ConteoSessionDetail> {
    const res = await apiClient.post<ApiEnvelope<ConteoSessionDetail>>('/conteo/sesiones', payload);
    return unwrapApiData(res.data);
  },

  async joinByRoomCode(codigoSala: string, signal?: AbortSignal): Promise<ConteoSessionDetail> {
    const res = await apiClient.get<ApiEnvelope<ConteoSessionDetail>>(
      `/conteo/sesiones/por-codigo/${encodeURIComponent(codigoSala.trim().toUpperCase())}`,
      { signal },
    );
    return unwrapApiData(res.data);
  },

  async getSessionDetail(id: number, signal?: AbortSignal): Promise<ConteoSessionDetail> {
    const res = await apiClient.get<ApiEnvelope<ConteoSessionDetail>>(`/conteo/sesiones/${id}`, { signal });
    return unwrapApiData(res.data);
  },

  async updateSession(
    id: number,
    payload: {
      nombre?: string;
      lote_referencia?: string | null;
      modo_conteo?: ConteoMode;
      estado?: ConteoSessionStatus;
    },
  ): Promise<ConteoSession> {
    const res = await apiClient.patch<ApiEnvelope<ConteoSession>>(`/conteo/sesiones/${id}`, payload);
    return unwrapApiData(res.data);
  },

  async deleteSession(id: number): Promise<void> {
    await apiClient.delete(`/conteo/sesiones/${id}`);
  },

  async registerScan(
    sesionId: number,
    payload: {
      codigo: string;
      formato: string;
      metodo: ScanMethod;
      lote?: string;
      operador?: string;
      cantidad?: number;
    },
  ): Promise<ScanRecordResponse> {
    const res = await apiClient.post<
      ApiEnvelope<{ record: ConteoRecord; summary: ConteoSummary }> & {
        duplicate?: boolean;
        action?: 'created' | 'incremented' | 'duplicate';
        message?: string;
      }
    >(`/conteo/sesiones/${sesionId}/escanear`, payload);

    const inner = unwrapApiData(res.data);
    return {
      duplicate: Boolean(res.data.duplicate),
      action: res.data.action || 'created',
      message: res.data.message,
      record: inner.record,
      summary: inner.summary,
    };
  },

  async syncScanBatch(
    sesionId: number,
    items: Array<{
      codigo: string;
      formato: string;
      metodo: ScanMethod;
      lote?: string;
      operador?: string;
      cantidad?: number;
    }>,
  ): Promise<{ synced_count: number; duplicates: number; records: ConteoRecord[]; summary: ConteoSummary }> {
    const res = await apiClient.post<
      ApiEnvelope<{ synced_count: number; duplicates: number; records: ConteoRecord[]; summary: ConteoSummary }>
    >(`/conteo/sesiones/${sesionId}/escanear-lote`, { items });
    return unwrapApiData(res.data);
  },

  async updateRecordQty(
    sesionId: number,
    regId: number,
    delta: number,
  ): Promise<{ deleted: boolean; record?: ConteoRecord; summary: ConteoSummary }> {
    const res = await apiClient.patch<
      ApiEnvelope<{ id?: number; record?: ConteoRecord; summary: ConteoSummary }> & { deleted?: boolean }
    >(`/conteo/sesiones/${sesionId}/registros/${regId}`, { delta });
    const inner = unwrapApiData(res.data);
    return {
      deleted: Boolean(res.data.deleted),
      record: inner.record,
      summary: inner.summary,
    };
  },

  async setRecordQty(
    sesionId: number,
    regId: number,
    cantidad: number,
  ): Promise<{ deleted: boolean; record?: ConteoRecord; summary: ConteoSummary }> {
    const res = await apiClient.patch<
      ApiEnvelope<{ id?: number; record?: ConteoRecord; summary: ConteoSummary }> & { deleted?: boolean }
    >(`/conteo/sesiones/${sesionId}/registros/${regId}`, { cantidad });
    const inner = unwrapApiData(res.data);
    return {
      deleted: Boolean(res.data.deleted),
      record: inner.record,
      summary: inner.summary,
    };
  },

  async deleteRecord(sesionId: number, regId: number): Promise<ConteoSummary> {
    const res = await apiClient.delete<ApiEnvelope<{ id: number; summary: ConteoSummary }>>(
      `/conteo/sesiones/${sesionId}/registros/${regId}`,
    );
    return unwrapApiData(res.data).summary;
  },

  async clearSessionRecords(sesionId: number): Promise<ConteoSummary> {
    const res = await apiClient.post<ApiEnvelope<{ summary: ConteoSummary }>>(
      `/conteo/sesiones/${sesionId}/limpiar`,
    );
    return unwrapApiData(res.data).summary;
  },

  subscribeToStream(
    sesionId: number,
    role: ConteoWorkRole,
    handlers: StreamHandlers,
  ): () => void {
    const controller = new AbortController();
    let closed = false;

    const baseUrl = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');
    const streamUrl = `${baseUrl}/conteo/sesiones/${sesionId}/stream?role=${role}`;

    const dispatchBlock = (block: string) => {
      let eventName = 'message';
      const dataLines: string[] = [];

      for (const rawLine of block.split('\n')) {
        const line = rawLine.replace(/\r$/, '');
        if (!line || line.startsWith(':')) continue;
        if (line.startsWith('event:')) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataLines.push(line.slice(5).trim());
        }
      }

      if (dataLines.length === 0) return;
      try {
        const parsed = JSON.parse(dataLines.join('\n'));
        if (eventName === 'connected') handlers.onConnected?.(parsed);
        else if (eventName === 'presence') handlers.onPresence?.(parsed);
        else if (eventName === 'record_upserted') handlers.onRecordUpserted?.(parsed);
        else if (eventName === 'record_deleted') handlers.onRecordDeleted?.(parsed);
        else if (eventName === 'batch_synced') handlers.onBatchSynced?.(parsed);
        else if (eventName === 'session_cleared') handlers.onSessionCleared?.(parsed);
        else if (eventName === 'session_status') handlers.onSessionStatus?.(parsed);
      } catch {
        // Ignore malformed frame
      }
    };

    const connect = async () => {
      let retryDelay = 1500;
      while (!closed) {
        try {
          const token = localStorage.getItem('token');
          const response = await fetch(streamUrl, {
            method: 'GET',
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            signal: controller.signal,
            cache: 'no-store',
          });

          if (!response.ok || !response.body) {
            throw new Error(`Stream HTTP ${response.status}`);
          }

          retryDelay = 1500;
          handlers.onConnectionChange?.('live');

          const reader = response.body.getReader();
          const decoder = new TextDecoder('utf-8');
          let buffer = '';

          while (!closed) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const blocks = buffer.split('\n\n');
            buffer = blocks.pop() ?? '';
            for (const block of blocks) {
              dispatchBlock(block);
            }
          }
        } catch (err) {
          if (closed || (err instanceof DOMException && err.name === 'AbortError')) {
            break;
          }
          handlers.onConnectionChange?.('reconnecting');
        }

        if (closed) break;
        await new Promise(resolve => setTimeout(resolve, retryDelay));
        retryDelay = Math.min(retryDelay * 1.5, 10000);
      }

      if (closed) {
        handlers.onConnectionChange?.('disconnected');
      }
    };

    void connect();

    return () => {
      closed = true;
      controller.abort();
    };
  },
};
