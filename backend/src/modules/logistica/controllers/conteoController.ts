import crypto from 'crypto';
import { Response } from 'express';
import { AuthRequest } from '../../../core/middlewares/authMiddleware';
import { pool } from '../../../core/database/database';
import {
  buildConteoSummary,
  classifyScanMethod,
  cleanConteoText,
  generateConteoRoomCode,
  normalizeConteoMode,
  normalizeConteoRoomCode,
  normalizeScannedPayload,
} from '../domain/conteoDomain';
import {
  broadcastConteoEvent,
  getConnectedBreakdown,
  subscribeToConteoSession,
} from '../services/conteoRealtimeHub';

function isGlobalConteoRole(rol: unknown): boolean {
  const normalized = String(rol || '').toLowerCase().replace(/[\s_-]+/g, '');
  return normalized === 'sysadmin' || normalized === 'gerenteempresa' || normalized === 'adminempresa';
}

function resolveSedeForCreate(req: AuthRequest, res: Response): number | null {
  const sedeId = Number(req.user?.sede_id || req.body?.sede_id || 0);
  if (!Number.isInteger(sedeId) || sedeId <= 0) {
    res.status(403).json({
      ok: false,
      message: 'Este módulo requiere una sede asignada.',
    });
    return null;
  }
  return sedeId;
}

async function fetchAuthorizedSession(sesionId: number, req: AuthRequest, res: Response) {
  const [[sesion]]: any = await pool.query(
    `SELECT
       cs.*,
       s.nombre AS sede_nombre,
       u.nombre AS usuario_nombre
     FROM conteo_sesiones cs
     INNER JOIN sedes s ON s.id = cs.sede_id
     INNER JOIN usuarios u ON u.id = cs.usuario_id
     WHERE cs.id = ?
     LIMIT 1`,
    [sesionId],
  );

  if (!sesion) {
    res.status(404).json({ ok: false, message: 'Sesión de conteo no encontrada' });
    return null;
  }

  const userSedeId = Number(req.user?.sede_id || 0);
  const isGlobal = !userSedeId || isGlobalConteoRole(req.user?.rol);
  if (!isGlobal && Number(sesion.sede_id) !== userSedeId) {
    res.status(403).json({ ok: false, message: 'No tienes acceso a esta sesión de conteo' });
    return null;
  }

  return sesion;
}

async function fetchSessionRecordsAndSummary(sesionId: number) {
  const [rows]: any = await pool.query(
    `SELECT
       id,
       sesion_id,
       sede_id,
       codigo,
       metodo,
       formato,
       cantidad,
       lote,
       operador,
       usuario_id,
       escaneado_at,
       created_at,
       updated_at
     FROM conteo_registros
     WHERE sesion_id = ?
     ORDER BY updated_at DESC, id DESC`,
    [sesionId],
  );

  const summary = buildConteoSummary(rows || []);
  return { records: rows || [], summary };
}

export const listarSesionesConteo = async (req: AuthRequest, res: Response) => {
  try {
    const userSedeId = Number(req.user?.sede_id || 0);
    const isGlobal = !userSedeId || isGlobalConteoRole(req.user?.rol);

    const baseQuery = `
      SELECT
        cs.id,
        cs.codigo_sala,
        cs.sede_id,
        s.nombre AS sede_nombre,
        cs.usuario_id,
        u.nombre AS usuario_nombre,
        cs.nombre,
        cs.lote_referencia,
        cs.modo_conteo,
        cs.estado,
        cs.closed_at,
        cs.created_at,
        cs.updated_at,
        COALESCE(SUM(cr.cantidad), 0) AS total_unidades,
        COUNT(cr.id) AS codigos_unicos,
        COALESCE(SUM(CASE WHEN cr.metodo = 'BARRAS' THEN cr.cantidad ELSE 0 END), 0) AS total_barras,
        COALESCE(SUM(CASE WHEN cr.metodo = 'QR_RESPALDO' THEN cr.cantidad ELSE 0 END), 0) AS total_qr,
        COALESCE(SUM(CASE WHEN cr.metodo = 'MANUAL' THEN cr.cantidad ELSE 0 END), 0) AS total_manual
      FROM conteo_sesiones cs
      INNER JOIN sedes s ON s.id = cs.sede_id
      INNER JOIN usuarios u ON u.id = cs.usuario_id
      LEFT JOIN conteo_registros cr ON cr.sesion_id = cs.id
    `;

    const query = isGlobal
      ? `${baseQuery} GROUP BY cs.id ORDER BY cs.estado ASC, cs.updated_at DESC, cs.id DESC LIMIT 60`
      : `${baseQuery} WHERE cs.sede_id = ? GROUP BY cs.id ORDER BY cs.estado ASC, cs.updated_at DESC, cs.id DESC LIMIT 60`;

    const params = isGlobal ? [] : [userSedeId];
    const [rows]: any = await pool.query(query, params);
    const sessions = (rows || []).map((r: any) => ({
      ...r,
      total_unidades: Number(r.total_unidades || 0),
      codigos_unicos: Number(r.codigos_unicos || 0),
      total_barras: Number(r.total_barras || 0),
      total_qr: Number(r.total_qr || 0),
      total_manual: Number(r.total_manual || 0),
      connected_devices: getConnectedBreakdown(Number(r.id)).total,
    }));

    return res.json({ ok: true, data: sessions });
  } catch (error: any) {
    console.error('[conteoController] listarSesionesConteo error:', error);
    return res.status(500).json({ ok: false, message: 'Error al listar sesiones de conteo' });
  }
};

export const crearSesionConteo = async (req: AuthRequest, res: Response) => {
  try {
    const sedeId = resolveSedeForCreate(req, res);
    if (!sedeId) return;
    const userId = Number(req.user?.id || 0);
    if (!userId) {
      return res.status(401).json({ ok: false, message: 'Sesión inválida' });
    }

    const nowLabel = new Date().toLocaleDateString('es-PE', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
    const nombre = cleanConteoText(req.body?.nombre, 160) || `Conteo ${nowLabel}`;
    const loteReferencia = cleanConteoText(req.body?.lote_referencia, 100) || null;
    const modoConteo = normalizeConteoMode(req.body?.modo_conteo);

    let insertedId = 0;
    let codigoSala = '';
    for (let attempt = 0; attempt < 6; attempt += 1) {
      codigoSala = generateConteoRoomCode();
      try {
        const [result]: any = await pool.query(
          `INSERT INTO conteo_sesiones (codigo_sala, sede_id, usuario_id, nombre, lote_referencia, modo_conteo, estado)
           VALUES (?, ?, ?, ?, ?, ?, 'abierta')`,
          [codigoSala, sedeId, userId, nombre, loteReferencia, modoConteo],
        );
        insertedId = result.insertId;
        break;
      } catch (err: any) {
        if (err?.code !== 'ER_DUP_ENTRY' || attempt === 5) throw err;
      }
    }

    const sesion = await fetchAuthorizedSession(insertedId, req, res);
    if (!sesion) return;

    return res.status(201).json({
      ok: true,
      message: `Sesión "${nombre}" creada (${codigoSala})`,
      data: {
        sesion: {
          ...sesion,
          connected_devices: 0,
        },
        records: [],
        summary: buildConteoSummary([]),
      },
    });
  } catch (error: any) {
    console.error('[conteoController] crearSesionConteo error:', error);
    return res.status(500).json({ ok: false, message: 'Error al crear la sesión de conteo' });
  }
};

export const buscarSesionPorCodigo = async (req: AuthRequest, res: Response) => {
  try {
    const code = normalizeConteoRoomCode(req.params.codigo);
    if (!code) {
      return res.status(400).json({ ok: false, message: 'Código de sala inválido' });
    }

    const [[row]]: any = await pool.query(
      `SELECT id FROM conteo_sesiones WHERE codigo_sala = ? LIMIT 1`,
      [code],
    );

    if (!row) {
      return res.status(404).json({ ok: false, message: `No se encontró ninguna sesión con el código ${code}` });
    }

    const sesion = await fetchAuthorizedSession(Number(row.id), req, res);
    if (!sesion) return;

    const { records, summary } = await fetchSessionRecordsAndSummary(Number(sesion.id));
    return res.json({
      ok: true,
      data: {
        sesion: {
          ...sesion,
          ...getConnectedBreakdown(Number(sesion.id)),
          connected_devices: getConnectedBreakdown(Number(sesion.id)).total,
        },
        records,
        summary,
      },
    });
  } catch (error: any) {
    console.error('[conteoController] buscarSesionPorCodigo error:', error);
    return res.status(500).json({ ok: false, message: 'Error al vincular con la sesión' });
  }
};

export const obtenerDetalleSesionConteo = async (req: AuthRequest, res: Response) => {
  try {
    const sesionId = Number(req.params.id);
    if (!sesionId) {
      return res.status(400).json({ ok: false, message: 'ID de sesión inválido' });
    }

    const sesion = await fetchAuthorizedSession(sesionId, req, res);
    if (!sesion) return;

    const { records, summary } = await fetchSessionRecordsAndSummary(sesionId);
    const breakdown = getConnectedBreakdown(sesionId);

    return res.json({
      ok: true,
      data: {
        sesion: {
          ...sesion,
          connected_devices: breakdown.total,
          mobile_devices: breakdown.mobile,
          pc_devices: breakdown.pc,
        },
        records,
        summary,
      },
    });
  } catch (error: any) {
    console.error('[conteoController] obtenerDetalleSesionConteo error:', error);
    return res.status(500).json({ ok: false, message: 'Error al cargar el detalle de conteo' });
  }
};

export const streamSesionConteo = async (req: AuthRequest, res: Response) => {
  const sesionId = Number(req.params.id);
  if (!sesionId) {
    return res.status(400).json({ ok: false, message: 'ID de sesión inválido' });
  }

  const sesion = await fetchAuthorizedSession(sesionId, req, res);
  if (!sesion) return;

  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const roleMode = String(req.query?.role || '').toLowerCase() === 'mobile' ? 'mobile' : 'pc';
  const unsubscribe = subscribeToConteoSession(sesionId, {
    clientId: crypto.randomUUID(),
    userId: Number(req.user?.id || 0),
    roleMode,
    res,
  });

  req.on('close', () => {
    unsubscribe();
  });
};

interface NormalizedScanInput {
  codigo: string;
  metodo: 'BARRAS' | 'QR_RESPALDO' | 'MANUAL';
  formato: string;
  lote: string;
  operador: string;
  cantidad: number;
}

async function upsertConteoRecordItem(
  sesion: any,
  userId: number | null,
  input: NormalizedScanInput,
): Promise<{ duplicate: boolean; action: 'created' | 'incremented' | 'duplicate'; record: any }> {
  const sesionId = Number(sesion.id);
  const [[existingRow]]: any = await pool.query(
    `SELECT * FROM conteo_registros WHERE sesion_id = ? AND codigo = ? AND lote = ? LIMIT 1`,
    [sesionId, input.codigo, input.lote],
  );

  if (existingRow && sesion.modo_conteo === 'unico') {
    return {
      duplicate: true,
      action: 'duplicate',
      record: existingRow,
    };
  }

  await pool.query(
    `INSERT INTO conteo_registros
      (sesion_id, sede_id, codigo, metodo, formato, cantidad, lote, operador, usuario_id, escaneado_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
     ON DUPLICATE KEY UPDATE
       cantidad = cantidad + VALUES(cantidad),
       metodo = VALUES(metodo),
       formato = VALUES(formato),
       operador = VALUES(operador),
       usuario_id = VALUES(usuario_id),
       escaneado_at = NOW()`,
    [
      sesionId,
      sesion.sede_id,
      input.codigo,
      input.metodo,
      input.formato,
      input.cantidad,
      input.lote,
      input.operador,
      userId,
    ],
  );

  const [[savedRecord]]: any = await pool.query(
    `SELECT * FROM conteo_registros WHERE sesion_id = ? AND codigo = ? AND lote = ? LIMIT 1`,
    [sesionId, input.codigo, input.lote],
  );

  return {
    duplicate: false,
    action: existingRow ? 'incremented' : 'created',
    record: savedRecord,
  };
}

export const registrarEscaneoConteo = async (req: AuthRequest, res: Response) => {
  try {
    const sesionId = Number(req.params.id);
    if (!sesionId) {
      return res.status(400).json({ ok: false, message: 'ID de sesión inválido' });
    }

    const sesion = await fetchAuthorizedSession(sesionId, req, res);
    if (!sesion) return;

    if (sesion.estado !== 'abierta') {
      return res.status(409).json({
        ok: false,
        message: 'La sesión está cerrada. Reábrela en PC para continuar escaneando.',
      });
    }

    const codigo = normalizeScannedPayload(req.body?.codigo);
    if (!codigo) {
      return res.status(400).json({ ok: false, message: 'Código de paquete inválido o vacío' });
    }

    const { metodo, formato } = classifyScanMethod(req.body?.formato, req.body?.metodo);
    const lote = cleanConteoText(req.body?.lote, 100) || sesion.lote_referencia || 'GENERAL';
    const operador = cleanConteoText(req.body?.operador, 120) || req.user?.nombre || 'Operador';
    const cantidad = Math.max(1, Math.min(1000, Math.round(Number(req.body?.cantidad) || 1)));
    const userId = Number(req.user?.id || 0) || null;

    const result = await upsertConteoRecordItem(sesion, userId, {
      codigo,
      metodo,
      formato,
      lote,
      operador,
      cantidad,
    });

    if (result.duplicate) {
      const { summary } = await fetchSessionRecordsAndSummary(sesionId);
      return res.status(200).json({
        ok: true,
        duplicate: true,
        action: 'duplicate',
        message: `El código ${codigo} ya fue contabilizado en esta sesión`,
        data: {
          record: result.record,
          summary,
        },
      });
    }

    await pool.query(`UPDATE conteo_sesiones SET updated_at = NOW() WHERE id = ?`, [sesionId]);
    const { summary } = await fetchSessionRecordsAndSummary(sesionId);

    broadcastConteoEvent(sesionId, 'record_upserted', {
      action: result.action,
      record: result.record,
      summary,
    });

    return res.status(result.action === 'created' ? 201 : 200).json({
      ok: true,
      duplicate: false,
      action: result.action,
      data: {
        record: result.record,
        summary,
      },
    });
  } catch (error: any) {
    console.error('[conteoController] registrarEscaneoConteo error:', error);
    return res.status(500).json({ ok: false, message: 'Error al registrar el escaneo' });
  }
};

export const registrarEscaneosLoteConteo = async (req: AuthRequest, res: Response) => {
  try {
    const sesionId = Number(req.params.id);
    if (!sesionId) {
      return res.status(400).json({ ok: false, message: 'ID de sesión inválido' });
    }

    const sesion = await fetchAuthorizedSession(sesionId, req, res);
    if (!sesion) return;

    if (sesion.estado !== 'abierta') {
      return res.status(409).json({
        ok: false,
        message: 'La sesión está cerrada y no admite nuevas lecturas.',
      });
    }

    const rawItems = Array.isArray(req.body?.items) ? req.body.items.slice(0, 200) : [];
    if (rawItems.length === 0) {
      return res.status(400).json({ ok: false, message: 'No se recibieron lecturas para sincronizar' });
    }

    const userId = Number(req.user?.id || 0) || null;
    const processedRecords: any[] = [];
    let duplicates = 0;

    for (const item of rawItems) {
      const codigo = normalizeScannedPayload(item?.codigo);
      if (!codigo) continue;
      const { metodo, formato } = classifyScanMethod(item?.formato, item?.metodo);
      const lote = cleanConteoText(item?.lote, 100) || sesion.lote_referencia || 'GENERAL';
      const operador = cleanConteoText(item?.operador, 120) || req.user?.nombre || 'Operador';
      const cantidad = Math.max(1, Math.min(1000, Math.round(Number(item?.cantidad) || 1)));

      const result = await upsertConteoRecordItem(sesion, userId, {
        codigo,
        metodo,
        formato,
        lote,
        operador,
        cantidad,
      });

      if (result.duplicate) {
        duplicates += 1;
      } else if (result.record) {
        processedRecords.push(result.record);
      }
    }

    await pool.query(`UPDATE conteo_sesiones SET updated_at = NOW() WHERE id = ?`, [sesionId]);
    const { records, summary } = await fetchSessionRecordsAndSummary(sesionId);

    broadcastConteoEvent(sesionId, 'batch_synced', {
      records,
      summary,
      synced_count: processedRecords.length,
    });

    return res.json({
      ok: true,
      data: {
        synced_count: processedRecords.length,
        duplicates,
        records,
        summary,
      },
    });
  } catch (error: any) {
    console.error('[conteoController] registrarEscaneosLoteConteo error:', error);
    return res.status(500).json({ ok: false, message: 'Error al sincronizar el lote de escaneos' });
  }
};

export const actualizarRegistroConteo = async (req: AuthRequest, res: Response) => {
  try {
    const sesionId = Number(req.params.id);
    const regId = Number(req.params.regId);
    if (!sesionId || !regId) {
      return res.status(400).json({ ok: false, message: 'Parámetros inválidos' });
    }

    const sesion = await fetchAuthorizedSession(sesionId, req, res);
    if (!sesion) return;
    if (sesion.estado !== 'abierta') {
      return res.status(409).json({ ok: false, message: 'La sesión está cerrada y no admite modificaciones' });
    }

    const [[existing]]: any = await pool.query(
      `SELECT * FROM conteo_registros WHERE id = ? AND sesion_id = ? LIMIT 1`,
      [regId, sesionId],
    );
    if (!existing) {
      return res.status(404).json({ ok: false, message: 'Registro no encontrado' });
    }

    const hasDelta = req.body?.delta !== undefined;
    const nextQty = hasDelta
      ? Number(existing.cantidad) + Math.round(Number(req.body.delta) || 0)
      : Math.round(Number(req.body?.cantidad ?? existing.cantidad));

    if (nextQty <= 0) {
      await pool.query(`DELETE FROM conteo_registros WHERE id = ? AND sesion_id = ?`, [regId, sesionId]);
      const { summary } = await fetchSessionRecordsAndSummary(sesionId);
      broadcastConteoEvent(sesionId, 'record_deleted', { id: regId, summary });
      return res.json({ ok: true, deleted: true, data: { id: regId, summary } });
    }

    const clampedQty = Math.min(999999, nextQty);
    await pool.query(
      `UPDATE conteo_registros SET cantidad = ? WHERE id = ? AND sesion_id = ?`,
      [clampedQty, regId, sesionId],
    );

    const [[updated]]: any = await pool.query(
      `SELECT * FROM conteo_registros WHERE id = ? LIMIT 1`,
      [regId],
    );
    const { summary } = await fetchSessionRecordsAndSummary(sesionId);

    broadcastConteoEvent(sesionId, 'record_upserted', {
      action: 'updated',
      record: updated,
      summary,
    });

    return res.json({ ok: true, deleted: false, data: { record: updated, summary } });
  } catch (error: any) {
    console.error('[conteoController] actualizarRegistroConteo error:', error);
    return res.status(500).json({ ok: false, message: 'Error al actualizar el registro' });
  }
};

export const eliminarRegistroConteo = async (req: AuthRequest, res: Response) => {
  try {
    const sesionId = Number(req.params.id);
    const regId = Number(req.params.regId);
    if (!sesionId || !regId) {
      return res.status(400).json({ ok: false, message: 'Parámetros inválidos' });
    }

    const sesion = await fetchAuthorizedSession(sesionId, req, res);
    if (!sesion) return;
    if (sesion.estado !== 'abierta') {
      return res.status(409).json({ ok: false, message: 'La sesión está cerrada y no admite eliminaciones' });
    }

    await pool.query(`DELETE FROM conteo_registros WHERE id = ? AND sesion_id = ?`, [regId, sesionId]);
    const { summary } = await fetchSessionRecordsAndSummary(sesionId);
    broadcastConteoEvent(sesionId, 'record_deleted', { id: regId, summary });

    return res.json({ ok: true, data: { id: regId, summary } });
  } catch (error: any) {
    console.error('[conteoController] eliminarRegistroConteo error:', error);
    return res.status(500).json({ ok: false, message: 'Error al eliminar el registro' });
  }
};

export const limpiarRegistrosConteo = async (req: AuthRequest, res: Response) => {
  try {
    const sesionId = Number(req.params.id);
    if (!sesionId) {
      return res.status(400).json({ ok: false, message: 'ID de sesión inválido' });
    }

    const sesion = await fetchAuthorizedSession(sesionId, req, res);
    if (!sesion) return;
    if (sesion.estado !== 'abierta') {
      return res.status(409).json({ ok: false, message: 'Reabre la sesión antes de limpiar los conteos' });
    }

    await pool.query(`DELETE FROM conteo_registros WHERE sesion_id = ?`, [sesionId]);
    const summary = buildConteoSummary([]);
    broadcastConteoEvent(sesionId, 'session_cleared', { sesion_id: sesionId, summary });

    return res.json({ ok: true, message: 'Registros limpiados correctamente', data: { summary } });
  } catch (error: any) {
    console.error('[conteoController] limpiarRegistrosConteo error:', error);
    return res.status(500).json({ ok: false, message: 'Error al limpiar los registros' });
  }
};

export const actualizarSesionConteo = async (req: AuthRequest, res: Response) => {
  try {
    const sesionId = Number(req.params.id);
    if (!sesionId) {
      return res.status(400).json({ ok: false, message: 'ID de sesión inválido' });
    }

    const sesion = await fetchAuthorizedSession(sesionId, req, res);
    if (!sesion) return;

    const updates: string[] = [];
    const params: any[] = [];

    if (req.body?.nombre !== undefined) {
      const nextName = cleanConteoText(req.body.nombre, 160);
      if (!nextName) {
        return res.status(400).json({ ok: false, message: 'El nombre de la sesión no puede quedar vacío' });
      }
      updates.push('nombre = ?');
      params.push(nextName);
    }

    if (req.body?.lote_referencia !== undefined) {
      updates.push('lote_referencia = ?');
      params.push(cleanConteoText(req.body.lote_referencia, 100) || null);
    }

    if (req.body?.modo_conteo !== undefined) {
      updates.push('modo_conteo = ?');
      params.push(normalizeConteoMode(req.body.modo_conteo));
    }

    if (req.body?.estado !== undefined) {
      const nextEstado = req.body.estado === 'cerrada' ? 'cerrada' : 'abierta';
      updates.push('estado = ?');
      params.push(nextEstado);
      updates.push('closed_at = ?');
      params.push(nextEstado === 'cerrada' ? new Date() : null);
    }

    if (updates.length === 0) {
      return res.status(400).json({ ok: false, message: 'Sin cambios para aplicar' });
    }

    params.push(sesionId);
    await pool.query(`UPDATE conteo_sesiones SET ${updates.join(', ')} WHERE id = ?`, params);

    const updated = await fetchAuthorizedSession(sesionId, req, res);
    if (!updated) return;

    broadcastConteoEvent(sesionId, 'session_status', { sesion: updated });

    return res.json({
      ok: true,
      message: 'Sesión actualizada',
      data: updated,
    });
  } catch (error: any) {
    console.error('[conteoController] actualizarSesionConteo error:', error);
    return res.status(500).json({ ok: false, message: 'Error al actualizar la sesión' });
  }
};

export const eliminarSesionConteo = async (req: AuthRequest, res: Response) => {
  try {
    const sesionId = Number(req.params.id);
    if (!sesionId) {
      return res.status(400).json({ ok: false, message: 'ID de sesión inválido' });
    }

    const sesion = await fetchAuthorizedSession(sesionId, req, res);
    if (!sesion) return;

    await pool.query(`DELETE FROM conteo_sesiones WHERE id = ?`, [sesionId]);
    broadcastConteoEvent(sesionId, 'session_deleted', { sesion_id: sesionId });

    return res.json({ ok: true, message: 'Sesión eliminada correctamente' });
  } catch (error: any) {
    console.error('[conteoController] eliminarSesionConteo error:', error);
    return res.status(500).json({ ok: false, message: 'Error al eliminar la sesión' });
  }
};
