import { AuthProvider } from '../auth/AuthContext';
import InstallBanner from '../components/InstallBanner';
import PwaHead from '../components/PwaHead';
import AppRoutes from './routes';

export default function App() {
  return (
    <AuthProvider>
      <PwaHead />
      <AppRoutes />
      <InstallBanner />
    </AuthProvider>
  );
}
