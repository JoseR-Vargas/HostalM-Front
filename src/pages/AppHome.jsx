import { Link } from 'react-router-dom';
import { PATHS } from '../app/paths';
import PublicHeader from '../components/PublicHeader';
import { HOSTAL_NAME } from '../lib/constants';

const SECTIONS = [
  { to: PATHS.medidores, label: 'Medidores', description: 'Cargá la medición de luz de tu unidad.' },
  { to: PATHS.vouchers, label: 'Vouchers', description: 'Subí el comprobante de tu pago.' },
];

const CARD =
  'app-home-link flex min-h-[120px] flex-col items-center justify-center gap-2 rounded-2xl border border-border bg-white p-6 text-center shadow-[0_12px_40px_rgba(0,0,0,0.08)] transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';

/**
 * Start screen of the tenant app «Hostal Mayelewoo» (SPEC 04): the two tenant sections, nothing else.
 */
export default function AppHome() {
  return (
    <>
      <PublicHeader />

      <section className="app-home px-4 pt-36 pb-8 tablet:pt-[100px] phone:pt-[90px]">
        <div className="container mx-auto w-full max-w-[480px]">
          <h2 className="mb-2 text-center text-[1.6rem] leading-[1.3] font-bold text-primary phone:text-[1.35rem]">
            {HOSTAL_NAME}
          </h2>
          <p className="mb-6 text-center text-muted">Elegí qué querés cargar.</p>

          <nav aria-label="Secciones para inquilinos" className="grid gap-4">
            {SECTIONS.map(({ to, label, description }) => (
              <Link key={to} to={to} className={CARD}>
                <span className="text-[1.5rem] font-bold text-primary">{label}</span>
                <span className="text-[0.95rem] text-muted">{description}</span>
              </Link>
            ))}
          </nav>
        </div>
      </section>
    </>
  );
}
