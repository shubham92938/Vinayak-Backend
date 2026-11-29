import { initializeApp, cert, getApps, type App } from 'firebase-admin/app';
import { getStorage, type Storage } from 'firebase-admin/storage';
import { env, firebaseConfigured } from './env.js';
import logger from './logger.js';

let firebaseApp: App | null = null;
let storage: Storage | null = null;

/**
 * Lazily initialise the Firebase Admin SDK (Storage only).
 * Credentials come from environment variables and are never exposed to the
 * client. When Firebase is not configured this returns null and the storage
 * adapter falls back to local disk (development only).
 */
export function getFirebaseStorage(): Storage | null {
  if (!firebaseConfigured) return null;
  if (storage) return storage;

  firebaseApp =
    getApps()[0] ??
    initializeApp({
      credential: cert({
        projectId: env.FIREBASE_PROJECT_ID,
        clientEmail: env.FIREBASE_CLIENT_EMAIL,
        // Env values usually contain escaped newlines; normalise them.
        privateKey: (env.FIREBASE_PRIVATE_KEY ?? '').replace(/\\n/g, '\n'),
      }),
      storageBucket: env.FIREBASE_STORAGE_BUCKET,
    });
  storage = getStorage(firebaseApp);
  logger.info('Firebase Admin SDK initialised (Storage)');
  return storage;
}

export function isFirebaseConfigured(): boolean {
  return firebaseConfigured;
}
