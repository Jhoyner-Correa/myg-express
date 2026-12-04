import { Router } from 'express';
import { verificarToken } from '../../../core/middlewares/authMiddleware';
import { requirePermission } from '../../../core/middlewares/permissionMiddleware';
import { PERMISSIONS } from '../../../core/constants/permissions';
import {
  actualizarRegistroConteo,
  actualizarSesionConteo,
  buscarSesionPorCodigo,
  crearSesionConteo,
  eliminarRegistroConteo,
  eliminarSesionConteo,
  limpiarRegistrosConteo,
  listarSesionesConteo,
  obtenerDetalleSesionConteo,
  registrarEscaneoConteo,
  registrarEscaneosLoteConteo,
  streamSesionConteo,
} from '../controllers/conteoController';

const router = Router();

router.use(verificarToken);
router.use(requirePermission(PERMISSIONS.CONTEO_VIEW));

router.get('/sesiones', listarSesionesConteo);
router.get('/sesiones/por-codigo/:codigo', buscarSesionPorCodigo);
router.get('/sesiones/:id', obtenerDetalleSesionConteo);
router.get('/sesiones/:id/stream', streamSesionConteo);

router.post('/sesiones', requirePermission(PERMISSIONS.CONTEO_MANAGE), crearSesionConteo);
router.patch('/sesiones/:id', requirePermission(PERMISSIONS.CONTEO_MANAGE), actualizarSesionConteo);
router.delete('/sesiones/:id', requirePermission(PERMISSIONS.CONTEO_MANAGE), eliminarSesionConteo);

router.post('/sesiones/:id/escanear', requirePermission(PERMISSIONS.CONTEO_MANAGE), registrarEscaneoConteo);
router.post('/sesiones/:id/escanear-lote', requirePermission(PERMISSIONS.CONTEO_MANAGE), registrarEscaneosLoteConteo);
router.post('/sesiones/:id/limpiar', requirePermission(PERMISSIONS.CONTEO_MANAGE), limpiarRegistrosConteo);
router.patch('/sesiones/:id/registros/:regId', requirePermission(PERMISSIONS.CONTEO_MANAGE), actualizarRegistroConteo);
router.delete('/sesiones/:id/registros/:regId', requirePermission(PERMISSIONS.CONTEO_MANAGE), eliminarRegistroConteo);

export default router;
