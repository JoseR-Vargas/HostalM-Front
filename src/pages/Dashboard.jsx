import { useEffect, useMemo, useState } from 'react';
import AdminHeader from '../components/AdminHeader';
import { DataTable, EmptyState, Td, Tr } from '../components/DataTable';
import Footer from '../components/Footer';
import Modal, { ModalTitle } from '../components/Modal';
import MonthPager from '../components/MonthPager';
import { cls, PageSection, SectionSubtitle, TABLE_LINK } from '../components/ui';
import { useAuth } from '../auth/useAuth';
import { PHOTO_LOAD_ERROR, useAdminImage } from '../hooks/useAdminImage';
import { needsAdminToken } from '../lib/adminImages';
import { getApiBase } from '../lib/apiConfig';
import { useMonthPager } from '../lib/useMonthPager';
import {
  fetchVouchers,
  filterVouchersByMonth,
  formatVoucherDate,
  isImageFile,
  normalizeVoucherFiles,
} from '../lib/voucherDashboard';

const COLUMNS = ['Nombre', 'DNI', 'Email', 'Ref 4', 'Hab/Apto', 'Monto', 'Fecha', 'Archivos'];

function fileLabel(file, index) {
  return file.name || `Archivo ${index + 1}`;
}

const PHOTO_ERROR = 'photo-error text-[0.8rem] text-[#dc3545] italic';

/**
 * Image file: a clickable thumbnail. An image served by the API is loaded with the admin token (SPEC 08) and says
 * «No se pudo cargar la foto.» when it fails. When the browser cannot draw it, it becomes a text link: to the
 * downloaded copy (object URL) for a protected file (`/api/...` or legacy `/uploads/...`), to the URL itself otherwise.
 */
function ImageThumbnail({ file, index, token, onOpen }) {
  const [failed, setFailed] = useState(false);
  const image = useAdminImage(file.url, token);
  const name = file.name || `Imagen ${index + 1}`;

  if (image.failed) return <span className={PHOTO_ERROR}>{PHOTO_LOAD_ERROR}</span>;
  if (!image.src) return <span className="m-0.5 inline-block size-10 rounded-sm border border-[#ccc] bg-soft align-middle" />;

  return (
    <div className="m-0.5 inline-block">
      <img
        src={image.src}
        alt={name}
        title="Clic para ver completa"
        loading="lazy"
        className="size-10 cursor-pointer rounded-sm border border-[#ccc] object-cover"
        style={failed ? { display: 'none' } : undefined}
        onClick={() => onOpen(file.url, name)}
        onError={() => setFailed(true)}
      />
      {failed && (
        <a href={image.src} target="_blank" rel="noopener" className={cls(TABLE_LINK, 'hover:text-shadow-none')}>
          {fileLabel(file, index)}
        </a>
      )}
    </div>
  );
}

function FileLink({ file, index }) {
  return (
    <a
      href={file.url || '#'}
      download={file.name || ''}
      target={file.url ? '_blank' : '_self'}
      rel="noopener"
      className={cls(TABLE_LINK, 'mx-[5px] hover:text-shadow-none')}
    >
      {fileLabel(file, index)}
    </a>
  );
}

function VoucherRow({ voucher, apiBase, token, onOpenImage }) {
  const files = normalizeVoucherFiles(voucher, apiBase);
  const values = [
    `${voucher.nombre || ''} ${voucher.apellido || ''}`.trim(),
    voucher.dni || '—',
    voucher.email || '—',
    voucher.ref4 || '—',
    voucher.hab || '—',
    voucher.monto || '—',
    formatVoucherDate(voucher),
  ];

  return (
    <Tr>
      {values.map((value, index) => (
        <Td key={COLUMNS[index]} label={COLUMNS[index]}>
          {value}
        </Td>
      ))}
      <Td label="Archivos" wrap>
        {files.length === 0
          ? '—'
          : files.map((file, index) =>
              // A protected file (`/api/...`, legacy `/uploads/...`) needs the admin token: always fetched, never a plain link.
              file.url && (isImageFile(file.name) || needsAdminToken(file.url)) ? (
                <ImageThumbnail key={index} file={file} index={index} token={token} onOpen={onOpenImage} />
              ) : (
                <FileLink key={index} file={file} index={index} />
              ),
            )}
      </Td>
    </Tr>
  );
}

/** Full image of the modal; mounted only while it is open, so its object URL is freed when it closes. */
function ModalImage({ url, token }) {
  const image = useAdminImage(url, token);
  if (image.failed) return <p className={PHOTO_ERROR}>{PHOTO_LOAD_ERROR}</p>;
  return (
    <img
      id="modalImage"
      className="block h-auto max-h-[70vh] w-auto max-w-full rounded-lg object-contain"
      src={image.src || undefined}
      alt="Vista completa"
    />
  );
}

function ImageModal({ image, token, onClose }) {
  return (
    <Modal
      id="imageModal"
      open={image !== null}
      size="wide"
      titleId="modalImageName"
      title={<ModalTitle id="modalImageName" className="min-w-0 pe-2 break-words">{image ? image.name || 'Imagen' : ''}</ModalTitle>}
      onClose={onClose}
      closeClassName="close-modal-btn"
      onBackdropClick={onClose}
      bodyClassName="flex justify-center"
    >
      {image && <ModalImage url={image.url} token={token} />}
    </Modal>
  );
}

export default function Dashboard() {
  const { token } = useAuth();
  const [vouchers, setVouchers] = useState([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [image, setImage] = useState(null);
  const { monthKey, monthLabel, changeMonth } = useMonthPager({ capitalize: true });
  const apiBase = getApiBase();

  useEffect(() => {
    const controller = new AbortController();
    fetchVouchers({ token, signal: controller.signal })
      .then(setVouchers)
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('Error al obtener vouchers:', error);
        setLoadFailed(true);
      });
    return () => controller.abort();
  }, [token]);

  const monthVouchers = useMemo(
    () => filterVouchersByMonth(vouchers, monthKey),
    [vouchers, monthKey],
  );

  return (
    <>
      <AdminHeader />

      <PageSection title="Dashboard Administrativo" subtitle="Gestión de datos de usuarios">
        <MonthPager label={monthLabel} onChange={changeMonth} />

        <SectionSubtitle>Datos de Usuarios Registrados</SectionSubtitle>
        {loadFailed ? (
          <EmptyState id="vouchersLoadError" role="alert">
            No se pudieron cargar los comprobantes.
          </EmptyState>
        ) : (
          <DataTable id="voucherTable" bodyId="voucherTableBody" columns={COLUMNS}>
            {monthVouchers.map((voucher, index) => (
              <VoucherRow
                key={voucher._id ?? index}
                voucher={voucher}
                apiBase={apiBase}
                token={token}
                onOpenImage={(url, name) => setImage({ url, name })}
              />
            ))}
          </DataTable>
        )}
      </PageSection>

      <Footer />

      <ImageModal image={image} token={token} onClose={() => setImage(null)} />
    </>
  );
}
