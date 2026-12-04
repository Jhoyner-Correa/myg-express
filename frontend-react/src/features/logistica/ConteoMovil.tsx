import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Monitor, Plus, RefreshCw, ScanLine, Smartphone, Wifi, WifiOff } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { Button } from '../../components/ui/Button/Button';
import { PageHeader } from '../../components/ui/PageHeader/PageHeader';
import { PageLoader } from '../../components/ui/PageLoader/PageLoader';
import { getApiErrorMessage } from '../../core/api/errors';
import { useAuth } from '../../core/auth/authState';
import { PERMISSIONS, usePermissions } from '../../core/auth/permissions';
import { showConfirm, showToast } from '../../core/utils/toast';
import { ConteoCommandBar } from './conteo-movil/components/ConteoCommandBar';
import { ConteoKpiBar } from './conteo-movil/components/ConteoKpiBar';
import { ConteoPairingModal } from './conteo-movil/components/ConteoPairingModal';
import { ConteoRecordsTable } from './conteo-movil/components/ConteoRecordsTable';
import { ConteoSessionModal } from './conteo-movil/components/ConteoSessionModal';
import { MobilePdaTerminal } from './conteo-movil/components/MobilePdaTerminal';
import { conteoService, type StreamPresencePayload } from './conteo-movil/conteo.service';
import { computeSummaryFromRecords } from './conteo-movil/domain';
import { exportConteoToExcel } from './conteo-movil/excel';
import type {
  ConteoMode,
  ConteoRecord,
  ConteoSession,
  ConteoSummary,
  ConteoWorkRole,
  PendingOfflineScan,
  ScanMethod,
} from './conteo-movil/types';
import styles from './conteo-movil/ConteoMovil.module.css';

const OFFLINE_QUEUE_KEY = 'myg_conteo_offline_queue_v1';

const EMPTY_SUMMARY: ConteoSummary = {
  total_unidades: 0,
  codigos_unicos: 0,
  total_barras: 0,
  total_qr: 0,
  total_manual: 0,
  porcentaje_qr: 0,
};

function loadOfflineQueue(): PendingOfflineScan[] {
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveOfflineQueue(items: PendingOfflineScan[]): void {
  try {
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

export const ConteoMovil: React.FC = () => {
  const { user } = useAuth();
  const { can } = usePermissions();
  const canManage = can(PERMISSIONS.CONTEO_MANAGE);
  const [searchParams, setSearchParams] = useSearchParams();

  const roomParam = searchParams.get('room') || '';
  const modeParam = searchParams.get('mode') || '';

  const [workRole, setWorkRole] = useState<ConteoWorkRole>(() => {
    if (modeParam === 'mobile' || Boolean(roomParam)) return 'mobile';
    if (typeof window !== 'undefined' && window.innerWidth < 860) return 'mobile';
    return 'pc';
  });

  const [sessions, setSessions] = useState<ConteoSession[]>([]);
  const [activeSession, setActiveSession] = useState<ConteoSession | null>(null);
  const [records, setRecords] = useState<ConteoRecord[]>([]);
  const [summary, setSummary] = useState<ConteoSummary>(EMPTY_SUMMARY);
  const [loading, setLoading] = useState(true);
  const [creatingInitial, setCreatingInitial] = useState(false);
  const [showPairingModal, setShowPairingModal] = useState(false);
  const [showNewSessionModal, setShowNewSessionModal] = useState(false);
  const [highlightedRecordId, setHighlightedRecordId] = useState<number | null>(null);
  const [streamStatus, setStreamStatus] = useState<'live' | 'reconnecting' | 'disconnected'>('disconnected');
  const [presence, setPresence] = useState<StreamPresencePayload>({ total: 0, mobile: 0, pc: 0 });
  const [loteInput, setLoteInput] = useState('');
  const [operadorInput, setOperadorInput] = useState(user?.nombre || '');
  const [pendingOffline, setPendingOffline] = useState<PendingOfflineScan[]>(() => loadOfflineQueue());

  const activeSessionIdRef = useRef<number | null>(null);
  const highlightTimerRef = useRef<number | null>(null);
  activeSessionIdRef.current = activeSession?.id ?? null;

  useEffect(() => {
    if (user?.nombre && !operadorInput) {
      setOperadorInput(user.nombre);
    }
  }, [user?.nombre, operadorInput]);

  const pulseRecordRow = useCallback((recordId: number) => {
    setHighlightedRecordId(recordId);
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = window.setTimeout(() => setHighlightedRecordId(null), 1800);
  }, []);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  const applySessionDetail = useCallback((detail: { sesion: ConteoSession; records: ConteoRecord[]; summary: ConteoSummary }) => {
    setActiveSession(detail.sesion);
    setRecords(detail.records);
    setSummary(detail.summary);
    if (detail.sesion.lote_referencia) {
      setLoteInput(prev => prev || detail.sesion.lote_referencia || '');
    }
    setPresence({
      total: Number(detail.sesion.connected_devices || 0),
      mobile: Number(detail.sesion.mobile_devices || 0),
      pc: Number(detail.sesion.pc_devices || 0),
    });
  }, []);

  const loadSessionsAndSelect = useCallback(async (preferredRoomCode?: string) => {
    try {
      setLoading(true);
      const list = await conteoService.listSessions();
      setSessions(list);

      if (preferredRoomCode) {
        try {
          const detail = await conteoService.joinByRoomCode(preferredRoomCode);
          applySessionDetail(detail);
          setWorkRole('mobile');
          if (!list.some(s => s.id === detail.sesion.id)) {
            setSessions(prev => [detail.sesion, ...prev]);
          }
          return;
        } catch (err) {
          showToast(getApiErrorMessage(err, `No se encontró la sala ${preferredRoomCode}`), 'warning');
        }
      }

      if (list.length > 0 && list[0]) {
        const detail = await conteoService.getSessionDetail(list[0].id);
        applySessionDetail(detail);
      } else {
        setActiveSession(null);
        setRecords([]);
        setSummary(EMPTY_SUMMARY);
      }
    } catch (err) {
      showToast(getApiErrorMessage(err, 'No se pudieron cargar las sesiones de conteo'), 'error');
    } finally {
      setLoading(false);
    }
  }, [applySessionDetail]);

  useEffect(() => {
    void loadSessionsAndSelect(roomParam || undefined);
  }, [loadSessionsAndSelect, roomParam]);

  // Suscripción en vivo SSE por sesión activa
  const sessionId = activeSession?.id ?? null;
  useEffect(() => {
    if (!sessionId) {
      setStreamStatus('disconnected');
      return;
    }

    const unsubscribe = conteoService.subscribeToStream(sessionId, workRole, {
      onConnectionChange: (status) => setStreamStatus(status),
      onConnected: (info) => setPresence(info),
      onPresence: (info) => setPresence(info),
      onRecordUpserted: ({ record, summary: nextSummary }) => {
        if (activeSessionIdRef.current !== record.sesion_id) return;
        setRecords(prev => [record, ...prev.filter(r => r.id !== record.id)]);
        setSummary(nextSummary);
        pulseRecordRow(record.id);
      },
      onBatchSynced: ({ records: nextRecords, summary: nextSummary }) => {
        setRecords(nextRecords);
        setSummary(nextSummary);
      },
      onRecordDeleted: ({ id, summary: nextSummary }) => {
        setRecords(prev => prev.filter(r => r.id !== id));
        setSummary(nextSummary);
      },
      onSessionCleared: ({ summary: nextSummary }) => {
        setRecords([]);
        setSummary(nextSummary);
      },
      onSessionStatus: ({ sesion }) => {
        setActiveSession(prev => (prev?.id === sesion.id ? { ...prev, ...sesion } : prev));
        setSessions(prev => prev.map(s => (s.id === sesion.id ? { ...s, ...sesion } : s)));
      },
    });

    return () => {
      unsubscribe();
    };
  }, [pulseRecordRow, sessionId, workRole]);

  const handleRetryOffline = useCallback(async () => {
    const queue = loadOfflineQueue();
    if (!queue.length) return;

    const bySession = new Map<number, PendingOfflineScan[]>();
    for (const item of queue) {
      const list = bySession.get(item.sesionId) || [];
      list.push(item);
      bySession.set(item.sesionId, list);
    }

    const remaining: PendingOfflineScan[] = [];
    let syncedCount = 0;

    for (const [sid, items] of bySession.entries()) {
      try {
        const res = await conteoService.syncScanBatch(
          sid,
          items.map(it => ({
            codigo: it.codigo,
            formato: it.formato,
            metodo: it.metodo,
            lote: it.lote,
            operador: it.operador,
            cantidad: 1,
          })),
        );
        syncedCount += res.synced_count;
        if (activeSessionIdRef.current === sid) {
          setRecords(res.records);
          setSummary(res.summary);
        }
      } catch {
        remaining.push(...items);
      }
    }

    setPendingOffline(remaining);
    saveOfflineQueue(remaining);
    if (syncedCount > 0) {
      showToast(`Sincronizadas ${syncedCount} lecturas pendientes`, 'success');
    }
  }, []);

  useEffect(() => {
    const onOnline = () => {
      void handleRetryOffline();
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [handleRetryOffline]);

  const handleSelectSession = async (id: number) => {
    try {
      const detail = await conteoService.getSessionDetail(id);
      applySessionDetail(detail);
      setLoteInput(detail.sesion.lote_referencia || '');
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Error al cargar la sesión seleccionada'), 'error');
    }
  };

  const handleJoinRoomCode = async (code: string) => {
    try {
      const detail = await conteoService.joinByRoomCode(code);
      applySessionDetail(detail);
      setSessions(prev => (prev.some(s => s.id === detail.sesion.id) ? prev : [detail.sesion, ...prev]));
      setSearchParams({ room: detail.sesion.codigo_sala, mode: workRole }, { replace: true });
      showToast(`Vinculado a sala ${detail.sesion.codigo_sala} (${detail.sesion.nombre})`, 'success');
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Código de sala inválido o sin acceso'), 'error');
    }
  };

  const handleCreateSession = async (payload: { nombre: string; lote_referencia?: string; modo_conteo: ConteoMode }) => {
    try {
      const detail = await conteoService.createSession(payload);
      setSessions(prev => [detail.sesion, ...prev]);
      applySessionDetail(detail);
      setLoteInput(detail.sesion.lote_referencia || '');
      showToast(`Sesión creada: ${detail.sesion.codigo_sala}`, 'success');
    } catch (err) {
      showToast(getApiErrorMessage(err, 'No se pudo crear la sesión'), 'error');
    }
  };

  const handleCreateDefaultSession = async () => {
    try {
      setCreatingInitial(true);
      const today = new Date().toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' });
      await handleCreateSession({
        nombre: `Conteo Operativo ${today}`,
        modo_conteo: 'acumular',
      });
    } finally {
      setCreatingInitial(false);
    }
  };

  const handleScanSubmit = async (payload: {
    codigo: string;
    formato: string;
    metodo: ScanMethod;
    lote?: string;
    operador?: string;
  }) => {
    if (!activeSession) {
      throw new Error('No hay sesión de conteo activa');
    }

    try {
      const result = await conteoService.registerScan(activeSession.id, payload);
      setRecords(prev => [result.record, ...prev.filter(r => r.id !== result.record.id)]);
      setSummary(result.summary);
      pulseRecordRow(result.record.id);
      return result;
    } catch (err: unknown) {
      const maybeAxios = err as { response?: { status?: number } };
      if (!maybeAxios?.response) {
        const queued: PendingOfflineScan = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          sesionId: activeSession.id,
          codigo: payload.codigo,
          formato: payload.formato,
          metodo: payload.metodo,
          lote: payload.lote,
          operador: payload.operador,
          queuedAt: new Date().toISOString(),
        };
        setPendingOffline(prev => {
          const next = [...prev, queued];
          saveOfflineQueue(next);
          return next;
        });
        throw new Error('Sin conexión temporal: lectura guardada en cola local');
      }
      throw new Error(getApiErrorMessage(err, 'Error al guardar lectura'));
    }
  };

  const handleChangeQty = async (regId: number, delta: number) => {
    if (!activeSession) return;
    try {
      const res = await conteoService.updateRecordQty(activeSession.id, regId, delta);
      if (res.deleted) {
        setRecords(prev => prev.filter(r => r.id !== regId));
      } else if (res.record) {
        setRecords(prev => prev.map(r => (r.id === regId ? res.record! : r)));
      }
      setSummary(res.summary);
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Error al actualizar cantidad'), 'error');
    }
  };

  const handleSetQty = async (regId: number, qty: number) => {
    if (!activeSession) return;
    try {
      const res = await conteoService.setRecordQty(activeSession.id, regId, qty);
      if (res.deleted) {
        setRecords(prev => prev.filter(r => r.id !== regId));
      } else if (res.record) {
        setRecords(prev => prev.map(r => (r.id === regId ? res.record! : r)));
      }
      setSummary(res.summary);
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Error al definir cantidad'), 'error');
    }
  };

  const handleDeleteRecord = async (regId: number) => {
    if (!activeSession) return;
    try {
      const nextSummary = await conteoService.deleteRecord(activeSession.id, regId);
      setRecords(prev => prev.filter(r => r.id !== regId));
      setSummary(nextSummary);
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Error al eliminar el registro'), 'error');
    }
  };

  const handleClearAll = async () => {
    if (!activeSession) return;
    const confirmed = await showConfirm({
      title: 'Limpiar registros de la sesión',
      message: `¿Deseas eliminar los ${records.length} códigos contabilizados en "${activeSession.nombre}"? Esta acción no se puede deshacer.`,
      confirmText: 'Sí, limpiar todo',
      type: 'danger',
    });
    if (!confirmed) return;

    try {
      const nextSummary = await conteoService.clearSessionRecords(activeSession.id);
      setRecords([]);
      setSummary(nextSummary);
      showToast('Sesión limpiada correctamente', 'info');
    } catch (err) {
      showToast(getApiErrorMessage(err, 'No se pudo limpiar la sesión'), 'error');
    }
  };

  const handleToggleSessionStatus = async () => {
    if (!activeSession) return;
    const nextEstado = activeSession.estado === 'abierta' ? 'cerrada' : 'abierta';
    try {
      const updated = await conteoService.updateSession(activeSession.id, { estado: nextEstado });
      setActiveSession(prev => (prev ? { ...prev, ...updated } : updated));
      setSessions(prev => prev.map(s => (s.id === updated.id ? { ...s, ...updated } : s)));
      showToast(
        nextEstado === 'cerrada' ? 'Sesión cerrada para auditoría' : 'Sesión reabierta para escaneo',
        'success',
      );
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Error al cambiar el estado de la sesión'), 'error');
    }
  };

  const handleDeleteSession = async () => {
    if (!activeSession) return;
    const confirmed = await showConfirm({
      title: 'Eliminar sesión de conteo',
      message: `Se eliminará "${activeSession.nombre}" (${activeSession.codigo_sala}) junto con todos sus escaneos.`,
      confirmText: 'Eliminar sesión',
      type: 'danger',
    });
    if (!confirmed) return;

    try {
      await conteoService.deleteSession(activeSession.id);
      showToast('Sesión eliminada', 'info');
      await loadSessionsAndSelect();
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Error al eliminar la sesión'), 'error');
    }
  };

  const handleExportExcel = async () => {
    if (!activeSession || records.length === 0) return;
    try {
      await exportConteoToExcel(activeSession, records);
      showToast('Reporte Excel generado correctamente', 'success');
    } catch (err) {
      showToast(getApiErrorMessage(err, 'No se pudo exportar el Excel'), 'error');
    }
  };

  const derivedSummary = records.length > 0 && summary.total_unidades === 0
    ? computeSummaryFromRecords(records)
    : summary;

  if (loading) {
    return (
      <main className={`main ${styles.page}`} id="main-content">
        <PageLoader label="Cargando terminal de Conteo Móvil" />
      </main>
    );
  }

  return (
    <main className={`main ${styles.page}`} id="main-content">
      {/* En modo móvil terminal ocultamos el PageHeader grande para dar prioridad absoluta al visor óptico */}
      {workRole === 'pc' && (
        <PageHeader
          tone="corporate"
          icon={<ScanLine size={19} />}
          title="Conteo Móvil"
          subtitle="Centro de recepción óptica Barras + QR sincronizado en vivo con terminales móviles"
          metadata={
            <div className={styles.headerMeta}>
              <div className={styles.headerRoleToggle} role="tablist" aria-label="Vista de terminal">
                <button
                  type="button"
                  role="tab"
                  aria-selected
                  className={`${styles.headerRoleBtn} ${styles.headerRoleBtnActive}`}
                  onClick={() => setWorkRole('pc')}
                >
                  <Monitor size={13} />
                  <span>Consola PC</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={false}
                  className={styles.headerRoleBtn}
                  onClick={() => setWorkRole('mobile')}
                >
                  <Smartphone size={13} />
                  <span>Terminal Móvil</span>
                </button>
              </div>

              <span
                className={`${styles.connPill} ${
                  streamStatus === 'live'
                    ? styles.connLive
                    : streamStatus === 'reconnecting'
                      ? styles.connWarn
                      : ''
                }`}
              >
                {streamStatus === 'live' ? <Wifi size={13} /> : <WifiOff size={13} />}
                <span>
                  {activeSession
                    ? streamStatus === 'live'
                      ? 'Sincronización activa'
                      : streamStatus === 'reconnecting'
                        ? 'Reconectando...'
                        : 'Sin enlace en vivo'
                    : 'Sin sesión'}
                </span>
              </span>

              <Button
                variant="secondary"
                size="sm"
                icon={<RefreshCw size={14} />}
                onClick={() => void (activeSession ? handleSelectSession(activeSession.id) : loadSessionsAndSelect())}
              >
                Actualizar
              </Button>
            </div>
          }
        />
      )}

      <div className={workRole === 'mobile' ? styles.pdaContainer : styles.content}>
        {!activeSession ? (
          <section className={styles.emptyHero}>
            <div className={styles.emptyIconWrap}>
              <ScanLine size={28} />
            </div>
            <h2>Inicia tu primera sesión de Conteo Móvil</h2>
            <p>
              Crea una mesa de conteo para vincular tu celular por QR, capturar etiquetas de barras o QR en tiempo real y exportar el consolidado corporativo a Excel.
            </p>
            {canManage && (
              <Button
                variant="primary"
                icon={<Plus size={15} />}
                loading={creatingInitial}
                onClick={handleCreateDefaultSession}
              >
                Crear sesión de conteo
              </Button>
            )}
          </section>
        ) : workRole === 'mobile' ? (
          <MobilePdaTerminal
            session={activeSession}
            sessions={sessions}
            records={records}
            summary={derivedSummary}
            streamStatus={streamStatus}
            canManage={canManage}
            loteInput={loteInput}
            operadorInput={operadorInput}
            pendingOffline={pendingOffline}
            onLoteInputChange={setLoteInput}
            onOperadorInputChange={setOperadorInput}
            onRetryOffline={() => void handleRetryOffline()}
            onJoinRoomCode={handleJoinRoomCode}
            onSelectSession={handleSelectSession}
            onSwitchToPcView={() => setWorkRole('pc')}
            onExportExcel={() => void handleExportExcel()}
            onChangeQty={(regId, delta) => void handleChangeQty(regId, delta)}
            onDeleteRecord={(regId) => void handleDeleteRecord(regId)}
            onScanSubmit={handleScanSubmit}
          />
        ) : (
          <>
            <ConteoCommandBar
              sessions={sessions}
              activeSession={activeSession}
              presence={presence}
              streamStatus={streamStatus}
              canManage={canManage}
              hasRecords={records.length > 0}
              onSelectSession={(id) => void handleSelectSession(id)}
              onOpenNewSession={() => setShowNewSessionModal(true)}
              onOpenPairing={() => setShowPairingModal(true)}
              onToggleStatus={() => void handleToggleSessionStatus()}
              onDeleteSession={() => void handleDeleteSession()}
              onExportExcel={() => void handleExportExcel()}
            />

            <ConteoKpiBar summary={derivedSummary} presence={presence} />

            <ConteoRecordsTable
              session={activeSession}
              records={records}
              highlightedRecordId={highlightedRecordId}
              canManage={canManage}
              loteInput={loteInput}
              operadorInput={operadorInput}
              onLoteInputChange={setLoteInput}
              onOperadorInputChange={setOperadorInput}
              onQuickScan={async (payload) => {
                const res = await handleScanSubmit(payload);
                if (res.duplicate) {
                  showToast(`Código ${payload.codigo} ya registrado (modo único)`, 'warning');
                }
              }}
              onChangeQty={(regId, delta) => void handleChangeQty(regId, delta)}
              onSetQty={(regId, qty) => void handleSetQty(regId, qty)}
              onDeleteRecord={(regId) => void handleDeleteRecord(regId)}
              onClearAll={() => void handleClearAll()}
            />
          </>
        )}
      </div>

      {activeSession && (
        <ConteoPairingModal
          open={showPairingModal}
          session={activeSession}
          presence={presence}
          onClose={() => setShowPairingModal(false)}
          onSwitchToMobileMode={() => setWorkRole('mobile')}
        />
      )}

      <ConteoSessionModal
        open={showNewSessionModal}
        onClose={() => setShowNewSessionModal(false)}
        onCreate={handleCreateSession}
      />
    </main>
  );
};
