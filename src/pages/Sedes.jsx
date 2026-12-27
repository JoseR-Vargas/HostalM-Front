import { useCallback, useEffect, useMemo, useState } from 'react';
import ActionMenu from '../components/ActionMenu';
import AdminHeader from '../components/AdminHeader';
import BorrarInquilinoModal from '../components/BorrarInquilinoModal';
import Footer from '../components/Footer';
import Modal, { ModalTitle } from '../components/Modal';
import SelectField from '../components/SelectField';
import { Banner, Button, Field, PageSection, Spinner } from '../components/ui';
import { useAuth } from '../auth/useAuth';
import {
  TIPOS_UNIDAD,
  createSede,
  createUnidad,
  fetchSedes,
  unidadLabel,
  updateSede,
  updateUnidad,
  validateSede,
  validateUnidad,
  visibleSedes,
} from '../lib/sedes';
import {
  createInquilino,
  fechaInput,
  inquilinoLabel,
  liberarInquilino,
  updateInquilino,
  validateInquilino,
  validateLiberar,
} from '../lib/inquilinos';
import { getDefaultReceiptDate as today } from '../lib/receipts';

const MODAL_TITLES = {
  'sede:create': 'Nueva sede',
  'sede:edit': 'Editar sede',
  'unidad:create': 'Nueva unidad',
  'unidad:edit': 'Editar unidad',
  'inquilino:create': 'Cargar inquilino',
  'inquilino:edit': 'Editar inquilino',
  'liberar:create': 'Liberar unidad',
};

const CARD = 'w-full rounded-xl border border-border bg-card p-6 shadow-card';
const BADGE = 'rounded-full px-2 py-0.5 text-xs font-semibold';
const BADGE_PRINCIPAL = `${BADGE} bg-primary text-white`;
const BADGE_INACTIVA = `${BADGE} bg-[#fed7d7] text-[#c53030]`;

const EMPTY_FORMS = {
  sede: () => ({ nombre: '', direccion: '' }),
  unidad: () => ({ tipo: '', identificador: '' }),
  inquilino: () => ({ nombre: '', apellido: '', dni: '', email: '', email2: '', fechaEntrada: today() }),
  liberar: () => ({ fechaSalida: today() }),
};
const emptyForm = (kind) => EMPTY_FORMS[kind]();

const trimmed = (values, fields) => Object.fromEntries(fields.map((field) => [field, String(values[field] ?? '').trim()]));

/** Payload of the open form: trimmed text fields. */
const FORM_PAYLOADS = {
  sede: (values) => trimmed(values, ['nombre', 'direccion']),
  unidad: (values) => ({ tipo: values.tipo, identificador: values.identificador.trim() }),
  inquilino: (values) => ({
    ...trimmed(values, ['nombre', 'apellido', 'dni', 'email', 'email2']),
    fechaEntrada: values.fechaEntrada,
  }),
  liberar: (values) => ({ fechaSalida: values.fechaSalida }),
};

/** Values of the tenant form for an existing stay. */
const inquilinoForm = (inquilino) => ({
  nombre: inquilino.nombre,
  apellido: inquilino.apellido,
  dni: inquilino.dni,
  email: inquilino.email,
  email2: inquilino.email2 ?? '',
  fechaEntrada: fechaInput(inquilino.fechaEntrada),
});

/** `ActionMenu` item that deactivates or reactivates a sede or unit: destructive, so last and in the danger tone. */
const toggleItem = (activa, label, onSelect, separated) => {
  const action = activa ? 'Desactivar' : 'Reactivar';
  return { label: action, ariaLabel: `${action} ${label}`, onSelect, tone: 'danger', separated };
};

/** One select per unit type in each sede card (SPEC 23). */
const TIPO_GROUPS = [
  { tipo: 'habitacion', plural: 'Habitaciones', placeholder: 'Elegí una habitación', empty: 'Sin habitaciones' },
  { tipo: 'apartamento', plural: 'Apartamentos', placeholder: 'Elegí un apartamento', empty: 'Sin apartamentos' },
];

/** e.g. `Habitaciones · 8 (1 ocupada)`. */
const groupLabel = ({ plural }, unidades) => {
  const ocupadas = unidades.filter((unidad) => unidad.inquilino).length;
  return `${plural} · ${unidades.length} (${ocupadas} ${ocupadas === 1 ? 'ocupada' : 'ocupadas'})`;
};

/** e.g. `Habitación 1 · Ana Miranda`, `Habitación 2 · Disponible`, `Habitación 9 · Inactiva`. */
const unidadOption = (unidad) => {
  let estado = 'Disponible';
  if (unidad.inquilino) estado = inquilinoLabel(unidad.inquilino);
  else if (!unidad.activa) estado = 'Inactiva';
  return { value: unidad._id, label: `${unidadLabel(unidad)} · ${estado}` };
};

export default function Sedes() {
  const { token } = useAuth();
  const [sedes, setSedes] = useState([]);
  const [status, setStatus] = useState('loading'); // loading | error | loaded
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [showInactive, setShowInactive] = useState(false);

  // modal: { kind: 'sede' | 'unidad' | 'inquilino' | 'liberar', mode: 'create' | 'edit', sedeId?, id?, inquilino? }
  const [modal, setModal] = useState(null);
  const [values, setValues] = useState(emptyForm('sede'));
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [saving, setSaving] = useState(false);
  // «Borrar» (SPEC 06) has its own confirmation modal.
  const [borrando, setBorrando] = useState(null);
  const [notice, setNotice] = useState('');
  // Unit picked in each sede card: { [sedeId]: unidadId }. One at a time per sede; no key = none (SPEC 23).
  const [selected, setSelected] = useState({});
  const elegir = (sedeId, unidadId) => setSelected((prev) => ({ ...prev, [sedeId]: unidadId }));

  const load = useCallback(async () => {
    try {
      setSedes(await fetchSedes(token));
      setStatus('loaded');
    } catch (error) {
      setLoadError(error.message);
      setStatus('error');
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  const shown = useMemo(() => visibleSedes(sedes, showInactive), [sedes, showInactive]);

  const openModal = (next, initialValues) => {
    setNotice('');
    setModal(next);
    setValues(initialValues ?? emptyForm(next.kind));
    setErrors({});
    setServerError('');
  };
  const closeModal = () => setModal(null);

  const openBorrar = (inquilino) => {
    setNotice('');
    setBorrando(inquilino);
  };
  const handleBorrado = async () => {
    setBorrando(null);
    setNotice('Inquilino borrado');
    await load();
  };

  const handleChange = (field) => (event) => setValues((prev) => ({ ...prev, [field]: event.target.value }));

  const handleSubmit = async (event) => {
    event.preventDefault();
    const validators = {
      sede: validateSede,
      unidad: validateUnidad,
      inquilino: validateInquilino,
      liberar: (form) => validateLiberar(form, modal.inquilino),
    };
    const fieldErrors = validators[modal.kind](values);
    setErrors(fieldErrors);
    if (Object.keys(fieldErrors).length) return;

    const payload = FORM_PAYLOADS[modal.kind](values);
    setSaving(true);
    setServerError('');
    try {
      if (modal.kind === 'sede' && modal.mode === 'create') await createSede(token, payload);
      if (modal.kind === 'sede' && modal.mode === 'edit') await updateSede(token, modal.id, payload);
      if (modal.kind === 'unidad' && modal.mode === 'create') {
        const unidad = await createUnidad(token, modal.sedeId, payload);
        if (unidad?._id) elegir(modal.sedeId, unidad._id);
      }
      if (modal.kind === 'unidad' && modal.mode === 'edit') await updateUnidad(token, modal.id, payload);
      if (modal.kind === 'inquilino' && modal.mode === 'create') await createInquilino(token, modal.id, payload);
      if (modal.kind === 'inquilino' && modal.mode === 'edit') await updateInquilino(token, modal.id, payload);
      if (modal.kind === 'liberar') await liberarInquilino(token, modal.id, payload);
      setModal(null);
      await load();
    } catch (error) {
      setServerError(error.message);
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (update, id, activa) => {
    setActionError('');
    try {
      await update(token, id, { activa: !activa });
      await load();
      return true;
    } catch (error) {
      setActionError(error.message);
      return false;
    }
  };

  /** Items of the ⋯ menu of the picked unit, under the same conditions as the old row buttons. */
  const unidadItems = (sede, unidad) => {
    const label = unidadLabel(unidad);
    const { inquilino } = unidad;
    const items = [];
    if (inquilino) {
      items.push(
        {
          label: 'Editar inquilino',
          ariaLabel: `Editar inquilino de ${label}`,
          onSelect: () => openModal({ kind: 'inquilino', mode: 'edit', id: inquilino._id }, inquilinoForm(inquilino)),
        },
        {
          label: 'Liberar',
          ariaLabel: `Liberar ${label}`,
          onSelect: () => openModal({ kind: 'liberar', mode: 'create', id: inquilino._id, inquilino }),
        },
      );
    } else if (sede.activa && unidad.activa) {
      items.push({
        label: 'Cargar inquilino',
        ariaLabel: `Cargar inquilino en ${label}`,
        onSelect: () => openModal({ kind: 'inquilino', mode: 'create', id: unidad._id }),
      });
    }
    items.push({
      label: 'Editar',
      ariaLabel: `Editar ${label}`,
      onSelect: () =>
        openModal({ kind: 'unidad', mode: 'edit', id: unidad._id }, { tipo: unidad.tipo, identificador: unidad.identificador }),
    });
    if (inquilino) {
      items.push({
        label: 'Borrar inquilino',
        ariaLabel: `Borrar inquilino de ${label}`,
        onSelect: () => openBorrar(inquilino),
        tone: 'danger',
        separated: true,
      });
    }
    const toggleUnidad = async () => {
      const ok = await toggle(updateUnidad, unidad._id, unidad.activa);
      // A unit deactivated while inactive ones are hidden leaves the sede without a pick, also once they are shown.
      if (ok && unidad.activa && !showInactive) elegir(sede._id, '');
    };
    items.push(toggleItem(unidad.activa, label, toggleUnidad, !inquilino));
    return items;
  };

  const modalKey = modal ? `${modal.kind}:${modal.mode}` : 'sede:create';

  return (
    <>
      <AdminHeader />

      <PageSection title="Sedes y unidades" subtitle="Administrá las sedes y sus habitaciones y apartamentos">
        <div className="flex w-full max-w-[900px] flex-col gap-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <Button type="button" variant="primary" id="btnNuevaSede" onClick={() => openModal({ kind: 'sede', mode: 'create' })}>
              Nueva sede
            </Button>
            <label htmlFor="mostrarInactivas" className="flex cursor-pointer items-center gap-2 text-foreground">
              <input
                id="mostrarInactivas"
                type="checkbox"
                checked={showInactive}
                onChange={(event) => setShowInactive(event.target.checked)}
              />
              Mostrar inactivas
            </label>
          </div>

          {notice && (
            <Banner tone="success" className="p-4">
              {notice}
            </Banner>
          )}
          {actionError && (
            <Banner tone="error" role="alert" className="p-4">
              {actionError}
            </Banner>
          )}
          {status === 'loading' && <Spinner />}
          {status === 'error' && (
            <Banner tone="error" role="alert" className="p-4">
              {loadError}
            </Banner>
          )}
          {status === 'loaded' && shown.length === 0 && <p className="text-center text-muted">No hay sedes para mostrar</p>}

          {shown.map((sede) => {
            const elegida = sede.unidades.find((unidad) => unidad._id === selected[sede._id]);
            return (
              <article key={sede._id} data-testid="sede-card" className={CARD}>
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-[1.3rem] font-semibold text-secondary">{sede.nombre}</h4>
                      {sede.principal && <span className={BADGE_PRINCIPAL}>Principal</span>}
                      {!sede.activa && <span className={BADGE_INACTIVA}>Inactiva</span>}
                    </div>
                    <p className="mt-1 text-muted">{sede.direccion}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {sede.activa && (
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        aria-label={`Nueva unidad en ${sede.nombre}`}
                        onClick={() => openModal({ kind: 'unidad', mode: 'create', sedeId: sede._id })}
                      >
                        Nueva unidad
                      </Button>
                    )}
                    <ActionMenu
                      label={`Acciones de ${sede.nombre}`}
                      items={[
                        {
                          label: 'Editar',
                          ariaLabel: `Editar ${sede.nombre}`,
                          onSelect: () =>
                            openModal(
                              { kind: 'sede', mode: 'edit', id: sede._id },
                              { nombre: sede.nombre, direccion: sede.direccion },
                            ),
                        },
                        toggleItem(sede.activa, sede.nombre, () => toggle(updateSede, sede._id, sede.activa), true),
                      ]}
                    />
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-4 tablet:grid-cols-1">
                  {TIPO_GROUPS.map((group) => {
                    const unidades = sede.unidades.filter((unidad) => unidad.tipo === group.tipo);
                    const empty = unidades.length === 0;
                    return (
                      <SelectField
                        key={group.tipo}
                        id={`unidades-${sede._id}-${group.tipo}`}
                        label={groupLabel(group, unidades)}
                        value={elegida?.tipo === group.tipo ? elegida._id : ''}
                        options={unidades.map(unidadOption)}
                        placeholder={empty ? group.empty : group.placeholder}
                        disabled={empty}
                        className="mb-0!"
                        onChange={(event) => elegir(sede._id, event.target.value)}
                      />
                    );
                  })}
                </div>

                {elegida && (
                  <ul className="mt-4 divide-y divide-border">
                    <li data-testid="unidad-elegida" className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <span className="flex flex-col">
                        <span className="flex items-center gap-2 text-foreground">
                          {unidadLabel(elegida)}
                          {!elegida.activa && <span className={BADGE_INACTIVA}>Inactiva</span>}
                        </span>
                        <span className="text-sm text-muted">
                          {elegida.inquilino
                            ? `${inquilinoLabel(elegida.inquilino)} · DNI ${elegida.inquilino.dni}`
                            : 'Disponible'}
                        </span>
                      </span>
                      <ActionMenu label={`Acciones de ${unidadLabel(elegida)}`} items={unidadItems(sede, elegida)} />
                    </li>
                  </ul>
                )}
              </article>
            );
          })}
        </div>
      </PageSection>

      <Modal
        id="sedesModal"
        open={Boolean(modal)}
        titleId="sedesModalTitle"
        title={<ModalTitle id="sedesModalTitle">{MODAL_TITLES[modalKey]}</ModalTitle>}
        onClose={closeModal}
        footer={
          <>
            <Button type="button" variant="secondary" size="sm" onClick={closeModal}>
              Cancelar
            </Button>
            <Button type="submit" form="sedesForm" variant="primary" size="sm" processing={saving}>
              {modal?.kind === 'liberar' ? 'Liberar' : 'Guardar'}
            </Button>
          </>
        }
      >
        <form id="sedesForm" noValidate onSubmit={handleSubmit}>
          {modal?.kind === 'inquilino' && (
            <>
              {[
                ['nombre', 'inquilinoNombre', 'Nombre', 'text'],
                ['apellido', 'inquilinoApellido', 'Apellido', 'text'],
                ['dni', 'inquilinoDni', 'DNI', 'text'],
                ['email', 'inquilinoEmail', 'Correo', 'email'],
                ['email2', 'inquilinoEmail2', 'Segundo correo (opcional)', 'email'],
                ['fechaEntrada', 'inquilinoFechaEntrada', 'Fecha de entrada', 'date'],
              ].map(([name, id, label, inputType]) => (
                <Field
                  key={id}
                  id={id}
                  label={label}
                  type={inputType}
                  value={values[name] ?? ''}
                  onChange={handleChange(name)}
                  error={Boolean(errors[name])}
                  errorMessage={errors[name]}
                />
              ))}
            </>
          )}
          {modal?.kind === 'liberar' && (
            <>
              <p className="mb-4 text-foreground">
                {inquilinoLabel(modal.inquilino)} deja la unidad. La estadía queda guardada con esta fecha de salida.
              </p>
              <Field
                id="fechaSalida"
                label="Fecha de salida"
                type="date"
                value={values.fechaSalida ?? ''}
                onChange={handleChange('fechaSalida')}
                error={Boolean(errors.fechaSalida)}
                errorMessage={errors.fechaSalida}
              />
            </>
          )}
          {modal?.kind === 'unidad' && (
            <>
              <Field
                id="unidadTipo"
                label="Tipo"
                as="select"
                value={values.tipo}
                onChange={handleChange('tipo')}
                error={Boolean(errors.tipo)}
                errorMessage={errors.tipo}
              >
                <option value="">Elegí un tipo</option>
                {TIPOS_UNIDAD.map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Field>
              <Field
                id="unidadIdentificador"
                label="Identificador (por ejemplo 3 o 2A)"
                value={values.identificador}
                onChange={handleChange('identificador')}
                error={Boolean(errors.identificador)}
                errorMessage={errors.identificador}
              />
            </>
          )}
          {(!modal || modal.kind === 'sede') && (
            <>
              <Field
                id="sedeNombre"
                label="Nombre"
                value={values.nombre ?? ''}
                onChange={handleChange('nombre')}
                error={Boolean(errors.nombre)}
                errorMessage={errors.nombre}
              />
              <Field
                id="sedeDireccion"
                label="Dirección"
                value={values.direccion ?? ''}
                onChange={handleChange('direccion')}
                error={Boolean(errors.direccion)}
                errorMessage={errors.direccion}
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

      <BorrarInquilinoModal token={token} inquilino={borrando} onClose={() => setBorrando(null)} onDeleted={handleBorrado} />

      <Footer />
    </>
  );
}
