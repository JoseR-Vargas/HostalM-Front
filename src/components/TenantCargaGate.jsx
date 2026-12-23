import { useCallback, useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { PATHS } from '../app/paths';
import { clearInquilinoToken, getInquilinoToken } from '../auth/inquilinoSession';
import { FormError } from './TenantAccount';
import { Spinner } from './ui';
import { fetchPerfil } from '../lib/inquilinoAuth';
import { cargaIdentity } from '../lib/inquilinos';
import { withVolver } from '../lib/returnPath';

// What a tenant that cannot load sees instead of the form (SPEC 08).
export const CARGA_NOTICES = {
  pendiente: 'Tu registro está pendiente de confirmación por el hostal. Vas a poder cargar cuando te asignen una unidad.',
  sin_estadia: 'No tenés una estadía vigente.',
};

function PerfilGate({ token, volver, children }) {
  const navigate = useNavigate();
  const [perfil, setPerfil] = useState(null);
  const [error, setError] = useState('');

  // Expired session: it is closed and the login opens, coming back to this form afterwards.
  const handleUnauthorized = useCallback(() => {
    clearInquilinoToken();
    navigate(withVolver(PATHS.appLogin, volver), { replace: true });
  }, [navigate, volver]);

  useEffect(() => {
    let active = true;
    fetchPerfil(token)
      .then((data) => active && setPerfil(data))
      .catch((requestError) => {
        if (!active) return;
        if (requestError.status === 401) handleUnauthorized();
        else setError(requestError.message);
      });
    return () => {
      active = false;
    };
  }, [token, handleUnauthorized]);

  if (error) return <FormError message={error} />;
  if (!perfil) {
    return (
      <div className="flex justify-center py-6">
        <Spinner />
      </div>
    );
  }
  if (perfil.estado !== 'confirmado' || !perfil.unidad) {
    return (
      <p data-testid="carga-notice" className="mb-6 rounded-lg border-l-4 border-primary bg-band px-4 py-3 text-[0.95rem] text-foreground">
        {CARGA_NOTICES[perfil.estado] ?? CARGA_NOTICES.pendiente}
      </p>
    );
  }
  return children({ identity: cargaIdentity(perfil), token, onUnauthorized: handleUnauthorized });
}

/**
 * Tenant session around `/app/medidores` and `/app/vouchers` (SPEC 08). Without a session it opens
 * `/app/login?volver=<this page>`. Then it reads the profile and renders `children({ identity, token, onUnauthorized })`
 * only for a confirmed tenant (with a unit); a pending one or one without a current stay sees a notice.
 */
export default function TenantCargaGate({ children }) {
  const { pathname } = useLocation();
  const token = getInquilinoToken();
  if (!token) return <Navigate to={withVolver(PATHS.appLogin, pathname)} replace />;
  return (
    <PerfilGate token={token} volver={pathname}>
      {children}
    </PerfilGate>
  );
}
