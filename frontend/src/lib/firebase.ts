import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  browserLocalPersistence,
  browserSessionPersistence,
  setPersistence,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  createUserWithEmailAndPassword,
  updateProfile,
} from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

export const isFirebaseWebConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId
);

const app = getApps().find((a) => a.name === '[DEFAULT]') || initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

// Secondary Firebase app used solely when provisioning new accounts from the authorized
// Admin/Resource Manager portal without signing out the currently active session.
function getProvisionerApp(): FirebaseApp {
  return (
    getApps().find((a) => a.name === 'medsync-user-provisioner') ||
    initializeApp(firebaseConfig, 'medsync-user-provisioner')
  );
}

export async function firebaseSignIn(email: string, password: string, rememberMe: boolean) {
  await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);
  return signInWithEmailAndPassword(auth, email, password);
}

export async function firebaseResetPassword(email: string) {
  return sendPasswordResetEmail(auth, email);
}

export async function firebaseSignOut() {
  return signOut(auth);
}

/**
 * Creates a Firebase Auth account using an isolated secondary app instance
 * so the currently signed-in Admin / Resource Manager remains authenticated.
 * The password is sent ONLY to Firebase Auth and is NEVER stored in Firestore.
 */
export async function firebaseCreateAuthUserIsolated(
  email: string,
  password: string,
  displayName: string
): Promise<string> {
  const secondaryApp = getProvisionerApp();
  const secondaryAuth = getAuth(secondaryApp);
  await setPersistence(secondaryAuth, browserSessionPersistence);
  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, email, password);
    if (displayName.trim()) {
      await updateProfile(cred.user, { displayName: displayName.trim() });
    }
    return cred.user.uid;
  } finally {
    await signOut(secondaryAuth).catch(() => {});
  }
}
