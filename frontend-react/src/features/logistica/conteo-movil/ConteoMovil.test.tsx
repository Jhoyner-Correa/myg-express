import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ConteoMovil } from '../ConteoMovil';
import { conteoService } from './conteo.service';
import {
  buildConteoPairingUrl,
  classifyScanFormat,
  computeSummaryFromRecords,
  normalizeScannedPayload,
} from './domain';

vi.mock('../../../core/auth/authState', () => ({
  useAuth: () => ({
    user: {
      id: 1,
      nombre: 'Operador Conteo',
      usuario: 'operador_conteo',
      rol: 'SupervisorSede',
      sede_id: 1,
      permisos: ['conteo.ver', 'conteo.gestionar'],
    },
  }),
}));

vi.mock('qrcode', () => ({
  default: {
    toDataURL: vi.fn().mockResolvedValue('data:image/png;base64,MOCK_QR'),
  },
}));

vi.mock('./conteo.service', () => ({
  conteoService: {
    listSessions: vi.fn(),
    createSession: vi.fn(),
    joinByRoomCode: vi.fn(),
    getSessionDetail: vi.fn(),
    updateSession: vi.fn(),
    deleteSession: vi.fn(),
    registerScan: vi.fn(),
    syncScanBatch: vi.fn(),
    updateRecordQty: vi.fn(),
    setRecordQty: vi.fn(),
    deleteRecord: vi.fn(),
    clearSessionRecords: vi.fn(),
    subscribeToStream: vi.fn(() => () => {}),
  },
}));

describe('Conteo Móvil domain & console', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1280 });
  });

  it('normaliza códigos de URL, JSON y clasifica Barras vs QR', () => {
    expect(normalizeScannedPayload('https://app.example.com/pkg?guia=JPE990011')).toBe('JPE990011');
    expect(normalizeScannedPayload('{"codigo":"SAV-5544"}')).toBe('SAV-5544');
    expect(classifyScanFormat('QR_CODE')).toEqual({ metodo: 'QR_RESPALDO', formato: 'QR_CODE' });
    expect(classifyScanFormat('CODE_128')).toEqual({ metodo: 'BARRAS', formato: 'CODE_128' });
    expect(buildConteoPairingUrl('https://app.myg-express.com', 'cnt-4f9a')).toBe(
      'https://app.myg-express.com/logistica/conteo?room=CNT-4F9A&mode=mobile',
    );
    expect(
      computeSummaryFromRecords([
        {
          id: 1,
          sesion_id: 1,
          sede_id: 1,
          codigo: 'C1',
          metodo: 'BARRAS',
          formato: 'CODE_128',
          cantidad: 4,
          lote: 'GENERAL',
          operador: 'Op',
          usuario_id: 1,
          escaneado_at: '',
          created_at: '',
          updated_at: '',
        },
        {
          id: 2,
          sesion_id: 1,
          sede_id: 1,
          codigo: 'C2',
          metodo: 'QR_RESPALDO',
          formato: 'QR_CODE',
          cantidad: 1,
          lote: 'GENERAL',
          operador: 'Op',
          usuario_id: 1,
          escaneado_at: '',
          created_at: '',
          updated_at: '',
        },
      ]),
    ).toEqual({
      total_unidades: 5,
      codigos_unicos: 2,
      total_barras: 4,
      total_qr: 1,
      total_manual: 0,
      porcentaje_qr: 20,
    });
  });

  it('renderiza la consola PC con barra operativa, dock USB y modal QR', async () => {
    const sampleSession = {
      id: 15,
      codigo_sala: 'CNT-7K2P',
      sede_id: 1,
      sede_nombre: 'LA MERCED',
      usuario_id: 1,
      nombre: 'Recepción Mañana',
      lote_referencia: 'LOTE-AM',
      modo_conteo: 'acumular' as const,
      estado: 'abierta' as const,
      closed_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    vi.mocked(conteoService.listSessions).mockResolvedValueOnce([sampleSession]);
    vi.mocked(conteoService.getSessionDetail).mockResolvedValueOnce({
      sesion: sampleSession,
      records: [],
      summary: {
        total_unidades: 0,
        codigos_unicos: 0,
        total_barras: 0,
        total_qr: 0,
        total_manual: 0,
        porcentaje_qr: 0,
      },
    });

    render(
      <MemoryRouter>
        <ConteoMovil />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Conteo Móvil')).toBeInTheDocument();
      expect(screen.getByText('CNT-7K2P')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Vincular Celular/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Vincular Celular/i }));
    await waitFor(() => {
      expect(screen.getByAltText('QR para vincular sala CNT-7K2P')).toBeInTheDocument();
    });
    const pairingDialog = screen.getByRole('dialog');
    fireEvent.click(within(pairingDialog).getAllByRole('button', { name: 'Cerrar' })[0]!);

    vi.mocked(conteoService.registerScan).mockResolvedValueOnce({
      duplicate: false,
      action: 'created',
      record: {
        id: 201,
        sesion_id: 15,
        sede_id: 1,
        codigo: 'JPE0007788',
        metodo: 'BARRAS',
        formato: 'USB_BARCODE',
        cantidad: 1,
        lote: 'LOTE-AM',
        operador: 'Operador Conteo',
        usuario_id: 1,
        escaneado_at: new Date().toISOString(),
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      summary: {
        total_unidades: 1,
        codigos_unicos: 1,
        total_barras: 1,
        total_qr: 0,
        total_manual: 0,
        porcentaje_qr: 0,
      },
    });

    const input = screen.getByPlaceholderText(/Escanea con lector USB/i);
    fireEvent.change(input, { target: { value: 'JPE0007788' } });
    fireEvent.click(screen.getByRole('button', { name: 'Contar' }));

    await waitFor(() => {
      expect(conteoService.registerScan).toHaveBeenCalledWith(15, expect.objectContaining({
        codigo: 'JPE0007788',
        metodo: 'BARRAS',
      }));
      expect(screen.getByText('JPE0007788')).toBeInTheDocument();
    });
  });

  it('renderiza la terminal PDA móvil dedicada cuando viene ?room=CNT-XXXX', async () => {
    const sampleSession = {
      id: 22,
      codigo_sala: 'CNT-9M4R',
      sede_id: 1,
      sede_nombre: 'SATIPO',
      usuario_id: 1,
      nombre: 'Conteo Satipo',
      lote_referencia: null,
      modo_conteo: 'acumular' as const,
      estado: 'abierta' as const,
      closed_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    vi.mocked(conteoService.listSessions).mockResolvedValueOnce([sampleSession]);
    vi.mocked(conteoService.joinByRoomCode).mockResolvedValueOnce({
      sesion: sampleSession,
      records: [],
      summary: {
        total_unidades: 0,
        codigos_unicos: 0,
        total_barras: 0,
        total_qr: 0,
        total_manual: 0,
        porcentaje_qr: 0,
      },
    });

    render(
      <MemoryRouter initialEntries={['/logistica/conteo?room=CNT-9M4R&mode=mobile']}>
        <ConteoMovil />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(conteoService.joinByRoomCode).toHaveBeenCalledWith('CNT-9M4R');
      expect(screen.getByRole('button', { name: /Iniciar Escáner/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Escáner' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Conteo \(0\)/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Manual \/ Sala/i })).toBeInTheDocument();
    });
  });
});
