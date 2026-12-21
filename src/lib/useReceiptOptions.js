import { useEffect, useState } from 'react';
import { useAuth } from '../auth/useAuth';
import { buildReceiptOptions } from './inquilinos';
import { fetchSedes } from './sedes';

export const RECEIPT_OPTIONS_ERROR = 'No se pudieron cargar los inquilinos; podés completar los datos a mano';

const EMPTY = { clientes: [], propiedades: [], error: '' };

/**
 * Options of the receipt «Cliente» and «Propiedad» comboboxes, loaded once from GET /api/sedes.
 * When the request fails the options stay empty and `error` explains that the form still works by hand.
 */
export function useReceiptOptions() {
  const { token } = useAuth();
  const [state, setState] = useState(EMPTY);

  useEffect(() => {
    let active = true;
    fetchSedes(token)
      .then((sedes) => {
        if (active) setState({ ...buildReceiptOptions(sedes), error: '' });
      })
      .catch(() => {
        if (active) setState({ ...EMPTY, error: RECEIPT_OPTIONS_ERROR });
      });
    return () => {
      active = false;
    };
  }, [token]);

  return state;
}
