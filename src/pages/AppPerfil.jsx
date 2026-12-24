import { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { PATHS } from '../app/paths';
import { clearInquilinoToken, getInquilinoToken } from '../auth/inquilinoSession';
import { AccountPage, FormError } from '../components/TenantAccount';
import { Button, Spinner } from '../components/ui';
import { fetchMiContrato, fetchPerfil } from '../lib/inquilinoAuth';
import { ESTADO_LABELS, abrirContrato, descargarContrato, formatFecha, vencimientoTexto } from '../lib/inquilinos';
import { unidadLabel } from '../lib/sedes';

// Notice shown above the data for the states that need one.
const ESTADO_NOTICES = {
  pendiente: 'Tu registro está pendiente de confirmación por el hostal.',
  sin_estadia: 'No tenés una estadía vigente.',
};

/** [label, value] rows of the read-only profile. */
const perfilRows = (perfil) => [
  ['Nombre', perfil.nombre],
  ['Apellido', perfil.apellido],
  ['DNI', perfil.dni],
  ['Correo electrónico', perfil.email],
  ['Sede', perfil.sede?.nombre ?? 'Sin sede'],
  ['Unidad', perfil.unidad ? unidadLabel(perfil.unidad) : 'Sin unidad'],
  ['Fecha de registro', formatFecha(perfil.fechaEntrada) || '—'],
  ['Vencimiento del contrato', vencimientoTexto(perfil.fechaVencimientoContrato)],
  ['Estado', ESTADO_LABELS[perfil.estado] ?? perfil.estado],
];

/** «Contrato» (SPEC 17): the PDF of the current stay, opened in a new tab or downloaded. */
function ContratoSection({ token, perfil }) {
  const [error, setError] = useState('');
  const loadBlob = () => fetchMiContrato(token);
  const fail = (requestError) => setError(requestError.message);

  // `abrirContrato` opens the tab before its first await, so it stays inside the click.
  const handleVer = () => {
    setError('');
    abrirContrato(loadBlob).catch(fail);
  };
  const handleDescargar = () => {
    setError('');
    descargarContrato(loadBlob, perfil.dni).catch(fail);
  };

  return (
    <section data-testid="contrato" className="mb-6">
      <h3 className="mb-3 text-[1.05rem] font-semibold text-primary">Contrato</h3>
      <FormError message={error} />
      {perfil.contrato ? (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="primary" className="flex-1" onClick={handleVer}>
            Ver contrato
          </Button>
          <Button type="button" variant="secondary" className="flex-1" onClick={handleDescargar}>
            Descargar
          </Button>
        </div>
      ) : (
        <p className="text-[0.95rem] text-foreground">El hostal todavía no cargó tu contrato.</p>
      )}
    </section>
  );
}

function Perfil({ token }) {
  const navigate = useNavigate();
  const [perfil, setPerfil] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetchPerfil(token)
      .then((data) => active && setPerfil(data))
      .catch((requestError) => {
        if (!active) return;
        if (requestError.status === 401) {
          clearInquilinoToken();
          navigate(PATHS.appLogin, { replace: true });
          return;
        }
        setError(requestError.message);
      });
    return () => {
      active = false;
    };
  }, [token, navigate]);

  const handleLogout = () => {
    clearInquilinoToken();
    navigate(PATHS.appHome, { replace: true });
  };

  const notice = perfil && ESTADO_NOTICES[perfil.estado];

  return (
    <AccountPage title="Mi perfil" subtitle="Tus datos en el hostal. Si algo no es correcto, avisale al hostal.">
      <FormError message={error} />
      {!perfil && !error && (
        <div className="flex justify-center py-6">
          <Spinner />
        </div>
      )}
      {notice && (
        <p className="mb-6 rounded-lg border-l-4 border-primary bg-band px-4 py-3 text-[0.95rem] text-foreground">{notice}</p>
      )}
      {perfil && (
        <dl data-testid="perfil" className="mb-6 divide-y divide-border">
          {perfilRows(perfil).map(([label, value]) => (
            <div key={label} className="flex items-baseline justify-between gap-4 py-2.5">
              <dt className="text-[0.9rem] text-muted">{label}</dt>
              <dd className="text-right font-semibold break-all text-foreground">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {perfil && <ContratoSection token={token} perfil={perfil} />}
      <Button type="button" variant="secondary" className="w-full" onClick={handleLogout}>
        Cerrar sesión
      </Button>
    </AccountPage>
  );
}

/** `/app/perfil` (SPEC 05): the tenant's data, read only. Without a session it opens the login. */
export default function AppPerfil() {
  const token = getInquilinoToken();
  if (!token) return <Navigate to={PATHS.appLogin} replace />;
  return <Perfil token={token} />;
}
