import MedicionForm from '../components/MedicionForm';
import PublicHeader from '../components/PublicHeader';
import TenantCargaGate from '../components/TenantCargaGate';
import { CALCULATOR_LINKS, withTenantHome } from '../components/navLinks';
import { isStandalone } from '../pwa/installState';
import { SectionSubtitle, SectionTitle } from '../components/ui';

/**
 * `/app/medidores`: the meter reading of a confirmed tenant, with its session (SPEC 08). The identity comes from the
 * stay; the tenant only types the readings and picks the photos.
 */
export default function CalculatorMedidor() {
  return (
    <div className="pt-[120px] tablet:pt-[140px] phone:pt-[170px]">
      <PublicHeader links={withTenantHome(CALCULATOR_LINKS, isStandalone())} />

      <main>
        <div className="container">
          <div className="mx-auto max-w-[600px] rounded-xl border border-border bg-card px-4 py-8 shadow-card tablet:m-4 tablet:py-6">
            <SectionTitle as="h1" className="mb-8 phone:mb-6">
              Calculadora de Medidor
            </SectionTitle>
            <SectionSubtitle as="p">Calcula tu consumo de electricidad mensual</SectionSubtitle>

            <TenantCargaGate>{(carga) => <MedicionForm {...carga} />}</TenantCargaGate>
          </div>
        </div>
      </main>
    </div>
  );
}
