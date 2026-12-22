import { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { PATHS } from '../app/paths';
import { clearInquilinoToken, getInquilinoToken } from '../auth/inquilinoSession';
import { AccountPage, FormError } from '../components/TenantAccount';
import { Button, Spinner } from '../components/ui';
import { fetchPerfil } from '../lib/inquilinoAuth';
import { ESTADO_LABELS, formatFecha } from '../lib/inquilinos';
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
  ['Estado', ESTADO_LABELS[perfil.estado] ?? perfil.estado],
];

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
