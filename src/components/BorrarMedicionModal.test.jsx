import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import BorrarMedicionModal from './BorrarMedicionModal';

const CALCULO = { _id: 'c1', nombre: 'Ana', apellido: 'Pérez', fechaRegistro: '2026-12-24T14:03:00.000Z' };
const BODY = '¿Borrar la medición de Ana Pérez del 24/12/2026? Se borran también sus fotos. No se puede deshacer.';
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const renderModal = (props = {}) => {
  const onClose = vi.fn();
  const onDeleted = vi.fn();
  render(<BorrarMedicionModal token="abc" calculo={CALCULO} onClose={onClose} onDeleted={onDeleted} {...props} />);
  return { onClose, onDeleted };
};
const dialog = () => document.querySelector('#borrarMedicionModal');
const buttons = () => within(dialog()).getAllByRole('button').map((b) => b.textContent);
// The confirm button is the last one: «Borrar», or «Borrando…» while the request is pending.
const confirmButton = () => within(dialog()).getAllByRole('button').at(-1);

describe('BorrarMedicionModal (SPEC 18)', () => {
  it('shows the title, the name with the date and the warning', () => {
    vi.spyOn(globalThis, 'fetch');
    renderModal();

    expect(dialog().classList.contains('show')).toBe(true);
    expect(within(dialog()).getByText('Borrar medición', { selector: '#borrarMedicionModalTitle' })).toBeTruthy();
    expect(within(dialog()).getByText(BODY)).toBeTruthy();
    expect(buttons()).toEqual(['', 'Cancelar', 'Borrar']);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('shows the date in dd/mm/aaaa on the hostal day, from createdAt when there is no fechaRegistro', () => {
    renderModal({ calculo: { ...CALCULO, fechaRegistro: undefined, createdAt: '2026-03-01T02:00:00.000Z' } });
    expect(
      within(dialog()).getByText(
        '¿Borrar la medición de Ana Pérez del 28/02/2026? Se borran también sus fotos. No se puede deshacer.',
      ),
    ).toBeTruthy();
  });

  it('is hidden without a reading', () => {
    renderModal({ calculo: null });
    expect(dialog().classList.contains('show')).toBe(false);
  });

  it.each([
    ['«Cancelar»', () => fireEvent.click(within(dialog()).getByRole('button', { name: 'Cancelar' }))],
    ['the X', () => fireEvent.click(within(dialog()).getByRole('button', { name: 'Close' }))],
    ['Escape', () => fireEvent.keyDown(document, { key: 'Escape' })],
  ])('%s closes without calling the API', (_, close) => {
    const fetch = vi.spyOn(globalThis, 'fetch');
    const { onClose, onDeleted } = renderModal();

    close();

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onDeleted).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('«Borrar» deletes the reading and says «Borrando…» disabled while waiting', async () => {
    let resolve;
    const fetch = vi.spyOn(globalThis, 'fetch').mockReturnValue(new Promise((r) => (resolve = r)));
    const { onDeleted, onClose } = renderModal();

    fireEvent.click(confirmButton());
    await waitFor(() => expect(confirmButton().disabled).toBe(true));
    expect(confirmButton().textContent).toBe('Borrando…');
    expect(onDeleted).not.toHaveBeenCalled();

    resolve(json({ success: true, message: 'Medición borrada' }));
    await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
    expect(onDeleted).toHaveBeenCalledWith(CALCULO);
    expect(onClose).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0];
    expect([new URL(url).pathname, init.method, init.headers.Authorization]).toEqual([
      '/api/calculos-medidor/c1',
      'DELETE',
      'Bearer abc',
    ]);
  });

  it('shows the backend message inside the modal and lets the admin retry', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({ success: false, message: 'Medición no encontrada' }, 404));
    const { onDeleted, onClose } = renderModal();

    fireEvent.click(confirmButton());

    expect((await within(dialog()).findByRole('alert')).textContent).toBe('Medición no encontrada');
    expect(onDeleted).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(dialog().classList.contains('show')).toBe(true);
    expect(confirmButton().disabled).toBe(false);
    expect(confirmButton().textContent).toBe('Borrar');
  });

  it('forgets the previous error when opened for another reading', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({ success: false, message: 'Id inválido' }, 400));
    const props = { token: 'abc', onClose: vi.fn(), onDeleted: vi.fn() };
    const { rerender } = render(<BorrarMedicionModal {...props} calculo={CALCULO} />);
    fireEvent.click(confirmButton());
    await within(dialog()).findByRole('alert');

    rerender(<BorrarMedicionModal {...props} calculo={null} />);
    rerender(<BorrarMedicionModal {...props} calculo={{ ...CALCULO, _id: 'c9', nombre: 'Luis' }} />);

    expect(screen.queryByRole('alert')).toBeNull();
    expect(
      within(dialog()).getByText('¿Borrar la medición de Luis Pérez del 24/12/2026? Se borran también sus fotos. No se puede deshacer.'),
    ).toBeTruthy();
  });
});
