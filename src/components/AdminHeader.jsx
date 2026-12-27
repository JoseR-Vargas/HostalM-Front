import { useNavigate } from 'react-router-dom';
import { PATHS } from '../app/paths';
import { useAuth } from '../auth/useAuth';
import Header from './Header';
import NotificationBell from './NotificationBell';
import { ADMIN_LINKS } from './navLinks';

/**
 * Admin header with every admin section (`ADMIN_LINKS`), identical on every admin page.
 * The logout button clears the session and goes back to the login page.
 * On mobile (≤768px) the bell stays visible next to the menu button and the logout goes last inside the menu.
 */
export default function AdminHeader() {
  const { logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate(PATHS.login, { replace: true });
  };

  return (
    <Header centered markCurrent links={ADMIN_LINKS} actions={<NotificationBell />}>
      <button
        type="button"
        onClick={handleLogout}
        className="logout-btn cursor-pointer rounded-lg border-none bg-button px-4 py-2 text-[0.9rem] font-medium text-primary hover:bg-button phone:px-[0.8rem] phone:py-[0.35rem] phone:text-[0.85rem]"
      >
        Cerrar Sesión
      </button>
    </Header>
  );
}
