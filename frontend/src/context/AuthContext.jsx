import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { api, setAuthToken } from '../config/api';

const AuthContext = createContext(null);
const STORAGE_KEY = 'warmthos_auth';

export function AuthProvider({ children }) {
  const [token, setToken] = useState('');
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.token) { setToken(parsed.token); setAuthToken(parsed.token); setUser(parsed.user || null); }
      }
    } catch {}
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!token) { setLoading(false); return; }
    setAuthToken(token);
    api.get('/auth/me').then((r) => {
      setUser(r.data.user); localStorage.setItem(STORAGE_KEY, JSON.stringify({ token, user: r.data.user }));
    }).catch(() => { logout(); }).finally(()=>setLoading(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const login = async (email, password) => {
    const { data } = await api.post('/auth/login', { email, password });
    setAuthToken(data.token); setToken(data.token); setUser(data.user);
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ token: data.token, user: data.user }));
    return data.user;
  };

  const register = async (payload) => {
    const { data } = await api.post('/auth/register', payload);
    if (data.token) {
      setAuthToken(data.token); setToken(data.token); setUser(data.user);
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ token: data.token, user: data.user }));
    }
    return data;
  };

  const logout = () => {
    setToken(''); setUser(null); setAuthToken(null); localStorage.removeItem(STORAGE_KEY);
  };

  const value = useMemo(() => ({ token, user, loading, login, register, logout, isAuthed: !!token && !!user }), [token, user, loading]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() { return useContext(AuthContext); }
