import { useEffect, useRef, useState } from 'react';
import Modal, { ModalTitle } from './Modal';
import { Banner, Button } from './ui';
import {
  CONTRATO_TOO_BIG_MESSAGE,
  abrirContrato,
  contratoResumen,
  contratoTooBig,
  deleteContrato,
  descargarContrato,
  fetchContratoAdmin,
  inquilinoLabel,
  uploadContrato,
} from '../lib/inquilinos';

/**
 * «Contrato» of a current stay (SPEC 17), opened from `/admin/inquilinos`: upload, replace, view, download and
 * delete its PDF.
 * - `inquilino`: the stay (with `contrato: { tamano, subidoEn } | null`); `null` keeps the modal closed
 * - `onClose`: the X or Escape
 * - `onChanged`: called after an upload, a replacement or a deletion (the page reloads its list)
 */
export default function ContratoModal({ token, inquilino, onClose, onChanged }) {
  const [contrato, setContrato] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const fileInput = useRef(null);

  // Every opening starts from the stay's contract, without the state of a previous one.
  useEffect(() => {
    setContrato(inquilino?.contrato ?? null);
    setConfirming(false);
    setError('');
  }, [inquilino]);

  const run = async (action) => {
    setPending(true);
    setError('');
    try {
      await action();
    } catch (actionError) {
      setError(actionError.message);
    } finally {
      setPending(false);
    }
  };

  const handleFile = (event) => {
    const [file] = event.target.files ?? [];
    // The same file can be chosen again after an error.
    event.target.value = '';
    if (!file) return;
    if (contratoTooBig(file)) {
      setError(CONTRATO_TOO_BIG_MESSAGE);
      return;
    }
    run(async () => {
      const data = await uploadContrato(token, inquilino._id, file);
      setContrato(data.contrato);
      onChanged();
    });
  };

  const handleDelete = () => {
    setConfirming(false);
    run(async () => {
      await deleteContrato(token, inquilino._id);
      setContrato(null);
      onChanged();
    });
  };

  const loadBlob = () => fetchContratoAdmin(token, inquilino._id);
  // `abrirContrato` opens the tab before its first await, so it stays inside the click.
  const handleVer = () => {
    setError('');
    abrirContrato(loadBlob).catch((openError) => setError(openError.message));
  };
  const handleDescargar = () => run(() => descargarContrato(loadBlob, inquilino.dni));
  const pickFile = () => fileInput.current?.click();

  return (
    <Modal
      id="contratoModal"
      open={Boolean(inquilino)}
      titleId="contratoModalTitle"
      title={<ModalTitle id="contratoModalTitle">{inquilino ? `Contrato de ${inquilinoLabel(inquilino)}` : ''}</ModalTitle>}
      onClose={onClose}
    >
      <input ref={fileInput} type="file" accept="application/pdf" className="hidden" onChange={handleFile} />
      {inquilino && confirming && (
        <>
          <p className="mb-4 text-foreground">¿Borrar el contrato? El inquilino ya no lo va a poder ver.</p>
          <span className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setConfirming(false)}>
              Cancelar
            </Button>
            <Button type="button" variant="primary" size="sm" onClick={handleDelete}>
              Borrar
            </Button>
          </span>
        </>
      )}
      {inquilino && !confirming && !contrato && (
        <>
          <p className="mb-4 text-foreground">Todavía no cargaste el contrato.</p>
          <Button type="button" variant="primary" size="sm" processing={pending} disabled={pending} onClick={pickFile}>
            Subir PDF
          </Button>
        </>
      )}
      {inquilino && !confirming && contrato && (
        <>
          <p className="mb-4 font-semibold text-foreground">{contratoResumen(contrato)}</p>
          <span className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" size="sm" disabled={pending} onClick={handleVer}>
              Ver
            </Button>
            <Button type="button" variant="secondary" size="sm" disabled={pending} onClick={handleDescargar}>
              Descargar
            </Button>
            <Button type="button" variant="secondary" size="sm" processing={pending} disabled={pending} onClick={pickFile}>
              Reemplazar
            </Button>
            <Button type="button" variant="secondary" size="sm" disabled={pending} onClick={() => setConfirming(true)}>
              Borrar
            </Button>
          </span>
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
