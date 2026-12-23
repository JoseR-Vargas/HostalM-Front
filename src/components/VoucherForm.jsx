import { useEffect, useRef, useState } from 'react';
import CargaIdentity from './CargaIdentity';
import FileUpload from './FileUpload';
import { Banner, Button, Field, FormCard, FormRow } from './ui';
import { MAX_VOUCHERS_TOTAL_BYTES } from '../lib/constants';
import { getTotalSize, validateVoucherFiles } from '../lib/files';
import { buildVoucherFormData, sendVoucher, validateVoucherForm } from '../lib/vouchers';

const BANNER_SCROLL_DELAY_MS = 100;
const FILES_TOTAL_MESSAGE = 'Las imágenes superan 50 MB en total. Por favor, selecciona menos imágenes.';
const UPLOAD_LOAD_ERROR_MESSAGE = 'No se pudo cargar el selector de fotos. Recargá la página e intentá nuevamente.';
const SEND_ERROR_MESSAGE = 'No se pudo enviar el comprobante. Revisá tu conexión e intentá nuevamente.';

const EMPTY_FORM = { ref4: '', monto: '' };

/** Fields sent to the backend, in the order the form always used (identity first). */
function voucherData(identity, form) {
  return {
    nombre: identity.nombre.trim(),
    apellido: identity.apellido.trim(),
    dni: identity.dni.trim(),
    email: identity.email.trim(),
    ref4: form.ref4.trim(),
    hab: identity.habitacion.trim(),
    monto: form.monto.trim(),
  };
}

/** Message of a failed send: the backend reason for a rejected load (4xx), the generic one otherwise. */
function sendErrorMessage(error) {
  if (error.status >= 400 && error.status < 500 && error.serverMessage) return error.serverMessage;
  return SEND_ERROR_MESSAGE;
}

/**
 * Voucher form shared by `/app/vouchers` and the admin load in `/admin/inquilinos` (SPEC 08).
 * - `identity`: `{ nombre, apellido, dni, email, habitacion }` of the stay, shown fixed (see `cargaIdentity`)
 * - `token`: the tenant's, or the admin's together with `inquilinoId`
 * - `onUnauthorized`: called when the backend answers 401 (expired session)
 * - `card`: draws the form as a page card (false inside a modal)
 */
export default function VoucherForm({ identity, token, inquilinoId, onUnauthorized, card = true }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [banner, setBanner] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const uploadRef = useRef(null);
  const bannerRef = useRef(null);

  useEffect(() => {
    if (!banner) return undefined;
    const timer = setTimeout(() => {
      bannerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, BANNER_SCROLL_DELAY_MS);
    return () => clearTimeout(timer);
  }, [banner]);

  const showBanner = (type, text) => setBanner({ type, text });

  // Keep only what the field accepts while the user types.
  const handleRef4Change = (event) => {
    const digits = event.target.value.replace(/\D+/g, '').slice(0, 4);
    setForm((current) => ({ ...current, ref4: digits }));
  };

  const handleMontoChange = (event) => {
    const amount = event.target.value.replace(/[^\d.,]/g, '');
    setForm((current) => ({ ...current, monto: amount }));
  };

  // Called by the upload widget on every change with every file it holds (also the ones it refused by type).
  const handleFilesChange = (files) => {
    if (getTotalSize(files) > MAX_VOUCHERS_TOTAL_BYTES) {
      showBanner('error', FILES_TOTAL_MESSAGE);
      uploadRef.current?.clear();
    } else if (files.length > 0) {
      const [error] = validateVoucherFiles(files);
      if (error) showBanner('error', error);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    const data = voucherData(identity, form);
    const files = uploadRef.current?.getFiles() ?? [];
    const errors = validateVoucherForm(data, files);
    if (errors.length > 0) {
      showBanner('error', errors[0]);
      return;
    }

    setSubmitting(true);
    try {
      await sendVoucher(buildVoucherFormData(inquilinoId ? { ...data, inquilinoId } : data, files), { token });
      showBanner('success', '¡Voucher enviado correctamente!');
      setForm(EMPTY_FORM);
      uploadRef.current?.clear();
    } catch (error) {
      if (error.status === 401 && onUnauthorized) {
        onUnauthorized();
        return;
      }
      // Keep the form values and selected files so the user can retry.
      showBanner('error', sendErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  const Container = card ? FormCard : 'form';
  const containerProps = card ? { as: 'form' } : {};

  return (
    <Container {...containerProps} id="voucherForm" encType="multipart/form-data" noValidate onSubmit={handleSubmit}>
      <CargaIdentity identity={identity} />

      <FormRow>
        <Field
          id="ref4"
          label="Últimos 4 dígitos del comprobante*"
          type="text"
          required
          value={form.ref4}
          maxLength={4}
          pattern="\d{4}"
          inputMode="numeric"
          onChange={handleRef4Change}
        />
        <Field
          id="monto"
          label="Monto depositado (ARS)*"
          type="text"
          required
          value={form.monto}
          inputMode="decimal"
          placeholder="10.000"
          pattern="^\d{1,3}(\.\d{3})*(,\d{1,2})?$"
          title="Ingrese el monto con separador de miles. Ejemplo: 1.000, 10.000, 20.000"
          onChange={handleMontoChange}
          help="Ingrese el monto completo con separador de miles (punto). Ejemplo: 10.000, 15.000, 20.000"
        />
      </FormRow>

      <div className="form-group mb-8">
        <label id="fotosLabel" className="mb-[0.8rem] block text-[1.05rem] font-semibold text-ink">
          Fotos del comprobante (galería)*
        </label>
        <FileUpload
          ref={uploadRef}
          id="fotos"
          accept="image/*"
          labelledBy="fotosLabel"
          onFilesChange={handleFilesChange}
          onLoadError={() => showBanner('error', UPLOAD_LOAD_ERROR_MESSAGE)}
        />
      </div>

      <Button variant="submit" type="submit" id="submitBtn" disabled={submitting}>
        {submitting ? 'Procesando...' : 'Enviar Voucher'}
      </Button>

      {banner && (
        <Banner tone={banner.type} className="voucher-banner mt-6 px-6 py-4 text-center font-semibold" ref={bannerRef}>
          {banner.text}
        </Banner>
      )}
    </Container>
  );
}
