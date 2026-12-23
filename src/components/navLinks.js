import { PATHS } from '../app/paths';

// Nav link sets taken from the original pages. `label` keeps their emoji/copy.

export const HOME_LINKS = [
  { to: '/#inicio', label: 'Inicio' },
  { to: PATHS.medidores, label: 'Medidores' },
  { to: PATHS.vouchers, label: 'Vouchers' },
];

export const LOGIN_LINKS = [{ to: '/', label: 'Inicio' }];

export const VOUCHERS_LINKS = [{ to: '/#inicio', label: 'Inicio' }];

export const CALCULATOR_LINKS = [{ to: '/#inicio', label: 'Inicio' }];

// Admin nav: the same links, in the same order, on every admin page.
export const ADMIN_LINKS = [
  { to: PATHS.dashboard, label: 'Comprobantes' },
  { to: PATHS.comprobanteServicios, label: 'Servicios' },
  { to: PATHS.dashboardCalculator, label: 'Medidor' },
  { to: PATHS.comprobantePago, label: 'Alquiler' },
  { to: PATHS.calcularPago, label: 'Calcular Pago' },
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
