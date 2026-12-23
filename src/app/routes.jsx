import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import ProtectedRoute from '../auth/ProtectedRoute';
import AppHome from '../pages/AppHome';
import AppLogin from '../pages/AppLogin';
import AppPerfil from '../pages/AppPerfil';
import AppRegistro from '../pages/AppRegistro';
import AppRegistroGoogle from '../pages/AppRegistroGoogle';
import CalcularPago from '../pages/CalcularPago';
import CalculatorMedidor from '../pages/CalculatorMedidor';
import ComprobantePago from '../pages/ComprobantePago';
import ComprobanteServicios from '../pages/ComprobanteServicios';
import Dashboard from '../pages/Dashboard';
import DashboardCalculator from '../pages/DashboardCalculator';
import Home from '../pages/Home';
import Inquilinos from '../pages/Inquilinos';
import Login from '../pages/Login';
import Sedes from '../pages/Sedes';
import Vouchers from '../pages/Vouchers';
import { isStandalone } from '../pwa/installState';
import { MOVED_PAGES, PATHS } from './paths';

const PUBLIC_ROUTES = [
  { path: PATHS.appHome, element: <AppHome /> },
  { path: PATHS.vouchers, element: <Vouchers /> },
  { path: PATHS.medidores, element: <CalculatorMedidor /> },
  // Tenant account (SPEC 05): `/app/perfil` checks the tenant session itself and opens `/app/login` without it.
  { path: PATHS.appRegistro, element: <AppRegistro /> },
  { path: PATHS.appRegistroGoogle, element: <AppRegistroGoogle /> },
  { path: PATHS.appLogin, element: <AppLogin /> },
  { path: PATHS.appPerfil, element: <AppPerfil /> },
  { path: PATHS.login, element: <Login /> },
];

const ADMIN_ROUTES = [
  { path: PATHS.dashboard, element: <Dashboard /> },
  { path: PATHS.dashboardCalculator, element: <DashboardCalculator /> },
  { path: PATHS.calcularPago, element: <CalcularPago /> },
  { path: PATHS.comprobantePago, element: <ComprobantePago /> },
  { path: PATHS.comprobanteServicios, element: <ComprobanteServicios /> },
  { path: PATHS.sedes, element: <Sedes /> },
  { path: PATHS.inquilinos, element: <Inquilinos /> },
];

// URLs from before SPEC 04 (`/vouchers`, `/dashboard`...) and the `/xxx.html` URLs of the static app keep working.
const LEGACY_PAGE_REDIRECTS = Object.entries(MOVED_PAGES).flatMap(([from, to]) => [
  { from, to },
  { from: `${from}.html`, to },
]);

// Pages that were removed: send visitors home.
const REMOVED_PAGES = ['/contadores-luz', '/contadores-luz.html', '/dashboard-luz', '/dashboard-luz.html'];

/** Redirect that keeps the query string (e.g. `?backend=local`) and hash. */
function Redirect({ to }) {
  const { search, hash } = useLocation();
  return <Navigate to={{ pathname: to, search, hash }} replace />;
}

/** Inside the installed tenant app the public landing page is skipped: `/` opens the tenant start screen. */
function HomeEntry() {
  return isStandalone() ? <Navigate to={PATHS.appHome} replace /> : <Home />;
}

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<HomeEntry />} />
      {PUBLIC_ROUTES.map(({ path, element }) => (
        <Route key={path} path={path} element={element} />
      ))}

      <Route element={<ProtectedRoute />}>
        {ADMIN_ROUTES.map(({ path, element }) => (
          <Route key={path} path={path} element={element} />
        ))}
      </Route>

      <Route path="/index.html" element={<Redirect to="/" />} />
      {LEGACY_PAGE_REDIRECTS.map(({ from, to }) => (
        <Route key={from} path={from} element={<Redirect to={to} />} />
      ))}
      {REMOVED_PAGES.map((path) => (
        <Route key={path} path={path} element={<Redirect to="/" />} />
      ))}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
