import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, firebaseSignIn, firebaseSignOut, firebaseResetPassword } from '../lib/firebase';
import { api, ApiError } from '../services/api';
import { fetchMyFirestoreProfile } from '../services/firestoreUsers';
import type { HealthStatus, UserProfile } from '../types';

interface AuthContextValue {
  user: UserProfile | null;
  health: HealthStatus | null;
  loading: boolean;
  isDemoData: boolean;
  usingDirectFirebase: boolean;
  login: (email: string, password: string, rememberMe: boolean) => Promise<void>;
  logout: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<string>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function mapFirebaseAuthError(code?: string): string {
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
    case 'auth/invalid-email':
      return 'Invalid login credentials';
    case 'auth/operation-not-allowed':
    case 'auth/configuration-not-found':
    case 'auth/unauthorized-domain':
    case 'auth/invalid-api-key':
    case 'auth/api-key-not-valid.-please-pass-a-valid-api-key.':
      return 'Authentication service is temporarily unavailable. Please contact the hospital administrator.';
    case 'auth/network-request-failed':
      return 'Network error while signing in. Please check your internet connection and try again.';
    case 'auth/user-disabled':
      return 'Your account is currently inactive. Please contact the hospital administrator.';
    case 'auth/too-many-requests':
      return 'Too many unsuccessful attempts. Please wait briefly and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this official email already exists.';
    default:
      return 'Unable to sign in. Please contact the hospital administrator.';
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const healthRef = useRef<HealthStatus | null>(null);
  const [loading, setLoading] = useState(true);

  const loadHealth = useCallback(async (): Promise<HealthStatus | null> => {
    try {
      const h = await api.health();
      healthRef.current = h;
      setHealth(h);
      return h;
    } catch {
      healthRef.current = null;
      setHealth(null);
      return null;
    }
  }, []);

  const loadProfileForCurrentAuth = useCallback(
    async (uid: string, currentHealth: HealthStatus | null): Promise<UserProfile> => {
      // Preferred: verify via FastAPI + Firebase Admin SDK when configured
      if (currentHealth?.firebaseAdminConfigured) {
        const res = await api.get<{ user: UserProfile }>('/auth/me');
        return res.user;
      }
      // Direct Firebase Auth + Cloud Firestore profile fetch (medsync-12a3e)
      return fetchMyFirestoreProfile(uid);
    },
    []
  );

  const refreshProfile = useCallback(async () => {
    const fbUser = auth.currentUser;
    if (!fbUser) return;
    const h = healthRef.current || (await loadHealth());
    const profile = await loadProfileForCurrentAuth(fbUser.uid, h);
    setUser(profile);
  }, [loadHealth, loadProfileForCurrentAuth]);

  useEffect(() => {
    let active = true;

    // Warm up backend health in the background without blocking Firebase Auth startup
    // (prevents Render free-tier cold starts from freezing the initial loading screen).
    void loadHealth();

    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!active) return;
      if (fbUser) {
        try {
          const profile = await loadProfileForCurrentAuth(fbUser.uid, healthRef.current);
          if (active) setUser(profile);
        } catch {
          await firebaseSignOut().catch(() => {});
          if (active) setUser(null);
        } finally {
          if (active) setLoading(false);
        }
        return;
      }
      if (active) {
        setUser(null);
        setLoading(false);
      }
    });

    return () => {
      active = false;
      unsub();
    };
  }, [loadHealth, loadProfileForCurrentAuth]);

  const login = async (email: string, password: string, rememberMe: boolean) => {
    const cleanEmail = email.trim().toLowerCase();
    // Use already-loaded health state immediately; trigger background refresh if not loaded yet.
    const currentHealth = healthRef.current;
    if (!currentHealth) {
      void loadHealth();
    }

    try {
      const cred = await firebaseSignIn(cleanEmail, password, rememberMe);
      const profile = await loadProfileForCurrentAuth(cred.user.uid, currentHealth);
      setUser(profile);
    } catch (err: any) {
      console.error('[MedSync Auth Error]', err?.code, err?.message);
      await firebaseSignOut().catch(() => {});
      if (err instanceof ApiError) {
        throw new Error(err.message);
      }
      if (err?.code && String(err.code).startsWith('auth/')) {
        throw new Error(mapFirebaseAuthError(err.code));
      }
      if (err?.code === 'permission-denied') {
        throw new Error(
          'Unable to load your account profile. Please contact the hospital administrator.'
        );
      }
      throw new Error(err?.message || 'Unable to sign in. Please try again.');
    }
  };

  const logout = async () => {
    await firebaseSignOut().catch(() => {});
    setUser(null);
  };

  const requestPasswordReset = async (email: string): Promise<string> => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) throw new Error('Enter your official hospital email address first.');
    try {
      await firebaseResetPassword(cleanEmail);
    } catch {
      // Do not reveal whether arbitrary emails exist
    }
    return 'If this official email is registered, a password reset link has been sent.';
  };

  const usingDirectFirebase = !health?.firebaseAdminConfigured;

  return (
    <AuthContext.Provider
      value={{
        user,
        health,
        loading,
        isDemoData: false,
        usingDirectFirebase,
        login,
        logout,
        requestPasswordReset,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
