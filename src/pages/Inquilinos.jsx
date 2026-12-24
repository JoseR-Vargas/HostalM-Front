import { useCallback, useEffect, useRef, useState } from 'react';
import AdminHeader from '../components/AdminHeader';
import BorrarInquilinoModal from '../components/BorrarInquilinoModal';
import ContratoModal from '../components/ContratoModal';
import { DataTable, EmptyState, Td, Tr } from '../components/DataTable';
import Footer from '../components/Footer';
import MedicionForm from '../components/MedicionForm';
import Modal, { ModalTitle } from '../components/Modal';
import VoucherForm from '../components/VoucherForm';
import { Banner, Button, Field, PageSection, Spinner, cls } from '../components/ui';
import { useAuth } from '../auth/useAuth';
import {
  ESTADO_LABELS,
  VENCIMIENTO_ERROR,
  cargaIdentity,
  correccionPayload,
  corregirLecturaAnterior,
  createInquilinoAdmin,
  fechaInput,
  fetchInquilinos,
  formatFecha,
  inquilinoLabel,
  liberarInquilino,
  resetInquilinoPassword,
  unidadesLibres,
  updateInquilino,
  validateCorreccion,
  validateInquilino,
  vencimientoTexto,
} from '../lib/inquilinos';
import { sanitizeMeasurementInput } from '../lib/measurement';
import { getDefaultReceiptDate as today } from '../lib/receipts';
import { fetchSedes, unidadLabel } from '../lib/sedes';

const FILTROS = [
  { value: '', label: 'Todos' },
  { value: 'pendiente', label: 'Pendientes' },
  { value: 'confirmado', label: 'Confirmados' },
];

const COLUMNS = [
  'Nombre',
  'DNI',
  'Correo',
  'Sede',
  'Unidad',
  'Fecha de registro',
  'Vencimiento del contrato',
  'Estado',
  'Cuenta',
  'Acciones',
];

const MODAL_TITLES = {
  'inquilino:create': 'Agregar inquilino',
  'inquilino:edit': 'Editar inquilino',
  asignar: 'Asignar unidad',
  descartar: 'Descartar inquilino',
  reset: 'Resetear contraseña',
  corregir: 'Corregir lectura anterior',
};

const SUBMIT_LABELS = { inquilino: 'Guardar', asignar: 'Asignar', descartar: 'Descartar', reset: 'Resetear' };

const BADGE = 'rounded-full px-2.5 py-0.5 text-xs font-semibold';
const ESTADO_BADGES = {
  pendiente: `${BADGE} bg-[#fefcbf] text-[#744210]`,
  confirmado: `${BADGE} bg-[#c6f6d5] text-[#22543d]`,
};

const FILTER_BUTTON = 'rounded-full border px-4 py-2 text-sm font-medium transition-colors cursor-pointer font-sans';
const FILTER_ON = 'border-primary bg-primary text-white';
const FILTER_OFF = 'border-border bg-white text-primary hover:bg-band';

// [field, id, label, input type] of the person fields of the tenant form.
const PERSON_FIELDS = [
  ['nombre', 'inquilinoNombre', 'Nombre', 'text'],
  ['apellido', 'inquilinoApellido', 'Apellido', 'text'],
  ['dni', 'inquilinoDni', 'DNI', 'text'],
  ['email', 'inquilinoEmail', 'Correo', 'email'],
  ['email2', 'inquilinoEmail2', 'Segundo correo (opcional)', 'email'],
];

const isPending = (inquilino) => inquilino.estado === 'pendiente';
const isConfirmed = (inquilino) => inquilino.estado === 'confirmado' && Boolean(inquilino.unidad);

// Loads the admin makes for a confirmed tenant (SPEC 08): same forms as the tenant app, sent with `inquilinoId`.
const CARGA_TITLES = { medicion: 'Cargar medición', voucher: 'Cargar voucher' };

const emptyInquilinoForm = (sedes) => {
  const activas = sedes.filter((sede) => sede.activa !== false);
  return {
    nombre: '',
    apellido: '',
    dni: '',
    email: '',
    email2: '',
    sedeId: activas.length === 1 ? activas[0]._id : '',
    unidadId: '',
    fechaEntrada: today(),
  };
};

const inquilinoForm = (inquilino) => ({
  nombre: inquilino.nombre,
  apellido: inquilino.apellido,
  dni: inquilino.dni,
  email: inquilino.email,
  email2: inquilino.email2 ?? '',
  sedeId: inquilino.sede?._id ?? '',
  unidadId: inquilino.unidad?._id ?? '',
  fechaEntrada: fechaInput(inquilino.fechaEntrada),
  fechaVencimientoContrato: fechaInput(inquilino.fechaVencimientoContrato),
});

/** Sede and unit can be chosen when adding a tenant and while it is pending (SPEC 05). */
const canChoosePlace = (modal) => modal.mode === 'create' || isPending(modal.inquilino);

function validateInquilinoForm(values, modal) {
  const errors = validateInquilino(values);
  if (errors.fechaEntrada) errors.fechaEntrada = 'Ingresá la fecha de registro';
  if (canChoosePlace(modal) && !values.sedeId) errors.sedeId = 'Elegí la sede';
  return errors;
}

/** Body of POST /api/inquilinos and PATCH /api/inquilinos/:id. A confirmed tenant keeps its sede and unit. */
function inquilinoPayload(values, modal) {
  const trimmed = Object.fromEntries(
    ['nombre', 'apellido', 'dni', 'email', 'email2'].map((field) => [field, String(values[field] ?? '').trim()]),
  );
  const payload = { ...trimmed, fechaEntrada: values.fechaEntrada };
  // The contract expiry (SPEC 17) is edited only on an existing stay; empty clears it.
  if (modal.mode === 'edit') payload.fechaVencimientoContrato = values.fechaVencimientoContrato || null;
  if (!canChoosePlace(modal)) return payload;
  return { ...payload, sedeId: values.sedeId, ...(values.unidadId && { unidadId: values.unidadId }) };
}

/** `/admin/inquilinos` (SPEC 05): current tenants, with their registrations to confirm. */
export default function Inquilinos() {
  const { token } = useAuth();
  const [filtro, setFiltro] = useState('');
  const [inquilinos, setInquilinos] = useState([]);
  const [sedes, setSedes] = useState([]);
  const [status, setStatus] = useState('loading'); // loading | error | loaded
  const [loadError, setLoadError] = useState('');

  // modal: { kind: 'inquilino' | 'asignar' | 'descartar' | 'reset' | 'corregir', mode?: 'create' | 'edit', inquilino? }
  const [modal, setModal] = useState(null);
  const [values, setValues] = useState({});
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [saving, setSaving] = useState(false);
  const [passwordTemporal, setPasswordTemporal] = useState('');
  // «Borrar» (SPEC 06) has its own confirmation modal.
  const [borrando, setBorrando] = useState(null);
  const [notice, setNotice] = useState('');
  // «Cargar medición» / «Cargar voucher» (SPEC 08): { kind: 'medicion' | 'voucher', inquilino }
  const [carga, setCarga] = useState(null);
  // «Contrato» (SPEC 17): the stay whose PDF is managed.
  const [contratoDe, setContratoDe] = useState(null);

  // Only the latest load is shown when the filter changes quickly.
  const loadId = useRef(0);
  const load = useCallback(async () => {
    const id = ++loadId.current;
    try {
      const [lista, todasLasSedes] = await Promise.all([fetchInquilinos(token, filtro), fetchSedes(token)]);
      if (id !== loadId.current) return;
      setInquilinos(Array.isArray(lista) ? lista : []);
      setSedes(Array.isArray(todasLasSedes) ? todasLasSedes : []);
      setStatus('loaded');
    } catch (error) {
      if (id !== loadId.current) return;
      setLoadError(error.message);
      setStatus('error');
    }
  }, [token, filtro]);

  useEffect(() => {
    load();
  }, [load]);

  const openModal = (next, initialValues = {}) => {
    setNotice('');
    setModal(next);
    setValues(initialValues);
    setErrors({});
    setServerError('');
    setPasswordTemporal('');
  };
  const closeModal = () => {
    setModal(null);
    setPasswordTemporal('');
  };

  const openCarga = (kind, inquilino) => {
    setNotice('');
    setCarga({ kind, inquilino });
  };

  const openContrato = (inquilino) => {
    setNotice('');
    setContratoDe(inquilino);
  };

  const openBorrar = (inquilino) => {
    setNotice('');
    setBorrando(inquilino);
  };
  const handleBorrado = async () => {
    setBorrando(null);
    setNotice('Inquilino borrado');
    await load();
  };

  const handleChange = (field) => (event) => {
    const { value } = event.target;
    // A unit belongs to one sede: changing the sede clears the chosen unit.
    setValues((previous) => ({ ...previous, [field]: value, ...(field === 'sedeId' && { unidadId: '' }) }));
  };

  const validators = {
    inquilino: (form) => validateInquilinoForm(form, modal),
    asignar: (form) => (form.unidadId ? {} : { unidadId: 'Elegí la unidad' }),
    descartar: () => ({}),
    reset: () => ({}),
    corregir: validateCorreccion,
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const fieldErrors = validators[modal.kind](values);
    setErrors(fieldErrors);
    if (Object.keys(fieldErrors).length) return;

    setSaving(true);
    setServerError('');
    try {
      if (modal.kind === 'reset') {
        const { passwordTemporal: password } = await resetInquilinoPassword(token, modal.inquilino._id);
        setPasswordTemporal(password);
        return;
      }
      if (modal.kind === 'corregir') {
        // SPEC 17: the next meter load of the stay uses this value as its previous reading.
        const { lecturaCorregida } = await corregirLecturaAnterior(token, modal.inquilino._id, correccionPayload(values));
        setModal(null);
        setNotice(`La próxima medición va a usar ${lecturaCorregida.valor} como anterior.`);
        return;
      }
      if (modal.kind === 'inquilino' && modal.mode === 'create') await createInquilinoAdmin(token, inquilinoPayload(values, modal));
      if (modal.kind === 'inquilino' && modal.mode === 'edit') {
        await updateInquilino(token, modal.inquilino._id, inquilinoPayload(values, modal));
      }
      if (modal.kind === 'asignar') await updateInquilino(token, modal.inquilino._id, { unidadId: values.unidadId });
      if (modal.kind === 'descartar') await liberarInquilino(token, modal.inquilino._id, { fechaSalida: today() });
      setModal(null);
      await load();
    } catch (error) {
      // The expiry rule (SPEC 17) is shown under its field.
      if (modal.kind === 'inquilino' && error.message === VENCIMIENTO_ERROR) setErrors({ fechaVencimientoContrato: error.message });
      else setServerError(error.message);
    } finally {
      setSaving(false);
    }
  };

  const sedeOptions = sedes.filter((sede) => sede.activa !== false || sede._id === values.sedeId);
  const unidadOptions =
    modal?.kind === 'inquilino' && !canChoosePlace(modal)
      ? [modal.inquilino.unidad].filter(Boolean)
      : unidadesLibres(sedes, values.sedeId);
  const asignables = modal?.kind === 'asignar' ? unidadesLibres(sedes, modal.inquilino.sede?._id) : [];

  const modalKey = modal?.kind === 'inquilino' ? `inquilino:${modal.mode}` : modal?.kind;
  const showResult = modal?.kind === 'reset' && passwordTemporal;
  const label = modal?.inquilino ? inquilinoLabel(modal.inquilino) : '';

  return (
    <>
      <AdminHeader />

      <PageSection title="Inquilinos" subtitle="Confirmá los registros, cargá inquilinos y asigná sus unidades">
        <div className="flex w-full max-w-[1100px] flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div role="group" aria-label="Filtrar por estado" className="flex flex-wrap gap-2">
              {FILTROS.map(({ value, label: filtroLabel }) => (
                <button
                  key={filtroLabel}
                  type="button"
                  aria-pressed={filtro === value}
                  className={cls(FILTER_BUTTON, filtro === value ? FILTER_ON : FILTER_OFF)}
                  onClick={() => setFiltro(value)}
                >
                  {filtroLabel}
                </button>
              ))}
            </div>
            <Button type="button" variant="primary" id="btnAgregarInquilino" onClick={() => openModal({ kind: 'inquilino', mode: 'create' }, emptyInquilinoForm(sedes))}>
              Agregar inquilino
            </Button>
          </div>

          {notice && (
            <Banner tone="success" className="p-4">
              {notice}
            </Banner>
          )}
          {status === 'loading' && <Spinner />}
          {status === 'error' && (
            <Banner tone="error" role="alert" className="p-4">
              {loadError}
            </Banner>
          )}
          {status === 'loaded' && inquilinos.length === 0 && <EmptyState>No hay inquilinos para mostrar</EmptyState>}
          {status === 'loaded' && inquilinos.length > 0 && (
            <DataTable containerId="inquilinosTableContainer" id="inquilinosTable" columns={COLUMNS}>
              {inquilinos.map((inquilino) => {
                const nombre = inquilinoLabel(inquilino);
                return (
                  <Tr key={inquilino._id}>
                    <Td label="Nombre">{nombre}</Td>
                    <Td label="DNI">{inquilino.dni}</Td>
                    <Td label="Correo">{inquilino.email}</Td>
                    <Td label="Sede">{inquilino.sede?.nombre ?? 'Sin sede'}</Td>
                    <Td label="Unidad">{inquilino.unidad ? unidadLabel(inquilino.unidad) : 'Sin unidad'}</Td>
                    <Td label="Fecha de registro">{formatFecha(inquilino.fechaEntrada)}</Td>
                    <Td label="Vencimiento del contrato">{vencimientoTexto(inquilino.fechaVencimientoContrato)}</Td>
                    <Td label="Estado">
                      <span className={ESTADO_BADGES[inquilino.estado] ?? BADGE}>{ESTADO_LABELS[inquilino.estado] ?? inquilino.estado}</span>
                    </Td>
                    <Td label="Cuenta">{inquilino.tieneCuenta ? 'Tiene cuenta' : 'Sin cuenta'}</Td>
                    <Td label="Acciones" wrap>
                      <span className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          aria-label={`Editar ${nombre}`}
                          onClick={() => openModal({ kind: 'inquilino', mode: 'edit', inquilino }, inquilinoForm(inquilino))}
                        >
                          Editar
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          aria-label={`Contrato de ${nombre}`}
                          onClick={() => openContrato(inquilino)}
                        >
                          Contrato
                        </Button>
                        {isConfirmed(inquilino) &&
                          Object.entries(CARGA_TITLES).map(([kind, cargaTitle]) => (
                            <Button
                              key={kind}
                              type="button"
                              variant="secondary"
                              size="sm"
                              aria-label={`${cargaTitle} de ${nombre}`}
                              onClick={() => openCarga(kind, inquilino)}
                            >
                              {cargaTitle}
                            </Button>
                          ))}
                        {isConfirmed(inquilino) && (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            aria-label={`Corregir lectura anterior de ${nombre}`}
                            onClick={() => openModal({ kind: 'corregir', inquilino }, { valor: '', motivo: '' })}
                          >
                            Corregir lectura anterior
                          </Button>
                        )}
                        {isPending(inquilino) && (
                          <>
                            <Button
                              type="button"
                              variant="primary"
                              size="sm"
                              aria-label={`Asignar unidad a ${nombre}`}
                              onClick={() => openModal({ kind: 'asignar', inquilino }, { unidadId: '' })}
                            >
                              Asignar unidad
                            </Button>
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              aria-label={`Descartar ${nombre}`}
                              onClick={() => openModal({ kind: 'descartar', inquilino })}
                            >
                              Descartar
                            </Button>
                          </>
                        )}
                        {inquilino.tieneCuenta && (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            aria-label={`Resetear contraseña de ${nombre}`}
                            onClick={() => openModal({ kind: 'reset', inquilino })}
                          >
                            Resetear contraseña
                          </Button>
                        )}
                        <Button type="button" variant="secondary" size="sm" aria-label={`Borrar ${nombre}`} onClick={() => openBorrar(inquilino)}>
                          Borrar
                        </Button>
                      </span>
                    </Td>
                  </Tr>
                );
              })}
            </DataTable>
          )}
        </div>
      </PageSection>

      <Modal
        id="inquilinosModal"
        open={Boolean(modal)}
        titleId="inquilinosModalTitle"
        title={<ModalTitle id="inquilinosModalTitle">{MODAL_TITLES[modalKey] ?? ''}</ModalTitle>}
        onClose={closeModal}
        footer={
          showResult ? (
            <Button type="button" variant="primary" size="sm" onClick={closeModal}>
              Cerrar
            </Button>
          ) : (
            <>
              <Button type="button" variant="secondary" size="sm" onClick={closeModal}>
                Cancelar
              </Button>
              <Button
                type="submit"
                form="inquilinosForm"
                variant="primary"
                size="sm"
                processing={saving}
                disabled={modal?.kind === 'asignar' && asignables.length === 0}
              >
                {SUBMIT_LABELS[modal?.kind] ?? 'Guardar'}
              </Button>
            </>
          )
        }
      >
        <form id="inquilinosForm" noValidate onSubmit={handleSubmit}>
          {modal?.kind === 'inquilino' && (
            <>
              {PERSON_FIELDS.map(([name, id, fieldLabel, inputType]) => (
                <Field
                  key={id}
                  id={id}
                  label={fieldLabel}
                  type={inputType}
                  value={values[name] ?? ''}
                  onChange={handleChange(name)}
                  error={Boolean(errors[name])}
                  errorMessage={errors[name]}
                />
              ))}
              <Field
                id="inquilinoSede"
                label="Sede"
                as="select"
                value={values.sedeId ?? ''}
                onChange={handleChange('sedeId')}
                disabled={!canChoosePlace(modal)}
                error={Boolean(errors.sedeId)}
                errorMessage={errors.sedeId}
              >
                <option value="">Elegí la sede</option>
                {sedeOptions.map((sede) => (
                  <option key={sede._id} value={sede._id}>
                    {sede.nombre}
                  </option>
                ))}
              </Field>
              <Field
                id="inquilinoUnidad"
                label="Unidad (opcional)"
                as="select"
                value={values.unidadId ?? ''}
                onChange={handleChange('unidadId')}
                disabled={!canChoosePlace(modal) || !values.sedeId}
                help={canChoosePlace(modal) ? 'Sin unidad, el inquilino queda pendiente.' : 'Un inquilino confirmado no cambia de unidad.'}
              >
                <option value="">Sin unidad</option>
                {unidadOptions.map((unidad) => (
                  <option key={unidad._id} value={unidad._id}>
                    {unidadLabel(unidad)}
                  </option>
                ))}
              </Field>
              <Field
                id="inquilinoFechaEntrada"
                label="Fecha de registro"
                type="date"
                value={values.fechaEntrada ?? ''}
                onChange={handleChange('fechaEntrada')}
                error={Boolean(errors.fechaEntrada)}
                errorMessage={errors.fechaEntrada}
              />
              {modal.mode === 'edit' && (
                <Field
                  id="inquilinoVencimientoContrato"
                  label="Vencimiento del contrato (opcional)"
                  type="date"
                  value={values.fechaVencimientoContrato ?? ''}
                  onChange={handleChange('fechaVencimientoContrato')}
                  error={Boolean(errors.fechaVencimientoContrato)}
                  errorMessage={errors.fechaVencimientoContrato}
                />
              )}
            </>
          )}
          {modal?.kind === 'asignar' &&
            (asignables.length === 0 ? (
              <p className="text-foreground">No hay unidades libres en su sede.</p>
            ) : (
              <>
                <p className="mb-4 text-foreground">Al asignarle una unidad, {label} queda confirmado.</p>
                <Field
                  id="asignarUnidad"
                  label="Unidad"
                  as="select"
                  value={values.unidadId ?? ''}
                  onChange={handleChange('unidadId')}
                  error={Boolean(errors.unidadId)}
                  errorMessage={errors.unidadId}
                >
                  <option value="">Elegí la unidad</option>
                  {asignables.map((unidad) => (
                    <option key={unidad._id} value={unidad._id}>
                      {unidadLabel(unidad)}
                    </option>
                  ))}
                </Field>
              </>
            ))}
          {modal?.kind === 'descartar' && (
            <p className="text-foreground">
              {label} sale de la lista. Su registro queda cerrado con la fecha de hoy, como al liberar una unidad.
            </p>
          )}
          {modal?.kind === 'reset' &&
            (showResult ? (
              <p className="rounded-lg bg-band p-4 text-[1.05rem] font-semibold break-all text-foreground select-all">
                {`Contraseña temporal: ${passwordTemporal}. Copiala ahora; no se vuelve a mostrar.`}
              </p>
            ) : (
              <p className="text-foreground">
                Se genera una contraseña temporal para {label}. La contraseña anterior deja de funcionar.
              </p>
            ))}
          {modal?.kind === 'corregir' && (
            <>
              <p className="mb-4 font-semibold text-foreground">{`${label} · ${unidadLabel(modal.inquilino.unidad)}`}</p>
              <Field
                id="correccionValor"
                label="Lectura anterior *"
                type="text"
                inputMode="decimal"
                unit="kWh"
                value={values.valor ?? ''}
                onChange={(event) => setValues((previous) => ({ ...previous, valor: sanitizeMeasurementInput(event.target.value) }))}
                error={Boolean(errors.valor)}
                errorMessage={errors.valor}
              />
              <Field
                id="correccionMotivo"
                label="Motivo *"
                type="text"
                value={values.motivo ?? ''}
                onChange={handleChange('motivo')}
                error={Boolean(errors.motivo)}
                errorMessage={errors.motivo}
              />
            </>
          )}
          {serverError && (
            <Banner tone="error" role="alert" className="mt-4 p-3">
              {serverError}
            </Banner>
          )}
        </form>
      </Modal>

      <Modal
        id="cargaModal"
        open={Boolean(carga)}
        size="wide"
        titleId="cargaModalTitle"
        title={<ModalTitle id="cargaModalTitle">{carga ? CARGA_TITLES[carga.kind] : ''}</ModalTitle>}
        onClose={() => setCarga(null)}
        closeClassName="carga-close"
      >
        {carga && (
          <>
            <p className="mb-4 font-semibold text-foreground">
              {`${inquilinoLabel(carga.inquilino)} · ${unidadLabel(carga.inquilino.unidad)}`}
            </p>
            {carga.kind === 'medicion' ? (
              <MedicionForm identity={cargaIdentity(carga.inquilino)} token={token} inquilinoId={carga.inquilino._id} />
            ) : (
              <VoucherForm identity={cargaIdentity(carga.inquilino)} token={token} inquilinoId={carga.inquilino._id} card={false} />
            )}
          </>
        )}
      </Modal>

      <ContratoModal token={token} inquilino={contratoDe} onClose={() => setContratoDe(null)} onChanged={load} />

      <BorrarInquilinoModal token={token} inquilino={borrando} onClose={() => setBorrando(null)} onDeleted={handleBorrado} />

      <Footer />
    </>
  );
}
