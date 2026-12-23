import { useSearchParams } from 'react-router-dom';
import { VOLVER_PARAM, safeVolver } from '../lib/returnPath';

/** The safe return path of the current tenant account screen (`?volver=`, SPEC 08); `/app/perfil` by default. */
export function useVolver() {
  const [params] = useSearchParams();
  return safeVolver(params.get(VOLVER_PARAM));
}
