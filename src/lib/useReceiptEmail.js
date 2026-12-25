import { useState } from 'react';
import { useAuth } from '../auth/useAuth';
import { sendReceiptEmail } from './receiptEmail';

export const EMAIL_SENDING_LABEL = 'Enviando correo...';
export const EMAIL_ERROR_MESSAGE = 'El PDF se descargó, pero no se pudo enviar el correo';

/**
 * Emails an already downloaded receipt PDF with the admin token.
 * `sending` is true while the request is in flight; `status` is `{ tone, message }` for the
 * result banner (or `null`). Failures are logged and never undo the download.
 */
export function useReceiptEmail() {
  const { token } = useAuth();
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState(null);

  const resetStatus = () => setStatus(null);

  const send = async ({ blob, filename, tipo, destinatarios, cliente, periodo, inquilinoId }) => {
    setSending(true);
    try {
      await sendReceiptEmail({ token, blob, filename, tipo, destinatarios, cliente, periodo, inquilinoId });
      setStatus({ tone: 'success', message: `Comprobante enviado a ${destinatarios.join(', ')}` });
    } catch (error) {
      console.error('Error enviando el comprobante por email:', error);
      setStatus({ tone: 'error', message: EMAIL_ERROR_MESSAGE });
    } finally {
      setSending(false);
    }
  };

  return { sending, status, send, resetStatus };
}
