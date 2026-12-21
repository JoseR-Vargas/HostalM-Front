import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { bannerAppForPath, PWA_APPS } from '../pwa/pwaApps';
import { dismiss, isAndroid, isDismissed, isIos, isStandalone } from '../pwa/installState';
import { useInstallPrompt } from '../pwa/useInstallPrompt';
import { Button } from './ui';

export const INSTALL_COPY = {
  inquilinos: {
    prompt: 'Instalá Hostal Mayelewoo en tu celular para cargar medidores y vouchers sin buscar el link.',
    ios: 'Para instalar Hostal Mayelewoo, tocá Compartir y después “Agregar a inicio”.',
  },
  admin: {
    prompt: 'Instalá Mayelewoo Admin para entrar al panel desde el celular.',
    ios: 'Para instalar Mayelewoo Admin, tocá Compartir y después “Agregar a inicio”.',
  },
};

const BANNER =
  'install-banner fixed inset-x-0 bottom-0 z-40 border-t border-border bg-white/95 px-4 py-3 shadow-[0_-8px_24px_rgba(0,0,0,0.08)] backdrop-blur-[10px]';

/**
 * Bottom banner that offers to install the app of the current route (SPEC 04).
 * Hidden inside an installed app, for 7 days after «Ahora no», and in browsers that cannot install.
 */
export default function InstallBanner() {
  const { pathname } = useLocation();
  const app = bannerAppForPath(pathname);
  const { canInstall, installed, install } = useInstallPrompt(app);
  // Bumped after «Ahora no» so the banner re-reads the stored dismissal.
  const [, setDismissals] = useState(0);

  if (!app || installed || isStandalone() || isDismissed(app)) return null;

  // Phones only: Android gets the native dialog, iOS the Compartir steps; desktop gets nothing.
  const mode = canInstall && isAndroid() ? 'prompt' : isIos() ? 'ios' : null;
  if (!mode) return null;

  const close = () => {
    dismiss(app);
    setDismissals((count) => count + 1);
  };

  const handleInstall = async () => {
    const outcome = await install();
    if (outcome === 'dismissed') close();
  };

  return (
    <>
      {/* Keeps the end of the page scrollable above the fixed banner. */}
      <div aria-hidden="true" className="install-banner-spacer h-32 phone:h-40" />
      <div
        id="installBanner"
        role="region"
        aria-label={`Instalar ${PWA_APPS[app].name}`}
        data-app={app}
        className={BANNER}
      >
        <div className="container flex flex-wrap items-center justify-between gap-3">
          <p className="m-0 flex-1 basis-60 text-[0.95rem] leading-[1.4] text-primary">{INSTALL_COPY[app][mode]}</p>
          <div className="flex shrink-0 gap-2">
            {mode === 'prompt' && (
              <Button variant="primary" size="sm" type="button" onClick={handleInstall}>
                Instalar
              </Button>
            )}
            <Button variant="secondary" size="sm" type="button" onClick={close}>
              Ahora no
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}
