import { useEffect, useRef, useState } from 'react';
import Modal, { ModalTitle } from './Modal';
import { Button } from './ui';

export const PDF_VIEWER_LOADING = 'Cargando recibo…';
export const PDF_VIEWER_ERROR = 'No se pudo abrir el recibo.';

const TITLE_ID = 'pdfViewerTitle';
// Pages are drawn for the width they take on screen (the wide modal at most), sharp on high-density screens
// without the huge canvases a fixed scale gives on phones.
const MAX_CSS_WIDTH = 768;
const MAX_PIXEL_RATIO = 2;

/**
 * pdf.js and its worker, loaded only when a receipt is opened (they are heavy for the PWA bundle). The legacy build
 * also runs on the older iOS Safari and Android Chrome versions the modern one leaves out.
 */
async function loadPdfJs() {
  const [pdfjs, worker] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  return pdfjs;
}

const targetWidth = () => {
  const cssWidth = Math.min(window.innerWidth || MAX_CSS_WIDTH, MAX_CSS_WIDTH);
  return cssWidth * Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
};

/** Draws every page of `doc` into its own canvas inside `host`; stops when `isCancelled()` turns true. */
async function drawPages(doc, host, isCancelled) {
  for (let number = 1; number <= doc.numPages; number += 1) {
    const page = await doc.getPage(number);
    if (isCancelled()) return;
    const viewport = page.getViewport({ scale: targetWidth() / page.getViewport({ scale: 1 }).width });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    canvas.className = 'block h-auto w-full bg-white shadow-sm';
    canvas.setAttribute('aria-label', `Página ${number} de ${doc.numPages}`);
    host.appendChild(canvas);
    await page.render({ canvas, viewport }).promise;
  }
}

/**
 * In-app PDF viewer of the tenant's receipts (SPEC 19). It gets the file as an `ArrayBuffer` (`data`, `null` while
 * it is being fetched), never a URL, and draws every page in a `canvas` with pdf.js: no `iframe`, no link, no new
 * tab and no download button (the native viewer of a phone would offer to save and share the file).
 * - `error`: the file could not be fetched; a file pdf.js cannot read shows the same message
 * - `onClose`: «Cerrar», the X or Escape
 */
export default function PdfViewer({ title, data, error = false, onClose }) {
  const pagesRef = useRef(null);
  const [rendered, setRendered] = useState({ data: null, failed: false });

  useEffect(() => {
    const host = pagesRef.current;
    if (!data || !host) return undefined;
    let cancelled = false;
    let task = null;

    (async () => {
      try {
        const pdfjs = await loadPdfJs();
        if (cancelled) return;
        // pdf.js hands the bytes over to its worker (the buffer is detached): it gets a copy.
        task = pdfjs.getDocument({ data: new Uint8Array(data.slice(0)) });
        const doc = await task.promise;
        if (cancelled) return;
        await drawPages(doc, host, () => cancelled);
        if (!cancelled) setRendered({ data, failed: false });
      } catch (renderError) {
        if (cancelled) return;
        console.error('Error abriendo el recibo:', renderError);
        host.replaceChildren();
        setRendered({ data, failed: true });
      }
    })();

    return () => {
      cancelled = true;
      task?.destroy();
      host.replaceChildren();
    };
  }, [data]);

  const failed = error || (rendered.data === data && rendered.failed);
  const loading = !failed && (!data || rendered.data !== data);

  return (
    <Modal
      id="pdfViewer"
      open
      size="wide"
      titleId={TITLE_ID}
      title={<ModalTitle id={TITLE_ID}>{title}</ModalTitle>}
      onClose={onClose}
      footer={
        <Button type="button" variant="primary" size="sm" onClick={onClose}>
          Cerrar
        </Button>
      }
    >
      {loading && <p className="py-6 text-center text-[0.95rem] text-muted">{PDF_VIEWER_LOADING}</p>}
      {failed && (
        <p role="alert" className="py-6 text-center text-[0.95rem] text-foreground">
          {PDF_VIEWER_ERROR}
        </p>
      )}
      {/* Filled by pdf.js; the context menu is turned off so the pages are not offered as images to save. */}
      <div
        ref={pagesRef}
        className={failed ? 'hidden' : 'grid select-none gap-3'}
        onContextMenu={(event) => event.preventDefault()}
      />
    </Modal>
  );
}
