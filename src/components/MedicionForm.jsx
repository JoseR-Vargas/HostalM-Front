import { useEffect, useRef, useState } from 'react';
import CargaIdentity from './CargaIdentity';
import Modal, { ModalTitle } from './Modal';
import { Banner, Button, Field, Spinner, cls } from './ui';
import { validateMeterPhoto } from '../lib/files';
import { formatFecha } from '../lib/inquilinoCargas';
import {
  MEASUREMENT_FORMAT_ERROR,
  buildMeterCalculation,
  fetchAnterior,
  getConsumptionPreview,
  saveCalculationHistory,
  submitMeterCalculation,
  validateMeterForm,
} from '../lib/meterCalculations';
import { formatKwh, isValidMeasurementFormat, normalizeMeasurement, sanitizeMeasurementInput } from '../lib/measurement';

const EMPTY_READINGS = { medicionAnterior: '', medicionActual: '' };

// The identity is fixed (it comes from the stay): its checks never apply to what the tenant types.
const IDENTITY_FIELDS = ['nombre', 'apellido', 'dni', 'habitacion'];

// What is shown instead of the form when the stay already has this month's reading (SPEC 17).
const YA_CARGO_TENANT = 'Ya cargaste la medición de este mes.';
const YA_CARGO_ADMIN = 'Este inquilino ya tiene la medición de este mes.';
const ANTERIOR_ERROR = 'No se pudo cargar la medición anterior.';
const NOTICE_CLASS = 'mb-6 rounded-lg border-l-4 border-primary bg-band px-4 py-3 text-[0.95rem] text-foreground';

/** "Medición anterior: 2.45 (del 20/12/2026)", or "(corregida por el hostal el …)" after an admin correction. */
function anteriorLabel({ medicionAnterior, origen, fecha }) {
  const valor = `Medición anterior: ${medicionAnterior}`;
  if (!fecha) return valor;
  const dia = formatFecha(fecha);
  return origen === 'correccion' ? `${valor} (corregida por el hostal el ${dia})` : `${valor} (del ${dia})`;
}

const PHOTO_ERROR_STYLE = { display: 'block', color: '#e74c3c', fontSize: '0.9rem', marginTop: '0.5rem' };

function withoutKeys(object, keys) {
  return Object.fromEntries(Object.entries(object).filter(([key]) => !keys.includes(key)));
}

/**
 * One meter photo: camera/gallery buttons, a hidden file input and a preview.
 * The camera button turns on `capture="environment"` (rear camera); the gallery
 * button removes it.
 */
function PhotoUpload({ id, title, description, photo, error, onSelect }) {
  const inputRef = useRef(null);

  // The file input is uncontrolled: empty it when the photo is cleared (form reset).
  useEffect(() => {
    if (!photo && inputRef.current) inputRef.current.value = '';
  }, [photo]);

  const openPicker = (useCamera) => {
    const input = inputRef.current;
    if (useCamera) input.setAttribute('capture', 'environment');
    else input.removeAttribute('capture');
    input.click();
  };

  return (
    <div
      id={`${id}Group`}
      className={cls(
        'photo-upload-group rounded-xl border-2 bg-soft p-6 text-center transition-all duration-300 hover:bg-card',
        photo?.preview ? 'has-photo border-solid border-accent' : 'border-dashed border-border hover:border-primary',
        error && 'error',
      )}
    >
      <h4>{title}</h4>
      <p>{description}</p>
      <div className="mt-4 grid grid-cols-[1fr_1fr] gap-4 tablet:grid-cols-[1fr]">
        {[
          ['Tomar foto', true],
          ['Galería', false],
        ].map(([label, useCamera]) => (
          <Button
            key={label}
            variant="secondary"
            type="button"
            className="upload-btn"
            onClick={() => openPicker(useCamera)}
          >
            {label}
          </Button>
        ))}
      </div>
      <input
        type="file"
        id={id}
        name={id}
        accept="image/*"
        className="hidden"
        ref={inputRef}
        onChange={(event) => onSelect(event.target)}
      />
      <img
        id={`${id}Preview`}
        className="mt-4 max-h-[200px] max-w-full rounded-lg object-cover shadow-card"
        src={photo?.preview || undefined}
        alt=""
        style={{ display: photo?.preview ? 'block' : 'none' }}
      />
      {error && (
        <Banner tone="error" className="error-message p-3 leading-[1.3]" style={PHOTO_ERROR_STYLE}>
          {error}
        </Banner>
      )}
    </div>
  );
}

/**
 * Meter reading form shared by `/app/medidores` and the admin load in `/admin/inquilinos` (SPEC 08).
 * - `identity`: `{ nombre, apellido, dni, email, habitacion }` of the stay, shown fixed (see `cargaIdentity`)
 * - `token`: the tenant's, or the admin's together with `inquilinoId`
 * - `onUnauthorized`: called when the backend answers 401 (expired session); without it the error is shown
 *
 * The previous reading comes from the stay's chain (SPEC 17, GET /api/calculos-medidor/anterior): the first load
 * types the initial reading and its photo; the next ones show the stored reading as fixed text; once this month is
 * loaded a notice replaces the form.
 */
export default function MedicionForm({ identity, token, inquilinoId, onUnauthorized }) {
  // { status: 'loading' } | { status: 'error', detail } | { status: 'loaded', data }
  const [chain, setChain] = useState({ status: 'loading' });
  const [values, setValues] = useState(EMPTY_READINGS);
  const [errors, setErrors] = useState({});
  // { fotoAnterior: { file, preview }, fotoActual: { file, preview } }
  const [photos, setPhotos] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [resultKwh, setResultKwh] = useState(null);

  const anterior = chain.status === 'loaded' ? chain.data : null;
  const inicial = Boolean(anterior?.inicial);
  const consumption = getConsumptionPreview(inicial ? values.medicionAnterior : anterior?.medicionAnterior, values.medicionActual);
  const modalOpen = resultKwh !== null;
  const closeResult = () => setResultKwh(null);

  useEffect(() => {
    let active = true;
    setChain({ status: 'loading' });
    fetchAnterior(token, inquilinoId)
      .then((data) => active && setChain({ status: 'loaded', data }))
      .catch((requestError) => {
        if (!active) return;
        if (requestError.status === 401 && onUnauthorized) {
          onUnauthorized();
          return;
        }
        // A 4xx carries the backend reason (e.g. «La estadía ya terminó»).
        const clientError = requestError.status >= 400 && requestError.status < 500 && requestError.status !== 401;
        setChain({ status: 'error', detail: clientError ? requestError.message : '' });
      });
    return () => {
      active = false;
    };
  }, [token, inquilinoId, onUnauthorized]);

  // Block page scroll while the result dialog is open.
  useEffect(() => {
    if (!modalOpen) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [modalOpen]);

  const setError = (field, message) => setErrors((current) => ({ ...current, [field]: message }));
  const clearError = (field) => setErrors((current) => withoutKeys(current, [field]));

  const handleMeasurementChange = (event) => {
    const { name, value } = event.target;
    setValues((current) => ({ ...current, [name]: sanitizeMeasurementInput(value) }));
  };

  const handleMeasurementBlur = (event) => {
    const { name, value } = event.target;
    if (!value) {
      clearError(name);
    } else if (!isValidMeasurementFormat(value)) {
      setError(name, MEASUREMENT_FORMAT_ERROR);
    } else {
      setValues((current) => ({ ...current, [name]: normalizeMeasurement(value) }));
      clearError(name);
    }
  };

  const handlePhotoSelect = (field) => (input) => {
    const file = input.files[0];
    if (!file) return;

    const problem = validateMeterPhoto(file);
    if (problem) {
      window.alert(problem);
      input.value = '';
      return;
    }

    // Keep the previous preview visible until the new one is loaded.
    setPhotos((current) => ({ ...current, [field]: { file, preview: current[field]?.preview ?? null } }));
    const reader = new FileReader();
    reader.onload = () => {
      setPhotos((current) =>
        current[field]?.file === file ? { ...current, [field]: { file, preview: reader.result } } : current,
      );
      clearError(field);
    };
    reader.readAsDataURL(file);
  };

  const resetForm = () => {
    setValues(EMPTY_READINGS);
    setErrors({});
    setPhotos({});
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    // A chained load never sends a previous reading: the backend takes it from the stay.
    const formValues = { ...identity, ...values, ...(!inicial && { medicionAnterior: '' }) };
    const validationErrors = withoutKeys(
      validateMeterForm(formValues, {
        hasAnterior: Boolean(photos.fotoAnterior),
        hasActual: Boolean(photos.fotoActual),
        ...(!inicial && { anterior: anterior.medicionAnterior }),
      }),
      IDENTITY_FIELDS,
    );
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) return;

    setSubmitting(true);
    const calculation = buildMeterCalculation(formValues, {
      fotoAnterior: photos.fotoAnterior?.file,
      fotoActual: photos.fotoActual.file,
    });

    try {
      const { data: saved = {} } = await submitMeterCalculation(calculation, { token, inquilinoId });
      // The consumption and amount that count are the backend's (SPEC 17).
      saveCalculationHistory({ ...calculation, ...saved });
      setResultKwh(Number(saved.consumoCalculado) || 0);
      resetForm();
      setChain((current) => ({ ...current, data: { ...current.data, yaCargoEsteMes: true } }));
    } catch (serverError) {
      if (serverError.status === 401 && onUnauthorized) {
        onUnauthorized();
        return;
      }
      console.error('Error al comunicarse con el servidor:', serverError);
      window.alert(
        'No se pudo enviar la medición al servidor.\n\n' +
          'La lectura NO fue registrada. Podés intentar nuevamente cuando tengas conexión; ' +
          'los datos del formulario se conservaron.\n\n' +
          `Detalle: ${serverError.message || 'Error de conexión'}`,
      );
    } finally {
      setSubmitting(false);
    }
  };

  const measurement = (id, label, placeholder, help) => (
    <Field
      id={id}
      label={label}
      help={help}
      type="text"
      value={values[id]}
      error={Boolean(errors[id])}
      errorMessage={errors[id]}
      inputMode="decimal"
      placeholder={placeholder}
      unit="kWh"
      onChange={handleMeasurementChange}
      onBlur={handleMeasurementBlur}
    />
  );

  const photoUpload = (id, title, description) => (
    <PhotoUpload
      id={id}
      title={title}
      description={description}
      photo={photos[id]}
      error={errors[id]}
      onSelect={handlePhotoSelect(id)}
    />
  );

  let content;
  if (chain.status === 'loading') {
    content = (
      <div className="flex justify-center py-6">
        <Spinner />
      </div>
    );
  } else if (chain.status === 'error') {
    content = (
      <Banner tone="error" role="alert" className="mb-6 p-4">
        <p>{ANTERIOR_ERROR}</p>
        {chain.detail && <p>{chain.detail}</p>}
      </Banner>
    );
  } else if (anterior.yaCargoEsteMes) {
    content = (
      <p data-testid="medicion-notice" className={NOTICE_CLASS}>
        {inquilinoId ? YA_CARGO_ADMIN : YA_CARGO_TENANT}
      </p>
    );
  } else {
    content = (
      <form id="calculatorForm" onSubmit={handleSubmit}>
        <CargaIdentity identity={identity} />
        {inicial ? (
          measurement(
            'medicionAnterior',
            'Medición inicial *',
            'Ej: 003565.3 o 003565,3',
            'Es la lectura del medidor al empezar tu estadía. Se carga una sola vez.',
          )
        ) : (
          <p data-testid="medicion-anterior" className={NOTICE_CLASS}>
            {anteriorLabel(anterior)}
          </p>
        )}
        {measurement('medicionActual', 'Medición del mes actual *', 'Ej: 003625.2 o 003625,2')}

        <div
          id="calculationPreview"
          className={cls(
            'my-6 rounded-xl border-2 border-accent bg-card p-6 text-center',
            consumption === null ? 'hidden' : 'show animate-slide-in',
          )}
        >
          <h3>Consumo calculado:</h3>
          <div className="my-2 text-[2rem] font-bold text-primary" id="consumoCalculado">
            {formatKwh(consumption ?? 0)}
          </div>
        </div>

        <div className="my-6 grid gap-6">
          {inicial && photoUpload('fotoAnterior', 'Foto de la medición inicial *', 'Sube la foto de la medición inicial')}
          {photoUpload('fotoActual', 'Foto del medidor - Mes actual *', 'Sube la foto de la medición actual')}
        </div>

        <Button type="submit" id="submitBtn" disabled={submitting} processing={submitting}>
          {submitting ? 'Procesando...' : 'Enviar'}
        </Button>
      </form>
    );
  }

  return (
    <>
      {content}

      <Modal
        id="resultModal"
        open={modalOpen}
        titleId="resultModalTitle"
        title={<ModalTitle id="resultModalTitle">Datos enviados correctamente</ModalTitle>}
        onClose={closeResult}
        bodyClassName="text-center"
        footer={
          <Button variant="primary" size="sm" className="close-modal" onClick={closeResult}>
            Cerrar
          </Button>
        }
      >
        <p>Consumo calculado:</p>
        <div className="my-4 text-[2.5rem] font-extrabold text-primary" id="modalAmount">
          {formatKwh(resultKwh ?? 0)}
        </div>
        <p>
          <strong>Fecha tope de pago 05 de cada mes</strong>
        </p>
      </Modal>
    </>
  );
}
