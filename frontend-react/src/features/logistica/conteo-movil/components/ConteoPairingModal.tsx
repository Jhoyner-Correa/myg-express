import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Link2, QrCode, Smartphone } from 'lucide-react';
import { Modal } from '../../../../components/ui/Modal/Modal';
import { Button } from '../../../../components/ui/Button/Button';
import { buildConteoPairingUrl } from '../domain';
import type { StreamPresencePayload } from '../conteo.service';
import type { ConteoSession } from '../types';
import styles from '../ConteoMovil.module.css';

interface ConteoPairingModalProps {
  open: boolean;
  session: ConteoSession;
  presence: StreamPresencePayload;
  onClose: () => void;
  onSwitchToMobileMode: () => void;
}

export const ConteoPairingModal: React.FC<ConteoPairingModalProps> = ({
  open,
  session,
  presence,
  onClose,
  onSwitchToMobileMode,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);

  const pairingUrl = typeof window !== 'undefined'
    ? buildConteoPairingUrl(window.location.origin, session.codigo_sala)
    : '';

  useEffect(() => {
    if (!open || !pairingUrl) return;
    let active = true;
    QRCode.toDataURL(pairingUrl, {
      width: 210,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url: string) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => { active = false; };
  }, [open, pairingUrl]);

  const handleCopy = (val: string, kind: 'code' | 'link') => {
    navigator.clipboard?.writeText(val);
    setCopied(kind);
    setTimeout(() => setCopied(null), 1500);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Vincular Escáner Móvil en Vivo"
      description={`Sesión activa: ${session.nombre} (${session.codigo_sala})`}
      icon={<QrCode />}
      maxWidth={480}
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose}>
            Cerrar
          </Button>
          <Button
            variant="primary"
            size="sm"
            icon={<Smartphone size={14} />}
            onClick={() => {
              onClose();
              onSwitchToMobileMode();
            }}
          >
            Abrir Escáner Aquí
          </Button>
        </>
      }
    >
      <div className={styles.pairingModalBody}>
        <div className={`${styles.presenceBanner} ${presence.mobile > 0 ? styles.presenceBannerActive : ''}`}>
          <Smartphone size={15} />
          <span>
            {presence.mobile > 0
              ? `${presence.mobile} celular${presence.mobile > 1 ? 'es' : ''} conectado${presence.mobile > 1 ? 's' : ''} transmitiendo en vivo`
              : 'Esperando conexión desde teléfono móvil...'}
          </span>
        </div>

        <div className={styles.pairingModalQrCard}>
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={`QR para vincular sala ${session.codigo_sala}`}
              className={styles.pairingModalQrImg}
            />
          ) : (
            <div className={styles.qrFallbackBox}>Generando código QR...</div>
          )}
        </div>

        <div className={styles.pairingModalCodeBox}>
          <span>Código directo de sala</span>
          <strong>{session.codigo_sala}</strong>
        </div>

        <p className={styles.pairingModalSteps}>
          1. Abre la cámara de tu celular y escanea este QR (o entra a <strong>Conteo Móvil</strong> e ingresa el código).<br />
          2. Cada paquete leído se registrará en tiempo real en esta tabla para auditar y exportar a Excel.
        </p>

        <div className={styles.pairingActions}>
          <Button
            variant="secondary"
            size="sm"
            icon={copied === 'code' ? <Check size={14} /> : <Copy size={14} />}
            onClick={() => handleCopy(session.codigo_sala, 'code')}
          >
            {copied === 'code' ? 'Código copiado' : 'Copiar código'}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon={copied === 'link' ? <Check size={14} /> : <Link2 size={14} />}
            onClick={() => handleCopy(pairingUrl, 'link')}
          >
            {copied === 'link' ? 'Enlace copiado' : 'Copiar enlace móvil'}
          </Button>
        </div>
      </div>
    </Modal>
  );
};
