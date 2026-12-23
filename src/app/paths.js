/**
 * Every page URL in one place (SPEC 04). The tenant pages live under `/app` and the admin pages under `/admin`,
 * so the two installable apps have scopes that do not overlap: with overlapping scopes, Android Chrome does not
 * offer to install the second app once the first one is installed.
 */
export const TENANT_SCOPE = '/app';
export const ADMIN_SCOPE = '/admin';

export const PATHS = {
  landing: '/',
  appHome: TENANT_SCOPE,
  vouchers: `${TENANT_SCOPE}/vouchers`,
  medidores: `${TENANT_SCOPE}/medidores`,
  appRegistro: `${TENANT_SCOPE}/registro`,
  appRegistroGoogle: `${TENANT_SCOPE}/registro/google`,
  appLogin: `${TENANT_SCOPE}/login`,
  appPerfil: `${TENANT_SCOPE}/perfil`,
  login: `${ADMIN_SCOPE}/login`,
  dashboard: `${ADMIN_SCOPE}/dashboard`,
  dashboardCalculator: `${ADMIN_SCOPE}/dashboard-calculator`,
  calcularPago: `${ADMIN_SCOPE}/calcular-pago`,
  comprobantePago: `${ADMIN_SCOPE}/comprobante-pago`,
  comprobanteServicios: `${ADMIN_SCOPE}/comprobante-servicios`,
  sedes: `${ADMIN_SCOPE}/sedes`,
  inquilinos: `${ADMIN_SCOPE}/inquilinos`,
};

/**
 * URLs used before SPEC 04 (links already sent to tenants, bookmarks) and where they live now.
 * The `.html` variants of the original static site are added by the routes.
 */
export const MOVED_PAGES = {
  '/vouchers': PATHS.vouchers,
  '/calculator-medidor': PATHS.medidores,
  '/login': PATHS.login,
  '/dashboard': PATHS.dashboard,
  '/dashboard-calculator': PATHS.dashboardCalculator,
  '/calcular-pago': PATHS.calcularPago,
  '/comprobante-pago': PATHS.comprobantePago,
  '/comprobante-servicios': PATHS.comprobanteServicios,
  '/sedes': PATHS.sedes,
};
