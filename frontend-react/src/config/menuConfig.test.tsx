import { describe, expect, it } from 'vitest';
import { sidebarMenuConfig } from './menuConfig';

describe('sidebarMenuConfig', () => {
  it('organiza Recursos Humanos como un módulo con rutas únicas', () => {
    const rrhh = sidebarMenuConfig.find(item => item.title === 'Recursos Humanos');
    const paths = rrhh?.children?.map(item => item.path);

    expect(rrhh?.path).toBeUndefined();
    expect(paths).toEqual([
      '/rrhh/resumen',
      '/rrhh/personal',
      '/rrhh/asistencia',
      '/rrhh/solicitudes',
      '/rrhh/horarios',
      '/rrhh/pagos',
      '/rrhh/gps',
      '/rrhh/configuracion',
    ]);
    expect(new Set(paths).size).toBe(paths?.length);
  });

  it('protege GPS con su permiso especializado', () => {
    const rrhh = sidebarMenuConfig.find(item => item.title === 'Recursos Humanos');
    const gps = rrhh?.children?.find(item => item.path === '/rrhh/gps');

    expect(gps?.permission).toBe('gps.ver');
  });

  it('trata Rutas como una pantalla exacta para no marcar otros modulos logisticos', () => {
    const logistics = sidebarMenuConfig.find(item => item.title === 'WhatsApp Masivo');
    const routes = logistics?.children?.find(item => item.path === '/logistica');

    expect(routes?.exact).toBe(true);
  });

  it('separa pagos y configuracion de la consulta general de RRHH', () => {
    const rrhh = sidebarMenuConfig.find(item => item.title === 'Recursos Humanos');
    const payments = rrhh?.children?.find(item => item.path === '/rrhh/pagos');
    const configuration = rrhh?.children?.find(item => item.path === '/rrhh/configuracion');

    expect(payments?.permission).toBe('rrhh.pagos.ver');
    expect(configuration?.permission).toBe('rrhh.configurar');
  });

  it('no expone el módulo retirado de Gestión de entregas', () => {
    const serializedMenu = JSON.stringify(sidebarMenuConfig);

    expect(serializedMenu).not.toContain('/logistica/entregas');
    expect(serializedMenu).not.toContain('entregas.ver');
  });
  it('trata el panel central como una ruta exacta', () => {
    const admin = sidebarMenuConfig.find(item => item.path === '/admin');

    expect(admin?.exact).toBe(true);
  });

  it('protege Despachos Urbano con un permiso independiente', () => {
    const dispatches = sidebarMenuConfig.find(item => item.path === '/admin/despachos-urbano');

    expect(dispatches?.permission).toBe('urbano.despachos.ver');
  });

  it('protege Impresion con permisos propios', () => {
    const printing = sidebarMenuConfig.find(item => item.path === '/impresion');

    expect(printing?.permission).toBe('impresion.ver');
    expect(printing?.group).toBe('tools');
  });

  it('registra Auditoría Guías WYB bajo el grupo administrativo', () => {
    const audit = sidebarMenuConfig.find(item => item.path === '/admin/auditoria-guias');

    expect(audit?.title).toBe('Auditoría Guías WYB');
    expect(audit?.permission).toBe('urbano.despachos.ver');
    expect(audit?.group).toBe('administration');
  });

  it('registra J&T Express bajo herramientas con permiso propio', () => {
    const jnt = sidebarMenuConfig.find(item => item.path === '/logistica/jnt');

    expect(jnt?.title).toBe('J&T Express');
    expect(jnt?.permission).toBe('jnt.ver');
    expect(jnt?.group).toBe('tools');
  });

  it('registra Conteo Móvil bajo herramientas con permiso propio', () => {
    const conteo = sidebarMenuConfig.find(item => item.path === '/logistica/conteo');

    expect(conteo?.title).toBe('Conteo Móvil');
    expect(conteo?.permission).toBe('conteo.ver');
    expect(conteo?.group).toBe('tools');
  });
});
