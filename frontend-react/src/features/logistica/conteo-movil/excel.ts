import type { ConteoRecord, ConteoSession } from './types';
import { formatDateShort, formatTimeShort } from './domain';

function sanitizeFilenamePart(value: string): string {
  return value
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60) || 'sesion';
}

export async function exportConteoToExcel(
  session: ConteoSession,
  records: readonly ConteoRecord[],
): Promise<void> {
  if (records.length === 0) {
    throw new Error('No hay registros para exportar');
  }

  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'MyG Express - Conteo Móvil';
  wb.created = new Date();

  const totalUnits = records.reduce((acc, r) => acc + (Number(r.cantidad) || 0), 0);

  const ws = wb.addWorksheet('Detalle_Conteo', {
    views: [{ state: 'frozen', ySplit: 5 }],
  });

  ws.mergeCells('A1:I1');
  const titleCell = ws.getCell('A1');
  titleCell.value = 'MYG EXPRESS — REPORTE CORPORATIVO DE CONTEO DE PAQUETES';
  titleCell.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(1).height = 28;

  ws.mergeCells('A2:I2');
  const metaCell = ws.getCell('A2');
  metaCell.value = `Sesión: ${session.nombre} (${session.codigo_sala}) · Sede: ${session.sede_nombre || 'General'} · Lote Ref: ${session.lote_referencia || 'N/A'}`;
  metaCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1E293B' } };
  metaCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
  ws.getRow(2).height = 20;

  ws.mergeCells('A3:I3');
  const subCell = ws.getCell('A3');
  subCell.value = `Generado: ${new Date().toLocaleString('es-PE')} · Códigos únicos: ${records.length} · Total unidades: ${totalUnits}`;
  subCell.font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: 'FF475569' } };
  ws.getRow(3).height = 18;

  const headerRow = ws.getRow(5);
  headerRow.values = [
    'Item',
    'Código / Guía',
    'Tipo Lectura',
    'Formato Detectado',
    'Cantidad',
    'Lote / Referencia',
    'Operador',
    'Fecha',
    'Hora',
  ];
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = { bottom: { style: 'medium', color: { argb: 'FF10924D' } } };
  });

  ws.autoFilter = 'A5:I5';

  records.forEach((rec, idx) => {
    const row = ws.addRow([
      idx + 1,
      rec.codigo,
      rec.metodo,
      rec.formato,
      Number(rec.cantidad) || 0,
      rec.lote,
      rec.operador,
      formatDateShort(rec.escaneado_at),
      formatTimeShort(rec.escaneado_at),
    ]);
    row.getCell(1).alignment = { horizontal: 'center' };
    row.getCell(2).font = { name: 'Calibri', bold: true, color: { argb: 'FF0F172A' } };
    row.getCell(3).alignment = { horizontal: 'center' };
    row.getCell(5).alignment = { horizontal: 'center' };
    row.getCell(5).font = { bold: true };
    row.getCell(8).alignment = { horizontal: 'center' };
    row.getCell(9).alignment = { horizontal: 'center' };

    if (rec.metodo === 'QR_RESPALDO') {
      row.getCell(3).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
      row.getCell(3).font = { bold: true, color: { argb: 'FF92400E' } };
    } else if (rec.metodo === 'BARRAS') {
      row.getCell(3).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDBEAFE' } };
      row.getCell(3).font = { bold: true, color: { argb: 'FF1E40AF' } };
    } else {
      row.getCell(3).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
      row.getCell(3).font = { bold: true, color: { argb: 'FF334155' } };
    }
  });

  const lastDataRow = 5 + records.length;
  const totalRow = ws.addRow([
    '',
    'TOTAL UNIDADES CONTABILIZADAS',
    '',
    '',
    { formula: `SUM(E6:E${lastDataRow})` },
    '',
    '',
    '',
    '',
  ]);
  totalRow.height = 22;
  totalRow.font = { bold: true, color: { argb: 'FF0F172A' } };
  totalRow.getCell(5).alignment = { horizontal: 'center' };
  totalRow.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEAF8F0' } };
    cell.border = { top: { style: 'thin', color: { argb: 'FF10924D' } } };
  });

  ws.columns = [
    { width: 8 },
    { width: 26 },
    { width: 16 },
    { width: 19 },
    { width: 12 },
    { width: 20 },
    { width: 20 },
    { width: 14 },
    { width: 12 },
  ];

  const wsSum = wb.addWorksheet('Resumen_Auditoria');
  wsSum.mergeCells('A1:B1');
  const sumTitle = wsSum.getCell('A1');
  sumTitle.value = 'RESUMEN DE AUDITORÍA — CONTEO MÓVIL';
  sumTitle.font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FFFFFFFF' } };
  sumTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
  sumTitle.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  wsSum.getRow(1).height = 26;

  wsSum.addRow(['Sesión', `${session.nombre} (${session.codigo_sala})`]);
  wsSum.addRow(['Sede', session.sede_nombre || 'General']);
  wsSum.addRow([]);

  const headerSum = wsSum.addRow(['Indicador Operativo', 'Valor']);
  headerSum.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerSum.eachCell((c) => {
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
  });

  const totalFormulaRow = lastDataRow + 1;
  wsSum.addRow(['Total unidades contabilizadas', { formula: `Detalle_Conteo!E${totalFormulaRow}` }]);
  wsSum.addRow(['Códigos únicos registrados', { formula: `COUNTA(Detalle_Conteo!B6:B${lastDataRow})` }]);
  wsSum.addRow(['Lecturas por Código de Barras', { formula: `SUMIF(Detalle_Conteo!C6:C${lastDataRow},"BARRAS",Detalle_Conteo!E6:E${lastDataRow})` }]);
  wsSum.addRow(['Lecturas por Respaldo QR', { formula: `SUMIF(Detalle_Conteo!C6:C${lastDataRow},"QR_RESPALDO",Detalle_Conteo!E6:E${lastDataRow})` }]);
  wsSum.addRow(['Ingresos Manuales', { formula: `SUMIF(Detalle_Conteo!C6:C${lastDataRow},"MANUAL",Detalle_Conteo!E6:E${lastDataRow})` }]);
  wsSum.addRow(['% Respaldo QR (Etiquetas borrosas)', { formula: 'IF(B6>0, B9/B6, 0)' }]);
  wsSum.getCell('B11').numFmt = '0.0%';

  wsSum.columns = [{ width: 38 }, { width: 22 }];

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  const datePart = new Date().toISOString().slice(0, 10);
  link.download = `Conteo_${sanitizeFilenamePart(session.codigo_sala)}_${sanitizeFilenamePart(session.nombre)}_${datePart}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
