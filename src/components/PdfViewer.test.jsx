import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import PdfViewer, { PDF_VIEWER_ERROR, PDF_VIEWER_LOADING } from './PdfViewer';

// pdf.js needs a real canvas and a worker: the tests stand in for it and check what the viewer asks of it.
vi.mock('pdfjs-dist/legacy/build/pdf.mjs', () => ({ GlobalWorkerOptions: {}, getDocument: vi.fn() }));
vi.mock('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url', () => ({ default: '/assets/pdf.worker.min.mjs' }));

const bytes = (text) => new TextEncoder().encode(text).buffer;

/** A fake pdf.js document of `numPages` pages; `render` records each call. */
function fakeDocument(numPages) {
  const render = vi.fn(() => ({ promise: Promise.resolve() }));
  const destroy = vi.fn();
  const doc = {
    numPages,
    getPage: vi.fn(async (number) => ({
      number,
      getViewport: ({ scale }) => ({ width: 600 * scale, height: 800 * scale, scale }),
      render,
    })),
  };
  getDocument.mockReturnValue({ promise: Promise.resolve(doc), destroy });
  return { doc, render, destroy };
}

const renderViewer = (props = {}) => {
  const onClose = vi.fn();
  const view = render(<PdfViewer title="Diciembre 2026 · 24/12/2026" onClose={onClose} {...props} />);
  return { ...view, onClose };
};

/** No way to save or open the file: no link, no frame, no Blob URL, no new tab, no «Descargar». */
function expectNoDownload(container) {
  expect(document.querySelectorAll('a, iframe, embed, object')).toHaveLength(0);
  expect(screen.queryByText(/descargar/i)).toBeNull();
  expect(URL.createObjectURL).not.toHaveBeenCalled();
  expect(window.open).not.toHaveBeenCalled();
  expect(container.innerHTML).not.toMatch(/blob:|href=|download/);
}

beforeEach(() => {
  getDocument.mockReset();
  URL.createObjectURL = vi.fn(() => 'blob:x');
  vi.spyOn(window, 'open').mockImplementation(() => null);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('PdfViewer', () => {
  it('shows «Cargando recibo…» and «Cerrar» while the PDF is being fetched', () => {
    const { container } = renderViewer({ data: null });

    expect(PDF_VIEWER_LOADING).toBe('Cargando recibo…');
    expect(screen.getByText('Cargando recibo…')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cerrar' })).toBeTruthy();
    expect(screen.getByRole('dialog', { name: 'Diciembre 2026 · 24/12/2026' })).toBeTruthy();
    expect(container.querySelectorAll('canvas')).toHaveLength(0);
    expect(getDocument).not.toHaveBeenCalled();
    expectNoDownload(container);
  });

  it('draws every page of the ArrayBuffer in its own canvas, in order', async () => {
    const { render: renderPage } = fakeDocument(2);
    const { container } = renderViewer({ data: bytes('%PDF-1.4') });

    await waitFor(() => expect(screen.queryByText('Cargando recibo…')).toBeNull());

    expect(GlobalWorkerOptions.workerSrc).toBe('/assets/pdf.worker.min.mjs');
    expect(getDocument).toHaveBeenCalledTimes(1);
    const [{ data }] = getDocument.mock.calls[0];
    expect(new TextDecoder().decode(data)).toBe('%PDF-1.4');
    const canvases = [...container.querySelectorAll('canvas')];
    expect(canvases).toHaveLength(2);
    expect(canvases.map((canvas) => canvas.getAttribute('aria-label'))).toEqual(['Página 1 de 2', 'Página 2 de 2']);
    expect(renderPage).toHaveBeenCalledTimes(2);
    expect(renderPage.mock.calls.map(([params]) => params.canvas)).toEqual(canvases);
    expect(canvases[0].width).toBe(Math.floor(renderPage.mock.calls[0][0].viewport.width));
    expect(screen.queryByText('No se pudo abrir el recibo.')).toBeNull();
    expectNoDownload(container);
  });

  it('gives pdf.js a copy, so the same buffer can be opened again', async () => {
    fakeDocument(1);
    const data = bytes('%PDF-1.4');
    renderViewer({ data });

    await waitFor(() => expect(getDocument).toHaveBeenCalled());
    expect(getDocument.mock.calls[0][0].data.buffer).not.toBe(data);
    expect(data.byteLength).toBe(8);
  });

  it('shows «No se pudo abrir el recibo.» when the PDF could not be fetched', () => {
    const { container } = renderViewer({ data: null, error: true });

    expect(PDF_VIEWER_ERROR).toBe('No se pudo abrir el recibo.');
    expect(screen.getByRole('alert').textContent).toBe('No se pudo abrir el recibo.');
    expect(screen.queryByText('Cargando recibo…')).toBeNull();
    expect(container.querySelectorAll('canvas')).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Cerrar' })).toBeTruthy();
  });

  it('shows «No se pudo abrir el recibo.» when pdf.js cannot read the file', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    getDocument.mockReturnValue({ promise: Promise.reject(new Error('Invalid PDF structure')), destroy: vi.fn() });
    const { container } = renderViewer({ data: bytes('nope') });

    expect((await screen.findByRole('alert')).textContent).toBe('No se pudo abrir el recibo.');
    expect(screen.queryByText('Cargando recibo…')).toBeNull();
    expect(container.querySelectorAll('canvas')).toHaveLength(0);
  });

  it('«Cerrar» and Escape close it', () => {
    const { onClose } = renderViewer({ data: null });

    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('frees the pdf.js document when it closes', async () => {
    const { destroy } = fakeDocument(1);
    const { unmount, container } = renderViewer({ data: bytes('%PDF-1.4') });
    await waitFor(() => expect(container.querySelectorAll('canvas')).toHaveLength(1));

    await act(async () => unmount());
    expect(destroy).toHaveBeenCalled();
  });
});
