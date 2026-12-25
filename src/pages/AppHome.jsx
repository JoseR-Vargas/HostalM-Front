import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { PATHS } from '../app/paths';
import { clearInquilinoToken, getInquilinoToken } from '../auth/inquilinoSession';
import PdfViewer from '../components/PdfViewer';
import PublicHeader from '../components/PublicHeader';
import { CARGA_NOTICES } from '../components/TenantCargaGate';
import { FormError } from '../components/TenantAccount';
import { Spinner } from '../components/ui';
import { HOSTAL_NAME } from '../lib/constants';
import { fetchMisCargas, fetchReciboPdf, medicionRow, reciboRow, voucherRow } from '../lib/inquilinoCargas';
import { fetchPerfil } from '../lib/inquilinoAuth';

const SECTIONS = [
  { to: PATHS.medidores, label: 'Medidores', description: 'Cargá la medición de luz de tu unidad.' },
  { to: PATHS.vouchers, label: 'Vouchers', description: 'Subí el comprobante de tu pago.' },
];

// The history shows the latest 10 of each list (SPEC 16).
const HISTORY_LIMIT = 10;
const HISTORY_ERROR = 'No se pudo cargar tu historial.';

const ACCOUNT_LINK =
  'flex min-h-[48px] items-center justify-center rounded-full border px-5 py-3 text-[1rem] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';
const ACCOUNT_PRIMARY = `${ACCOUNT_LINK} border-primary bg-primary text-white hover:text-white`;
const ACCOUNT_SECONDARY = `${ACCOUNT_LINK} border-border bg-white text-primary`;

/** Account links (SPEC 05): register or sign in without a tenant session, the profile with one. */
const accountLinks = (signedIn) =>
  signedIn
    ? [{ to: PATHS.appPerfil, label: 'Mi perfil', className: ACCOUNT_PRIMARY }]
    : [
        { to: PATHS.appRegistro, label: 'Registrarme como inquilino', className: ACCOUNT_PRIMARY },
        { to: PATHS.appLogin, label: 'Iniciar sesión', className: ACCOUNT_SECONDARY },
      ];

// A receipt row opens the viewer: a full-width button, big enough to tap.
const ROW_BUTTON =
  'flex min-h-[44px] w-full cursor-pointer items-center rounded-lg border-0 bg-transparent px-2 text-left text-[0.95rem] font-semibold text-primary hover:bg-band focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';

const CARD =
  'app-home-link flex min-h-[120px] flex-col items-center justify-center gap-2 rounded-2xl border border-border bg-white p-6 text-center shadow-[0_12px_40px_rgba(0,0,0,0.08)] transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';

// Same rule as the forms (SPEC 08): only a confirmed tenant with a unit can load.
const canLoad = (perfil) => perfil.estado === 'confirmado' && Boolean(perfil.unidad);

const Loading = () => (
  <div className="flex justify-center py-6">
    <Spinner />
  </div>
);

function Sections() {
  return (
    <nav aria-label="Secciones para inquilinos" className="grid gap-4">
      {SECTIONS.map(({ to, label, description }) => (
        <Link key={to} to={to} className={CARD}>
          <span className="text-[1.5rem] font-bold text-primary">{label}</span>
          <span className="text-[0.95rem] text-muted">{description}</span>
        </Link>
      ))}
    </nav>
  );
}

function HistoryList({ title, rows, empty }) {
  return (
    <section className="rounded-2xl border border-border bg-white p-5">
      <h3 className="mb-3 text-[1.15rem] font-bold text-primary">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-[0.95rem] text-muted">{empty}</p>
      ) : (
        <ul className="grid gap-2 text-[0.95rem] text-foreground">
          {rows.map(({ key, text, onOpen }) => (
            <li key={key}>
              {onOpen ? (
                <button type="button" className={ROW_BUTTON} onClick={onOpen}>
                  {text}
                </button>
              ) : (
                text
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * The receipt open in the viewer (SPEC 19): `{ title, data, error }`, `data` being the PDF `ArrayBuffer` once fetched.
 * A 401 closes the viewer and the session (`onUnauthorized`); another error shows the viewer's error message.
 */
function useReceiptViewer(token, onUnauthorized) {
  const [viewer, setViewer] = useState(null);
  const current = useRef(null);

  const open = (recibo) => {
    const title = reciboRow(recibo);
    const opening = {};
    current.current = opening;
    setViewer({ title, data: null, error: false });
    fetchReciboPdf(token, recibo._id)
      .then((data) => current.current === opening && setViewer({ title, data, error: false }))
      .catch((requestError) => {
        if (current.current !== opening) return;
        if (requestError.status === 401) {
          current.current = null;
          setViewer(null);
          onUnauthorized();
        } else {
          setViewer({ title, data: null, error: true });
        }
      });
  };

  const close = () => {
    current.current = null;
    setViewer(null);
  };

  return { viewer, open, close };
}

/**
 * «Mis mediciones» and «Mis vouchers» (data only, no photos), then «Mis recibos de alquiler» and «Mis recibos de
 * servicios»: tapping a receipt opens it in the in-app viewer (SPEC 19). A list an older backend does not send is
 * shown empty.
 */
function History({ cargas, error, token, onUnauthorized }) {
  const { viewer, open, close } = useReceiptViewer(token, onUnauthorized);
  if (error) return <p className="mt-8 text-center text-[0.95rem] text-muted">{HISTORY_ERROR}</p>;
  if (!cargas) return <Loading />;
  const rows = (list, format, onOpen) =>
    (Array.isArray(list) ? list : [])
      .slice(0, HISTORY_LIMIT)
      .map((item) => ({ key: item._id, text: format(item), onOpen: onOpen && (() => onOpen(item)) }));
  return (
    <div className="mt-8 grid gap-4">
      <HistoryList title="Mis mediciones" rows={rows(cargas.mediciones, medicionRow)} empty="Todavía no cargaste mediciones." />
      <HistoryList title="Mis vouchers" rows={rows(cargas.vouchers, voucherRow)} empty="Todavía no cargaste vouchers." />
      <HistoryList
        title="Mis recibos de alquiler"
        rows={rows(cargas.recibosAlquiler, reciboRow, open)}
        empty="Todavía no tenés recibos de alquiler."
      />
      <HistoryList
        title="Mis recibos de servicios"
        rows={rows(cargas.recibosServicios, reciboRow, open)}
        empty="Todavía no tenés recibos de servicios."
      />
      {viewer && <PdfViewer title={viewer.title} data={viewer.data} error={viewer.error} onClose={close} />}
    </div>
  );
}

/**
 * The tenant's profile and, when it can load, its latest loads (SPEC 16). A 401 from either call closes the
 * session (`onUnauthorized`).
 */
function useTenantHome(token, onUnauthorized) {
  const [state, setState] = useState({ perfil: null, perfilError: '', cargas: null, cargasError: false });

  useEffect(() => {
    if (!token) return undefined;
    let active = true;
    const update = (patch) => active && setState((previous) => ({ ...previous, ...patch }));
    const handle = (requestError, patch) => {
      if (!active) return;
      if (requestError.status === 401) onUnauthorized();
      else update(patch);
    };

    fetchPerfil(token)
      .then((perfil) => {
        if (!active) return;
        update({ perfil });
        if (!canLoad(perfil)) return;
        fetchMisCargas(token)
          .then((cargas) => update({ cargas }))
          .catch((requestError) => handle(requestError, { cargasError: true }));
      })
      .catch((requestError) => handle(requestError, { perfilError: requestError.message }));
    return () => {
      active = false;
    };
  }, [token, onUnauthorized]);

  return state;
}

function TenantContent({ perfil, perfilError, cargas, cargasError, token, onUnauthorized }) {
  if (perfilError) return <FormError message={perfilError} />;
  if (!perfil) return <Loading />;
  if (!canLoad(perfil)) {
    return (
      <p data-testid="carga-notice" className="mb-6 rounded-lg border-l-4 border-primary bg-band px-4 py-3 text-[0.95rem] text-foreground">
        {CARGA_NOTICES[perfil.estado] ?? CARGA_NOTICES.pendiente}
      </p>
    );
  }
  return (
    <>
      <Sections />
      <History cargas={cargas} error={cargasError} token={token} onUnauthorized={onUnauthorized} />
    </>
  );
}

/**
 * Start screen of the tenant app «Hostal Mayelewoo» (SPEC 04, SPEC 16). Without a tenant session it only offers
 * to register or sign in. With one it reads the profile: a confirmed tenant sees the Medidores and Vouchers cards,
 * its latest loads and its sent receipts (SPEC 19); a pending one or one without a current stay sees the SPEC 08
 * notice. «Mi perfil» stays below in both cases.
 */
export default function AppHome() {
  const [token, setToken] = useState(() => getInquilinoToken());
  const onUnauthorized = useCallback(() => {
    clearInquilinoToken();
    setToken(null);
  }, []);
  const tenant = useTenantHome(token, onUnauthorized);
  const signedIn = Boolean(token);

  return (
    <>
      <PublicHeader />

      <section className="app-home px-4 pt-36 pb-8 tablet:pt-[100px] phone:pt-[90px]">
        <div className="container mx-auto w-full max-w-[480px]">
          <h2 className="mb-2 text-center text-[1.6rem] leading-[1.3] font-bold text-primary phone:text-[1.35rem]">
            {HOSTAL_NAME}
          </h2>
          <p className="mb-6 text-center text-muted">
            {signedIn ? 'Elegí qué querés cargar.' : 'Iniciá sesión para cargar tus mediciones y vouchers.'}
          </p>

          {signedIn && <TenantContent {...tenant} token={token} onUnauthorized={onUnauthorized} />}

          <nav aria-label="Cuenta del inquilino" className="mt-8 grid gap-3">
            {accountLinks(signedIn).map(({ to, label, className }) => (
              <Link key={to} to={to} className={className}>
                {label}
              </Link>
            ))}
          </nav>
        </div>
      </section>
    </>
  );
}
