import { useEffect, useState } from 'react';
import Modal, { ModalTitle } from './Modal';
import { Banner, Button } from './ui';
import { borrarInquilino, inquilinoLabel } from '../lib/inquilinos';

/**
 * Confirmation of «Borrar» (SPEC 06), shared by `/admin/inquilinos` and `/admin/sedes`.
 * - `inquilino`: the current stay to delete; `null` keeps the modal closed
 * - `onClose`: «Cancelar», the X or Escape; nothing is deleted
 * - `onDeleted`: called after the API deleted the tenant (the page closes the modal and reloads)
 * The API message of a failed deletion stays inside the modal.
 */
export default function BorrarInquilinoModal({ token, inquilino, onClose, onDeleted }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  // Every opening starts without the error of a previous attempt.
  useEffect(() => {
    setError('');
  }, [inquilino]);

  const handleConfirm = async () => {
    setPending(true);
    setError('');
    try {
      await borrarInquilino(token, inquilino._id);
      onDeleted();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setPending(false);
    }
  };

  return (
    <Modal
      id="borrarInquilinoModal"
      open={Boolean(inquilino)}
      titleId="borrarInquilinoModalTitle"
      title={<ModalTitle id="borrarInquilinoModalTitle">Borrar inquilino</ModalTitle>}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="button" variant="primary" size="sm" processing={pending} disabled={pending} onClick={handleConfirm}>
            Borrar definitivamente
          </Button>
        </>
      }
    >
      {inquilino && (
        <>
          <p className="mb-2 font-semibold text-foreground">{`${inquilinoLabel(inquilino)} (DNI ${inquilino.dni})`}</p>
          <p className="text-foreground">Se borran sus estadías y su cuenta. No se puede deshacer.</p>
        </>
      )}
      {error && (
        <Banner tone="error" role="alert" className="mt-4 p-3">
          {error}
        </Banner>
      )}
    </Modal>
  );
}
