import { useEffect, useState } from 'react';
import { useAuth } from '../auth/useAuth';
import { buildReceiptOptions } from './inquilinos';
import { fetchSedes } from './sedes';

export const RECEIPT_OPTIONS_ERROR = 'No se pudieron cargar los inquilinos; podés completar los datos a mano';

const EMPTY = { clientes: [], propiedades: [], error: '' };

/**
 * The SPEC 03 combobox options (`buildReceiptOptions`) where every option of a current tenant also fills
 * `inquilinoId`, the id of its stay: the receipt is then sent with it and saved for the tenant app (SPEC 19).
 * A free unit fills only the property.
 */
export function buildReceiptOptionsWithStay(sedes) {
  const { clientes, propiedades } = buildReceiptOptions(sedes);
  const stayByUnidad = new Map();
  for (const sede of Array.isArray(sedes) ? sedes : []) {
    for (const unidad of sede.unidades ?? []) {
      if (unidad.inquilino?._id) stayByUnidad.set(unidad._id, unidad.inquilino._id);
    }
  }
  const withStay = (option, inquilinoId) =>
    inquilinoId ? { ...option, fill: { ...option.fill, inquilinoId } } : option;
  return {
    clientes: clientes.map((option) => withStay(option, option.value)),
    propiedades: propiedades.map((option) => withStay(option, stayByUnidad.get(option.value))),
  };
}

/**
 * Options of the receipt «Cliente» and «Propiedad» comboboxes (`buildReceiptOptionsWithStay`), loaded once from
 * GET /api/sedes.
 * When the request fails the options stay empty and `error` explains that the form still works by hand.
 */
export function useReceiptOptions() {
  const { token } = useAuth();
  const [state, setState] = useState(EMPTY);

  useEffect(() => {
    let active = true;
    fetchSedes(token)
      .then((sedes) => {
        if (active) setState({ ...buildReceiptOptionsWithStay(sedes), error: '' });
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
