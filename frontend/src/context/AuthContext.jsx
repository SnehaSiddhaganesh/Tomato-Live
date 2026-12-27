import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { apiRequest, clearSession, getStoredSession, storeSession } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(getStoredSession);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const handleUnauthorized = () => {
      clearSession();
      setSession(null);
      setError('Your session has expired. Please log in again.');
    };
    window.addEventListener('tomato-live:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('tomato-live:unauthorized', handleUnauthorized);
  }, []);

  const login = async (credentials) => {
    setLoading(true);
    setError('');
    try {
      const response = await apiRequest('/auth/login', { method: 'POST', body: credentials });
      storeSession(response.data);
      setSession(response.data);
      return response.data;
    } catch (err) {
      setError(err.message);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const register = async (credentials) => {
    setLoading(true);
    setError('');
    try {
      const response = await apiRequest('/auth/register', { method: 'POST', body: credentials });
      storeSession(response.data);
      setSession(response.data);
      return response.data;
    } catch (err) {
      setError(err.message);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const logout = () => {
    clearSession();
    setSession(null);
  };

  const value = useMemo(() => ({
    session,
    user: session?.user ?? null,
    token: session?.accessToken ?? null,
    loading,
    error,
    login,
    register,
    logout,
  }), [session, loading, error]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
