import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PATHS } from '../app/paths';
import { setInquilinoToken } from '../auth/inquilinoSession';
import { loginConGoogle, saveRegistroGoogle } from '../lib/inquilinoAuth';
import { safeVolver, withVolver } from '../lib/returnPath';
import { Banner } from './ui';

export const GSI_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';

const googleId = () => window.google?.accounts?.id ?? null;

/**
 * Calls `onReady` once Google Identity Services is available. The script is added to the page only the first
 * time a screen with the button needs it; later screens reuse it. Returns a cleanup for the load listener.
 */
function whenGoogleReady(onReady) {
  if (googleId()) {
    onReady();
    return () => {};
  }
  let script = document.querySelector(`script[src="${GSI_SCRIPT_SRC}"]`);
  if (!script) {
    script = document.createElement('script');
    script.src = GSI_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    document.head.appendChild(script);
  }
  const handleLoad = () => googleId() && onReady();
  script.addEventListener('load', handleLoad);
  return () => script.removeEventListener('load', handleLoad);
}

/**
 * «Continuar con Google» (SPEC 05). Hidden, and without loading Google's script, when `VITE_GOOGLE_CLIENT_ID`
 * is not set. With an account the session starts and `volver` opens (`/app/perfil` by default, SPEC 08); the first
 * time it goes to «Completá tu perfil» with the Google data (router state, plus sessionStorage so a reload keeps it)
 * and the return path in the URL.
 */
export default function GoogleSignInButton({ clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID, volver = PATHS.appPerfil }) {
  const navigate = useNavigate();
  const containerRef = useRef(null);
  const [error, setError] = useState('');

  // Google calls back outside React: the ref always holds the latest navigate.
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  const volverRef = useRef(volver);
  volverRef.current = safeVolver(volver);

  useEffect(() => {
    if (!clientId) return undefined;

    const handleCredential = async ({ credential }) => {
      setError('');
      try {
        const data = await loginConGoogle(credential);
        if (data?.access_token) {
          setInquilinoToken(data.access_token);
          navigateRef.current(volverRef.current, { replace: true });
          return;
        }
        const registro = {
          registroToken: data.registroToken,
          nombre: data.nombre,
          apellido: data.apellido,
          email: data.email,
        };
        saveRegistroGoogle(registro);
        navigateRef.current(withVolver(PATHS.appRegistroGoogle, volverRef.current), { state: registro });
      } catch (requestError) {
        setError(requestError.message);
      }
    };

    return whenGoogleReady(() => {
      const google = googleId();
      google.initialize({ client_id: clientId, callback: handleCredential });
      if (containerRef.current) {
        google.renderButton(containerRef.current, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          shape: 'pill',
          text: 'continue_with',
          locale: 'es',
        });
      }
    });
  }, [clientId]);

  if (!clientId) return null;

  return (
    <div data-testid="google-signin" className="flex flex-col items-center gap-2">
      <div ref={containerRef} className="flex min-h-[44px] justify-center" />
      {error && (
        <Banner tone="error" role="alert" className="w-full p-3 text-[0.85rem]">
          {error}
        </Banner>
      )}
    </div>
  );
}
