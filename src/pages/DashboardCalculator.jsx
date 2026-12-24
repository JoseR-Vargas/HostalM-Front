import { useEffect, useMemo, useState } from 'react';
import AdminHeader from '../components/AdminHeader';
import BorrarMedicionModal from '../components/BorrarMedicionModal';
import { DataTable, EmptyState, Td, Tr } from '../components/DataTable';
import Footer from '../components/Footer';
import { Metric } from '../components/MetricCard';
import Modal, { ModalTitle } from '../components/Modal';
import MonthPager from '../components/MonthPager';
import { Button, cls, PageSection, SectionSubtitle, Spinner } from '../components/ui';
import { useAuth } from '../auth/useAuth';
import { PHOTO_LOAD_ERROR, useAdminImage } from '../hooks/useAdminImage';
import {
  computeCalculoMetrics,
  fetchCalculos,
  filterCalculosByMonth,
  formatCalculoFecha,
  formatDecimal1,
  getCalculoFotoUrl,
  hasFoto,
} from '../lib/meterRecords';
import { useMonthPager } from '../lib/useMonthPager';

const LOAD_ERROR_MESSAGE = 'Error al cargar los datos. Por favor, intente nuevamente.';

const PHOTO_KINDS = [
  { kind: 'anterior', label: 'Medición Anterior', missing: 'Sin foto ant.' },
  { kind: 'actual', label: 'Medición Actual', missing: 'Sin foto act.' },
];

const COLUMNS = [
  'Nombre',
  'Apellido',
  'DNI',
  'Habitación',
  'Medición Ant.',
  'Medición Act.',
  'Consumo (kWh)',
  'Fecha',
  'Fotos',
  'Acciones',
];

const PHOTO =
  'foto-medidor-preview size-[60px] cursor-pointer object-cover shadow-[0_2px_4px_rgba(0,0,0,0.1)] transition-all duration-300 ease-[ease] hover:scale-110 hover:border-current hover:shadow-[0_4px_12px_rgba(0,0,0,0.2)]';
const PHOTO_OK = 'rounded-lg border-2 border-[#e9ecef]';
const PHOTO_FAILED =
  'imagen-error rounded-sm border border-[#f5c6cb] bg-[#f8d7da] px-2.5 py-1.5 text-center text-[0.8rem] text-[#dc3545] italic';

const PHOTO_LOADING = 'size-[60px] rounded-lg border-2 border-[#e9ecef] bg-[#f8f9fa]';

/**
 * Meter photo thumbnail, loaded with the admin token (SPEC 08); says «No se pudo cargar la foto.» when the image
 * cannot be loaded.
 */
function MeterPhoto({ url, alt, token, onOpen }) {
  const image = useAdminImage(url, token);
  const [failed, setFailed] = useState(false);

  if (image.failed || failed) return <span className={PHOTO_FAILED}>{PHOTO_LOAD_ERROR}</span>;
  if (!image.src) return <span className={PHOTO_LOADING} />;
  return (
    <img
      src={image.src}
      alt={alt}
      className={cls(PHOTO, PHOTO_OK)}
      onClick={onOpen}
      onError={() => setFailed(true)}
    />
  );
}

/** Full photo of the modal; mounted only while it is open, so its object URL is freed when it closes. */
function ModalPhoto({ url, token }) {
  const image = useAdminImage(url, token);
  if (image.failed) return <p className={PHOTO_FAILED}>{PHOTO_LOAD_ERROR}</p>;
  return <img id="modalImage" className="mx-auto block max-h-[70vh] w-auto max-w-full rounded-lg" src={image.src || undefined} alt="Foto ampliada" />;
}

function CalculoRow({ calculo, token, onOpenPhoto, onDelete }) {
  return (
    <Tr>
      <Td>{calculo.nombre}</Td>
      <Td>{calculo.apellido}</Td>
      <Td>{calculo.dni}</Td>
      <Td>{calculo.habitacion}</Td>
      <Td>{formatDecimal1(calculo.medicionAnterior)}</Td>
      <Td>{formatDecimal1(calculo.medicionActual)}</Td>
      <Td className="consumo-cell font-semibold">{formatDecimal1(calculo.consumoCalculado)}</Td>
      <Td>{formatCalculoFecha(calculo)}</Td>
      <Td>
        <div className="flex flex-wrap gap-2">
          {PHOTO_KINDS.map(({ kind, label, missing }) =>
            hasFoto(calculo, kind) ? (
              <MeterPhoto
                key={kind}
                url={getCalculoFotoUrl(calculo._id, kind)}
                alt={label}
                token={token}
                onOpen={() =>
                  onOpenPhoto({
                    url: getCalculoFotoUrl(calculo._id, kind),
                    title: `${label} - ${calculo.habitacion}`,
                  })
                }
              />
            ) : (
              <span
                key={kind}
                className="sin-foto min-w-20 rounded-md border border-[#e9ecef] bg-[#f8f9fa] px-3 py-2 text-center text-[0.9rem] text-muted italic"
              >
                {missing}
              </span>
            ),
          )}
        </div>
      </Td>
      <Td>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          aria-label={`Borrar la medición de ${calculo.nombre} ${calculo.apellido}`}
          onClick={() => onDelete(calculo)}
        >
          Borrar
        </Button>
      </Td>
    </Tr>
  );
}

export default function DashboardCalculator() {
  const { token } = useAuth();
  const [calculos, setCalculos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [photo, setPhoto] = useState(null);
  // «Borrar» (SPEC 18): the reading waiting for confirmation.
  const [borrando, setBorrando] = useState(null);
  const { monthKey, monthLabel, changeMonth } = useMonthPager({ capitalize: true });

  useEffect(() => {
    const controller = new AbortController();

    fetchCalculos({ token, signal: controller.signal })
      .then((data) => {
        setCalculos(data);
        setLoaded(true);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('Error cargando datos:', error);
        alert(LOAD_ERROR_MESSAGE);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [token]);

  // The row leaves the in-memory list, so the month and its metrics are recomputed without reloading.
  const handleBorrado = (deleted) => {
    setCalculos((current) => current.filter((item) => item !== deleted));
    setBorrando(null);
  };

  const monthCalculos = useMemo(() => filterCalculosByMonth(calculos, monthKey), [calculos, monthKey]);
  const metrics = useMemo(() => computeCalculoMetrics(monthCalculos), [monthCalculos]);
  const isEmpty = loaded && monthCalculos.length === 0;

  return (
    <>
      <AdminHeader />

      <PageSection title="Calculadora de Medidor" subtitle="Gestión de cálculos de consumo eléctrico">
        <div
          id="metricsCalculator"
          className="mt-8 mb-12 grid w-full grid-cols-[repeat(auto-fit,minmax(250px,1fr))] gap-4 px-4 tablet:grid-cols-2 tablet:px-0"
        >
          {loaded && (
            <>
              <Metric title="Total Registros" value={metrics.totalRegistros} />
              <Metric title="Consumo Total" value={`${metrics.consumoTotal} kWh`} />
              <Metric title="Promedio Consumo" value={`${metrics.promedioConsumo} kWh`} />
            </>
          )}
        </div>

        <MonthPager label={monthLabel} onChange={changeMonth} />

        <SectionSubtitle>Registro de cálculos</SectionSubtitle>
        {isEmpty ? (
          <EmptyState id="noDataMessage">No hay registros de cálculos disponibles</EmptyState>
        ) : (
          <DataTable id="calculatorTable" bodyId="calculatorTableBody" columns={COLUMNS}>
            {monthCalculos.map((calculo, index) => (
              <CalculoRow
                key={calculo._id ?? index}
                calculo={calculo}
                token={token}
                onOpenPhoto={setPhoto}
                onDelete={setBorrando}
              />
            ))}
          </DataTable>
        )}
      </PageSection>

      <Modal
        id="imageModal"
        open={photo !== null}
        size="wide"
        titleId="imageModalTitle"
        title={
          <ModalTitle as="h3" id="imageModalTitle">
            {photo ? photo.title : 'Foto del Medidor'}
          </ModalTitle>
        }
        onClose={() => setPhoto(null)}
        closeClassName="close-modal"
        onBackdropClick={() => setPhoto(null)}
      >
        {photo && <ModalPhoto url={photo.url} token={token} />}
      </Modal>

      <BorrarMedicionModal token={token} calculo={borrando} onClose={() => setBorrando(null)} onDeleted={handleBorrado} />

      <div
        id="loadingOverlay"
        className="fixed inset-0 z-1000 items-center justify-center bg-[rgba(255,255,255,0.9)]"
        style={{ display: loading ? 'flex' : 'none' }}
      >
        <div className="flex items-center justify-center gap-3 rounded-xl bg-card px-6 py-4 text-[1rem] font-semibold text-ink shadow-hover">
          <Spinner label={null} />
          <span>Cargando datos...</span>
        </div>
      </div>

      <Footer />
    </>
  );
}
