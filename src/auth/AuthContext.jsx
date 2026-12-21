import { createContext, useCallback, useMemo, useState } from 'react';
import { authenticate, prewarmBackend } from './authApi';
import { clearToken, getToken, setToken as storeToken } from './tokenStorage';

const SLOW_LOGIN_MS = 4500;

export const AuthContext = createContext(null);

/**
 * Holds the admin session. The token lives in sessionStorage in a browser tab (cleared when the tab
 * closes) and in localStorage inside the installed app (see `tokenStorage.js`). An expired JWT is
 * dropped when the app opens; otherwise only the token's presence is checked, as in the original app.
 */
export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => getToken());

  /**
   * Resolves to `{ success: true }` or `{ success: false, message }`.
   * `onSlow` is called when the server takes longer than 4.5s to answer,
   * so the UI can show the "waiting for the server" text.
   */
  const login = useCallback(async (email, password, { onSlow } = {}) => {
    const slowTimer = onSlow ? setTimeout(onSlow, SLOW_LOGIN_MS) : null;
    try {
      const result = await authenticate({ email, password });
      if (!result.success) return result;

      storeToken(result.token);
      setToken(result.token);
      return { success: true };
    } finally {
      if (slowTimer) clearTimeout(slowTimer);
    }
  }, []);

  const logout = useCallback(() => {
    clearToken();
    setToken(null);
  }, []);

  const value = useMemo(
    () => ({
      token,
      isAuthenticated: Boolean(token),
      login,
      logout,
      prewarm: prewarmBackend,
    }),
    [token, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
