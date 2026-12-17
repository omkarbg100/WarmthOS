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

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.token) {
          setToken(parsed.token);
          setAuthToken(parsed.token);
          setUser(parsed.user || null);
        }
      }
    } catch {}
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!token) { setLoading(false); return; }
    setAuthToken(token);
    api.get('/auth/me').then((r) => {
      setUser(r.data.user); persist(token, r.data.user);
    }).catch(() => { logout(); }).finally(()=>setLoading(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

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
        if (step === 'CONFIRM_SIGN_UP') return { needsVerification: true, email };
        if (step === 'CONFIRM_SIGN_IN_WITH_NEW_PASSWORD_REQUIRED') throw new Error('New password required; please reset your password.');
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
      return {
        needsVerification: !result.isSignUpComplete,
        email: payload.email,
        role: payload.role || 'CITIZEN',
      };
    }

    const { data } = await api.post('/auth/register', payload);
    if (data.token) {
      setAuthToken(data.token); setToken(data.token); setUser(data.user);
      persist(data.token, data.user);
    }
    return data;
  };

  const confirmEmail = async (email, code) => {
    const { confirmSignUp } = await authApi();
    await confirmSignUp({ username: email, confirmationCode: code });
    return true;
  };

  const resendVerification = async (email) => {
    const { resendSignUpCode } = await authApi();
    await resendSignUpCode({ username: email });
    return true;
  };

  const logout = () => {
    setToken(''); setUser(null); setAuthToken(null); localStorage.removeItem(STORAGE_KEY);
    if (isCognitoMode) { authApi().then(({ signOut }) => signOut()).catch(() => {}); }
  };

  const value = useMemo(
    () => ({ token, user, loading, login, register, confirmEmail, resendVerification, logout, isAuthed: !!token && !!user, authMode: isCognitoMode ? 'aws' : 'local' }),
    [token, user, loading],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() { return useContext(AuthContext); }
