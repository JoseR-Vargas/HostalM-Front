import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { cls } from './ui';

const HEADER =
  'header fixed inset-x-0 top-0 z-50 border-b border-border bg-[linear-gradient(135deg,rgba(255,255,255,0.95)_0%,rgba(248,249,250,0.95)_50%,rgba(240,244,248,0.95)_100%)] py-6 text-ink shadow-card backdrop-blur-[15px] phone:py-[0.8rem]';
// Desktop utilities (no variant) are the original recipes. The `tablet:`/`phone:` parts are the mobile nav (SPEC 21):
// logo on the left, actions + menu button on the right, and the links in a panel below the header. Keep a single
// utility per property and variant (Tailwind does not resolve duplicates by class order).
const NAV =
  'nav flex flex-wrap items-center tablet:flex-nowrap tablet:justify-between tablet:gap-3 tablet:px-[15px] phone:px-2.5';
const LOGO =
  'logo bg-brand bg-clip-text text-[1.8rem] font-extrabold tracking-[-0.02em] text-transparent phone:text-[1.3rem]';
// Only for the header with a menu (the logo-only header keeps its centered logo on mobile).
const LOGO_MOBILE = 'tablet:mx-0 tablet:min-w-0 tablet:text-left';
const NAV_MENU = 'nav-menu flex flex-wrap gap-y-10 gap-x-[clamp(0.5rem,calc((100vw-960px)/8),2rem)] tablet:flex-nowrap tablet:items-center tablet:gap-3 phone:gap-2';
const NAV_LINK =
  'nav-link py-2 font-medium text-muted after:absolute after:bottom-0 after:left-0 after:h-0.5 after:w-0 after:bg-bar after:transition-all after:duration-300 hover:text-primary hover:after:w-full tablet:self-start tablet:py-3 tablet:text-[1rem]';
// Desktop: `display: contents`, so the links share the menu's flex row with the actions, exactly as before.
// Mobile: a panel that drops down below the fixed header (the fixed header is its containing block).
const PANEL =
  'contents tablet:absolute tablet:inset-x-0 tablet:top-full tablet:max-h-[calc(100dvh-5rem)] tablet:flex-col tablet:overflow-y-auto tablet:border-b tablet:border-border tablet:bg-overlay tablet:px-[15px] tablet:py-2 tablet:shadow-card phone:px-2.5';
// Wraps `children`: after the actions on desktop (`order-2`), last row of the panel on mobile.
const MENU_EXTRAS = 'order-2 flex tablet:mt-1 tablet:border-t tablet:border-border tablet:py-3';
// Preflight is off: native button chrome is reset by hand and the font is set with `font-sans`.
const TOGGLE =
  'hidden order-3 m-0 size-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-layer-line bg-layer p-0 font-sans text-primary transition-all duration-300 hover:bg-layer-hover focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary-focus tablet:inline-flex phone:size-9';

const PANEL_ID = 'siteNavPanel';
const MOBILE_QUERY = '(max-width: 768px)';

function MenuIcon({ open }) {
  return (
    <svg
      aria-hidden="true"
      xmlns="http://www.w3.org/2000/svg"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {open ? (
        <path d="M18 6 6 18M6 6l12 12" />
      ) : (
        <path d="M4 6h16M4 12h16M4 18h16" />
      )}
    </svg>
  );
}

/**
 * Fixed site header. `links` = [{ to, label }].
 * - `actions`: always visible. Desktop: after the links; mobile: next to the menu button (e.g. the bell).
 * - `children`: belong to the menu. Desktop: after the actions; mobile: at the end of the panel (e.g. the logout).
 * - `centered`: logo centered instead of next to the menu (admin pages, desktop only)
 * - `logoOnly`: centered logo that links home and no menu (meter calculator page)
 * - `markCurrent`: the link of the current page gets `aria-current="page"` and the active color (admin pages)
 *
 * At ≤768px (`tablet:`) the links and `children` collapse into a panel opened by a menu button. The panel closes on
 * a link click, a route change, Escape (focus back to the button) and when the viewport grows beyond 768px.
 */
export default function Header({ links = [], centered = false, logoOnly = false, markCurrent = false, actions, children }) {
  const location = useLocation();
  // The panel is open for the location it was opened on, so any route change closes it.
  const [openOn, setOpenOn] = useState(null);
  const open = openOn !== null && openOn === location.key;
  const toggleRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key !== 'Escape') return;
      setOpenOn(null);
      toggleRef.current?.focus();
    };
    document.addEventListener('keydown', onKeyDown);

    // jsdom (and very old browsers) may not have matchMedia.
    const query = typeof window.matchMedia === 'function' ? window.matchMedia(MOBILE_QUERY) : null;
    const onChange = (event) => {
      if (!event.matches) setOpenOn(null);
    };
    query?.addEventListener?.('change', onChange);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      query?.removeEventListener?.('change', onChange);
    };
  }, [open]);

  const logoClass = cls(LOGO, (centered || logoOnly) && 'mx-auto text-center');
  const navClass = cls(NAV, centered || logoOnly ? 'nav-centered justify-center' : 'justify-between');

  if (logoOnly) {
    return (
      <header className={HEADER}>
        <nav className={cls(navClass, 'container')}>
          <Link to="/" className={logoClass}>
            Hostal Mayelewoo
          </Link>
        </nav>
      </header>
    );
  }

  const close = () => setOpenOn(null);

  return (
    <header className={HEADER}>
      <div className="container">
        <div className={navClass}>
          <h1 className={cls(logoClass, LOGO_MOBILE)}>Hostal Mayelewoo</h1>
          <nav className={NAV_MENU}>
            <div id={PANEL_ID} className={cls(PANEL, open ? 'tablet:flex' : 'tablet:hidden')}>
              {links.map(({ to, label }) =>
                markCurrent ? (
                  <NavLink
                    key={to}
                    to={to}
                    end
                    onClick={close}
                    className={({ isActive }) => cls(NAV_LINK, isActive && 'text-primary after:w-full')}
                  >
                    {label}
                  </NavLink>
                ) : (
                  <Link key={to} to={to} onClick={close} className={NAV_LINK}>
                    {label}
                  </Link>
                ),
              )}
              {children && <div className={MENU_EXTRAS}>{children}</div>}
            </div>
            {actions && <div className="order-1 flex">{actions}</div>}
            <button
              ref={toggleRef}
              type="button"
              className={TOGGLE}
              aria-label={open ? 'Cerrar menú' : 'Abrir menú'}
              aria-expanded={open}
              aria-controls={PANEL_ID}
              onClick={() => setOpenOn(open ? null : location.key)}
            >
              <MenuIcon open={open} />
            </button>
          </nav>
        </div>
      </div>
    </header>
  );
}
