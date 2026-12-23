import Footer from '../components/Footer';
import PublicHeader from '../components/PublicHeader';
import TenantCargaGate from '../components/TenantCargaGate';
import VoucherForm from '../components/VoucherForm';
import { VOUCHERS_LINKS, withTenantHome } from '../components/navLinks';
import { isStandalone } from '../pwa/installState';
import { PageSection } from '../components/ui';

/**
 * `/app/vouchers`: the payment voucher of a confirmed tenant, with its session (SPEC 08). The identity comes from the
 * stay; the tenant only types the last 4 digits and the amount and picks the photos.
 */
export default function Vouchers() {
  return (
    <>
      <PublicHeader links={withTenantHome(VOUCHERS_LINKS, isStandalone())} />

      <PageSection title="Carga de Comprobante" subtitle="Completa el formulario para validar tu pago">
        <TenantCargaGate>{(carga) => <VoucherForm {...carga} />}</TenantCargaGate>
      </PageSection>

      <Footer variant="vouchers" />
    </>
  );
}
