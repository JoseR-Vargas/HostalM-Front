import { useEffect, useState } from 'react';
import Modal, { ModalTitle } from './Modal';
import { Banner, Button } from './ui';
import { deleteCalculo, formatCalculoFecha } from '../lib/meterRecords';

/**
 * Confirmation of «Borrar» in `/admin/dashboard-calculator` (SPEC 18), shaped like `BorrarInquilinoModal` (SPEC 06).
 * - `calculo`: the reading to delete; `null` keeps the modal closed
 * - `onClose`: «Cancelar», the X or Escape; nothing is deleted
 * - `onDeleted(calculo)`: called after the API deleted the reading (the page closes the modal and drops the row)
 * The API message of a failed deletion stays inside the modal.
 */
export default function BorrarMedicionModal({ token, calculo, onClose, onDeleted }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  // Every opening starts without the error of a previous attempt.
  useEffect(() => {
    setError('');
  }, [calculo]);

  const handleConfirm = async () => {
    setPending(true);
    setError('');
    try {
      await deleteCalculo(token, calculo._id);
      onDeleted(calculo);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setPending(false);
    }
  };

  return (
    <Modal
      id="borrarMedicionModal"
      open={Boolean(calculo)}
      titleId="borrarMedicionModalTitle"
      title={<ModalTitle id="borrarMedicionModalTitle">Borrar medición</ModalTitle>}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="button" variant="primary" size="sm" processing={pending} disabled={pending} onClick={handleConfirm}>
            {pending ? 'Borrando…' : 'Borrar'}
          </Button>
        </>
      }
    >
      {calculo && (
        <p className="text-foreground">
          {`¿Borrar la medición de ${calculo.nombre} ${calculo.apellido} del ${formatCalculoFecha(calculo)}? Se borran también sus fotos. No se puede deshacer.`}
        </p>
      )}
      {error && (
        <Banner tone="error" role="alert" className="mt-4 p-3">
          {error}
        </Banner>
      )}
    </Modal>
  );
}
