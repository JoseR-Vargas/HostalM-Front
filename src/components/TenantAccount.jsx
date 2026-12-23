import { useCallback, useEffect, useRef, useState } from 'react';
import { PATHS } from '../app/paths';
import { fetchSedesOpciones } from '../lib/inquilinoAuth';
import PublicHeader from './PublicHeader';
import { Banner, Button, Field } from './ui';

/** Building blocks of the tenant account screens (SPEC 05): registration, login, «Completá tu perfil», profile. */

const TENANT_LINKS = [{ to: PATHS.appHome, label: 'Inicio' }];

const CARD =
  'mt-4 w-full rounded-2xl border border-border bg-white p-8 shadow-[0_12px_40px_rgba(0,0,0,0.08)] tablet:p-6 phone:rounded-lg phone:p-5';

/** Tenant header plus a centred card with the screen title. */
export function AccountPage({ title, subtitle, children }) {
  return (
    <>
      <PublicHeader links={TENANT_LINKS} />
      <section className="tenant-account px-4 pt-36 pb-12 tablet:pt-[100px] phone:px-2 phone:pt-[90px]">
        <div className="mx-auto w-full max-w-[440px]">
          <div className={CARD}>
            <div className="mb-6 text-center">
              <h2 className="mb-2 text-[1.5rem] leading-[1.3] font-semibold text-primary phone:text-[1.25rem]">{title}</h2>
              {subtitle && <p className="text-[0.9rem] leading-[1.4] text-muted">{subtitle}</p>}
            </div>
            {children}
          </div>
        </div>
      </section>
    </>
  );
}

/** Error message of a whole form (backend answer), announced to screen readers. */
export function FormError({ message }) {
  if (!message) return null;
  return (
    <Banner tone="error" role="alert" className="mb-4 p-3 text-[0.9rem] leading-[1.4]">
      {message}
    </Banner>
  );
}

/**
 * Loads the options of «Sede» from GET /api/sedes/opciones (public). With a single sede it is chosen
 * already; `onLoaded(sedes)` lets the form preselect it.
 */
export function useSedesOpciones(onLoaded) {
  const [sedes, setSedes] = useState([]);
  const [status, setStatus] = useState('loading'); // loading | error | loaded

  // The latest callback, read when a load finishes (callers may pass an inline function).
  const onLoadedRef = useRef(onLoaded);
  onLoadedRef.current = onLoaded;

  const load = useCallback(async () => {
    setStatus('loading');
    try {
      const data = await fetchSedesOpciones();
      const list = Array.isArray(data) ? data : [];
      setSedes(list);
      setStatus('loaded');
      onLoadedRef.current?.(list);
    } catch {
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return { sedes, status, retry: load };
}

/** «Sede» select fed by `useSedesOpciones`, with the «Reintentar» notice when the sedes did not load. */
export function SedeField({ id, value, onChange, error, sedes, status, onRetry }) {
  return (
    <>
      <Field
        variant="compact"
        id={id}
        label="Sede"
        as="select"
        value={value}
        onChange={onChange}
        disabled={status !== 'loaded'}
        error={Boolean(error)}
        errorMessage={error}
      >
        {sedes.length !== 1 && <option value="">{status === 'loading' ? 'Cargando sedes...' : 'Elegí tu sede'}</option>}
        {sedes.map((sede) => (
          <option key={sede._id} value={sede._id}>
            {sede.nombre}
          </option>
        ))}
      </Field>
      {status === 'error' && (
        <Banner tone="error" className="-mt-2 mb-4 flex flex-wrap items-center justify-between gap-2 p-3 text-[0.9rem]">
          <span>No se pudieron cargar las sedes. Intentá de nuevo.</span>
          <Button type="button" variant="secondary" size="sm" onClick={onRetry}>
            Reintentar
          </Button>
        </Banner>
      )}
    </>
  );
}

/** Applies the change of one field to a form state setter. */
export const fieldSetter = (setValues) => (field) => (event) =>
  setValues((previous) => ({ ...previous, [field]: event.target.value }));
