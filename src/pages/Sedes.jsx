import { useCallback, useEffect, useMemo, useState } from 'react';
import AdminHeader from '../components/AdminHeader';
import Footer from '../components/Footer';
import Modal, { ModalTitle } from '../components/Modal';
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

const MODAL_TITLES = {
  'sede:create': 'Nueva sede',
  'sede:edit': 'Editar sede',
  'unidad:create': 'Nueva unidad',
  'unidad:edit': 'Editar unidad',
};

const CARD = 'w-full rounded-xl border border-border bg-card p-6 shadow-card';
const BADGE = 'rounded-full px-2 py-0.5 text-xs font-semibold';
const BADGE_PRINCIPAL = `${BADGE} bg-primary text-white`;
const BADGE_INACTIVA = `${BADGE} bg-[#fed7d7] text-[#c53030]`;

const emptyForm = (kind) => (kind === 'sede' ? { nombre: '', direccion: '' } : { tipo: '', identificador: '' });

/** Payload of the open form: trimmed text fields. */
const formPayload = (kind, values) =>
  kind === 'sede'
    ? { nombre: values.nombre.trim(), direccion: values.direccion.trim() }
    : { tipo: values.tipo, identificador: values.identificador.trim() };

function ToggleButton({ activa, label, onClick }) {
  const action = activa ? 'Desactivar' : 'Reactivar';
  return (
    <Button type="button" variant="secondary" size="sm" aria-label={`${action} ${label}`} onClick={onClick}>
      {action}
    </Button>
  );
}

export default function Sedes() {
  const { token } = useAuth();
  const [sedes, setSedes] = useState([]);
  const [status, setStatus] = useState('loading'); // loading | error | loaded
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [showInactive, setShowInactive] = useState(false);

  // modal: { kind: 'sede' | 'unidad', mode: 'create' | 'edit', sedeId?, id? }
  const [modal, setModal] = useState(null);
  const [values, setValues] = useState(emptyForm('sede'));
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [saving, setSaving] = useState(false);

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
    setModal(next);
    setValues(initialValues ?? emptyForm(next.kind));
    setErrors({});
    setServerError('');
  };
  const closeModal = () => setModal(null);

  const handleChange = (field) => (event) => setValues((prev) => ({ ...prev, [field]: event.target.value }));

  const handleSubmit = async (event) => {
    event.preventDefault();
    const fieldErrors = modal.kind === 'sede' ? validateSede(values) : validateUnidad(values);
    setErrors(fieldErrors);
    if (Object.keys(fieldErrors).length) return;

    const payload = formPayload(modal.kind, values);
    setSaving(true);
    setServerError('');
    try {
      if (modal.kind === 'sede' && modal.mode === 'create') await createSede(token, payload);
      if (modal.kind === 'sede' && modal.mode === 'edit') await updateSede(token, modal.id, payload);
      if (modal.kind === 'unidad' && modal.mode === 'create') await createUnidad(token, modal.sedeId, payload);
      if (modal.kind === 'unidad' && modal.mode === 'edit') await updateUnidad(token, modal.id, payload);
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
    } catch (error) {
      setActionError(error.message);
    }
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

          {shown.map((sede) => (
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
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    aria-label={`Editar ${sede.nombre}`}
                    onClick={() =>
                      openModal(
                        { kind: 'sede', mode: 'edit', id: sede._id },
                        { nombre: sede.nombre, direccion: sede.direccion },
                      )
                    }
                  >
                    Editar
                  </Button>
                  <ToggleButton activa={sede.activa} label={sede.nombre} onClick={() => toggle(updateSede, sede._id, sede.activa)} />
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
                </div>
              </div>

              {sede.unidades.length === 0 ? (
                <p className="mt-4 text-muted">Todavía no hay unidades</p>
              ) : (
                <ul className="mt-4 divide-y divide-border">
                  {sede.unidades.map((unidad) => {
                    const label = unidadLabel(unidad);
                    return (
                      <li key={unidad._id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                        <span className="flex items-center gap-2 text-foreground">
                          {label}
                          {!unidad.activa && <span className={BADGE_INACTIVA}>Inactiva</span>}
                        </span>
                        <span className="flex gap-2">
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            aria-label={`Editar ${label}`}
                            onClick={() =>
                              openModal(
                                { kind: 'unidad', mode: 'edit', id: unidad._id },
                                { tipo: unidad.tipo, identificador: unidad.identificador },
                              )
                            }
                          >
                            Editar
                          </Button>
                          <ToggleButton
                            activa={unidad.activa}
                            label={label}
                            onClick={() => toggle(updateUnidad, unidad._id, unidad.activa)}
                          />
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </article>
          ))}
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
              Guardar
            </Button>
          </>
        }
      >
        <form id="sedesForm" noValidate onSubmit={handleSubmit}>
          {modal?.kind === 'unidad' ? (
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
          ) : (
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

      <Footer />
    </>
  );
}
