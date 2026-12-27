import { PATHS } from '../app/paths';

// Nav link sets taken from the original pages. `label` keeps their emoji/copy.

// Public landing menu (SPEC 16): Medidores and Vouchers need the tenant session, so the tenant starts at `/app`.
export const HOME_LINKS = [
  { to: '/#inicio', label: 'Inicio' },
  { to: PATHS.appHome, label: 'Inquilino' },
];

export const LOGIN_LINKS = [{ to: '/', label: 'Inicio' }];

export const VOUCHERS_LINKS = [{ to: '/#inicio', label: 'Inicio' }];

export const CALCULATOR_LINKS = [{ to: '/#inicio', label: 'Inicio' }];

// Admin nav: the same links, in the same order, on every admin page.
export const ADMIN_LINKS = [
  { to: PATHS.dashboard, label: 'Pagos recibidos' },
  { to: PATHS.comprobanteServicios, label: 'Recibo servicios' },
  { to: PATHS.dashboardCalculator, label: 'Mediciones de luz' },
  { to: PATHS.comprobantePago, label: 'Recibo alquiler' },
  { to: PATHS.calcularPago, label: 'Calculadora kWh' },
  { to: PATHS.sedes, label: 'Sedes' },
  { to: PATHS.inquilinos, label: 'Inquilinos' },
];

/**
 * Inside the installed tenant app, «Inicio» opens the tenant start screen (`/app`) instead of the public
 * landing page (SPEC 04). In the browser the links stay as they are.
 */
export function withTenantHome(links, standalone) {
  if (!standalone) return links;
  return links.map((link) => (link.label === 'Inicio' ? { ...link, to: PATHS.appHome } : link));
}
