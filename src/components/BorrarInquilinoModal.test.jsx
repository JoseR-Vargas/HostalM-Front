import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import BorrarInquilinoModal from './BorrarInquilinoModal';

const ANA = { _id: 'i2', nombre: 'Ana', apellido: 'Paz', dni: '30111222' };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const renderModal = (props = {}) => {
  const onClose = vi.fn();
  const onDeleted = vi.fn();
  render(<BorrarInquilinoModal token="abc" inquilino={ANA} onClose={onClose} onDeleted={onDeleted} {...props} />);
  return { onClose, onDeleted };
};
const dialog = () => document.querySelector('#borrarInquilinoModal');
// While pending the button also holds the spinner («loading»), so match by its text.
const confirmButton = () => within(dialog()).getByText('Borrar definitivamente', { selector: 'button' });

describe('BorrarInquilinoModal (SPEC 06)', () => {
  it('shows the title, the name with the DNI and the warning', () => {
    vi.spyOn(globalThis, 'fetch');
    renderModal();

    expect(dialog().classList.contains('show')).toBe(true);
    expect(within(dialog()).getByText('Borrar inquilino', { selector: '#borrarInquilinoModalTitle' })).toBeTruthy();
    expect(within(dialog()).getByText('Ana Paz (DNI 30111222)')).toBeTruthy();
    expect(within(dialog()).getByText('Se borran sus estadías y su cuenta. No se puede deshacer.')).toBeTruthy();
    expect(within(dialog()).getAllByRole('button').map((b) => b.textContent)).toEqual(['', 'Cancelar', 'Borrar definitivamente']);
  });

  it('is hidden without a tenant', () => {
    renderModal({ inquilino: null });
    expect(dialog().classList.contains('show')).toBe(false);
  });

  it('«Cancelar» closes without calling the API', () => {
    const fetch = vi.spyOn(globalThis, 'fetch');
    const { onClose, onDeleted } = renderModal();

    fireEvent.click(within(dialog()).getByRole('button', { name: 'Cancelar' }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onDeleted).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('«Borrar definitivamente» deletes the stay and is disabled while waiting', async () => {
    let resolve;
    const fetch = vi.spyOn(globalThis, 'fetch').mockReturnValue(new Promise((r) => (resolve = r)));
    const { onDeleted, onClose } = renderModal();

    fireEvent.click(confirmButton());
    await waitFor(() => expect(confirmButton().disabled).toBe(true));
    expect(onDeleted).not.toHaveBeenCalled();

    resolve(json({ success: true, message: 'Inquilino borrado', data: { estadiasBorradas: 1, cuentaBorrada: true } }));
    await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
    expect(onClose).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0];
    expect([new URL(url).pathname, init.method, init.headers.Authorization]).toEqual(['/api/inquilinos/i2', 'DELETE', 'Bearer abc']);
  });

  it('shows the API message inside the modal and lets the admin retry', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({ success: false, message: 'La estadía ya terminó' }, 409));
    const { onDeleted } = renderModal();

    fireEvent.click(confirmButton());

    expect((await within(dialog()).findByRole('alert')).textContent).toBe('La estadía ya terminó');
    expect(onDeleted).not.toHaveBeenCalled();
    expect(dialog().classList.contains('show')).toBe(true);
    expect(confirmButton().disabled).toBe(false);
  });

  it('forgets the previous error when opened for another tenant', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({ success: false, message: 'Inquilino no encontrado' }, 404));
    const props = { token: 'abc', onClose: vi.fn(), onDeleted: vi.fn() };
    const { rerender } = render(<BorrarInquilinoModal {...props} inquilino={ANA} />);
    fireEvent.click(confirmButton());
    await within(dialog()).findByRole('alert');

    rerender(<BorrarInquilinoModal {...props} inquilino={null} />);
    rerender(<BorrarInquilinoModal {...props} inquilino={{ ...ANA, _id: 'i9', nombre: 'Luis' }} />);

    expect(screen.queryByRole('alert')).toBeNull();
    expect(within(dialog()).getByText('Luis Paz (DNI 30111222)')).toBeTruthy();
  });
});
