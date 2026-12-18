import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { api, setAuthToken } from '../config/api';
import { isCognitoMode } from '../config/amplify';

const AuthContext = createContext(null);
const STORAGE_KEY = 'warmthos_auth';

async function authApi() {
  return import('aws-amplify/auth');
}

function persist(token, user) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ token, user }));
}

async function syncProfile({ name, role } = {}) {
  try {
    const { data } = await api.get('/auth/me');
    return data.user;
  } catch {
    const { data } = await api.post('/auth/sync', { name, role });
    return data.user;
  }
}

export function AuthProvider({ children }) {
  const [token, setToken] = useState('');
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const logout = () => {
    setToken(''); setUser(null); setAuthToken(null); localStorage.removeItem(STORAGE_KEY);
    if (isCognitoMode) { authApi().then(({ signOut }) => signOut()).catch(() => {}); }
  };

  useEffect(() => {
    let active = true;
    let storedToken = '';
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.token) {
          storedToken = parsed.token;
          setAuthToken(parsed.token);
          setToken(parsed.token);
          setUser(parsed.user || null);
        }
      }
    } catch {}
    if (!storedToken) {
      setLoading(false);
      return undefined;
    }
    api.post('/auth/refresh').then(({ data }) => {
      if (!active) return;
      const nextToken = data.token || storedToken;
      setAuthToken(nextToken);
      setToken(nextToken);
      setUser(data.user || null);
      persist(nextToken, data.user || null);
    }).catch(() => {
      if (active) logout();
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function refreshSession() {
    const { data } = await api.post('/auth/refresh');
    const stored = (() => {
      try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}').token || ''; } catch { return ''; }
    })();
    const nextToken = data.token || token || stored;
    if (nextToken) setAuthToken(nextToken);
    setToken(nextToken || '');
    setUser(data.user || null);
    if (nextToken && data.user) persist(nextToken, data.user);
    return data.user;
  }

  async function applyCognitoSession(session, profileHints = {}) {
    const idToken = session?.tokens?.idToken?.toString();
    if (!idToken) throw new Error('Cognito did not return an ID token');
    setAuthToken(idToken);
    const profile = await syncProfile(profileHints);
    setToken(idToken); setUser(profile); persist(idToken, profile);
    return profile;
  }

  const login = async (email, password) => {
    if (isCognitoMode) {
      const { signIn } = await authApi();
      const result = await signIn({ username: email, password });
      const step = result?.nextStep?.signInStep;
      if (!result.isSignedIn) {
        if (step === 'CONFIRM_SIGN_UP') throw new Error('Account is not active. Contact an administrator.');
        if (step === 'CONFIRM_SIGN_IN_WITH_NEW_PASSWORD_REQUIRED') throw new Error('New password required. Contact an administrator.');
        if (step === 'CONFIRM_SIGN_IN_WITH_TOTP_CODE' || step === 'CONFIRM_SIGN_IN_WITH_SMS_CODE' || step === 'CONFIRM_SIGN_IN_WITH_EMAIL_CODE') throw new Error('Multi-factor verification is required.');
        throw new Error(`Additional sign-in step required: ${step || 'UNKNOWN'}`);
      }
      const { fetchAuthSession } = await authApi();
      const session = await fetchAuthSession();
      return applyCognitoSession(session, { name: email });
    }

    const { data } = await api.post('/auth/login', { email, password });
    setAuthToken(data.token); setToken(data.token); setUser(data.user);
    persist(data.token, data.user);
    return data.user;
  };

  const register = async (payload) => {
    if (isCognitoMode) {
      const { signUp } = await authApi();
      const result = await signUp({
        username: payload.email,
        password: payload.password,
        options: {
          userAttributes: {
            email: payload.email,
            name: payload.name,
            'custom:role': payload.role || 'CITIZEN',
          },
        },
      });
      if (!result.isSignUpComplete) {
        throw new Error('Account created but not active. Contact an administrator.');
      }
      return { email: payload.email, role: payload.role || 'CITIZEN' };
    }

    const { data } = await api.post('/auth/register', payload);
    if (data.token) {
      setAuthToken(data.token); setToken(data.token); setUser(data.user);
      persist(data.token, data.user);
    }
    return data;
  };

  const value = useMemo(
    () => ({ token, user, loading, login, register, logout, refreshSession, isAuthed: !!token && !!user, authMode: isCognitoMode ? 'aws' : 'local' }),
    [token, user, loading],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() { return useContext(AuthContext); }
