import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  writeBatch,
  getDocFromServer,
  query,
  limit,
  type Unsubscribe,
} from 'firebase/firestore';
import { getAuth } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

// Initialize Firebase using the provisioned project configuration
const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

const PENDING_MUTATIONS_KEY = 'gym_pending_mutations';
const MIGRATION_FLAG_KEY = `gym_cloud_migrated_v1_${firebaseConfig.firestoreDatabaseId}`;

const SYNC_COLLECTIONS: Array<{ key: string; maxDocs: number }> = [
  { key: 'gym_members', maxDocs: 1000 },
  { key: 'gym_trainers', maxDocs: 500 },
  { key: 'gym_attendance', maxDocs: 2000 },
  { key: 'gym_schedules', maxDocs: 500 },
  { key: 'gym_products', maxDocs: 500 },
  { key: 'gym_sales', maxDocs: 2000 },
  { key: 'gym_equipment', maxDocs: 500 },
  { key: 'gym_notifications', maxDocs: 500 },
  { key: 'gym_logs', maxDocs: 500 },
  { key: 'gym_sessions', maxDocs: 1000 },
];

export let isIncomingFirestoreUpdate = false;
export let isWipingDatabase = false;

let activeRealmDB: any = null;
let activeCleanup: (() => void) | null = null;
let isProcessingQueue = false;
let onlineHandler: (() => void) | null = null;

export function setIsWipingDatabase(val: boolean) {
  isWipingDatabase = val;
}

export interface PendingMutation {
  id: string;
  collection: string;
  docId: string;
  action: 'write' | 'delete';
  data?: any;
  timestamp: number;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
  };
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
    },
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  return errInfo;
}

/**
 * Recursively strips undefined values and non-finite numbers so Firestore
 * never rejects a document with "Unsupported field value: undefined".
 */
function sanitizeForFirestore(value: any): any {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : 0;
  }
  if (Array.isArray(value)) {
    return value
      .map(item => sanitizeForFirestore(item))
      .filter(item => item !== undefined);
  }
  if (typeof value === 'object') {
    const clean: Record<string, any> = {};
    for (const [k, v] of Object.entries(value)) {
      const sanitized = sanitizeForFirestore(v);
      if (sanitized !== undefined) {
        clean[k] = sanitized;
      }
    }
    return clean;
  }
  return value;
}

function getMigrationState(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(MIGRATION_FLAG_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function markCollectionMigrated(key: string) {
  try {
    const state = getMigrationState();
    state[key] = true;
    localStorage.setItem(MIGRATION_FLAG_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

function isCollectionMigrated(key: string): boolean {
  return Boolean(getMigrationState()[key]);
}

function readLocalCollection(key: string): any[] {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function updateRealmSyncStatus(status: 'connecting' | 'synced' | 'error', errorMsg: string = '') {
  if (!activeRealmDB) return;
  if (activeRealmDB.syncStatus === status && activeRealmDB.syncError === errorMsg) return;
  activeRealmDB.setSyncStatus(status, errorMsg);
}

export function getPendingMutations(): PendingMutation[] {
  try {
    const raw = localStorage.getItem(PENDING_MUTATIONS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function savePendingMutations(mutations: PendingMutation[]) {
  try {
    localStorage.setItem(PENDING_MUTATIONS_KEY, JSON.stringify(mutations));
  } catch (err) {
    console.warn('Could not persist pending sync mutations:', err);
  }
}

export function addPendingMutation(
  collectionName: string,
  docId: string,
  action: 'write' | 'delete',
  data?: any
) {
  if (!collectionName || !docId) return;
  const list = getPendingMutations().filter(
    m => !(m.collection === collectionName && m.docId === docId)
  );
  list.push({
    id: `${collectionName}:${docId}:${Date.now()}`,
    collection: collectionName,
    docId,
    action,
    data: data !== undefined ? sanitizeForFirestore(data) : undefined,
    timestamp: Date.now(),
  });
  savePendingMutations(list);
}

export function removePendingMutation(
  collectionName: string,
  docId: string,
  action: 'write' | 'delete'
) {
  const list = getPendingMutations().filter(
    m => !(m.collection === collectionName && m.docId === docId && m.action === action)
  );
  savePendingMutations(list);
}

export function mergeCloudAndPending(key: string, cloudItems: any[]): any[] {
  const pending = getPendingMutations()
    .filter(m => m.collection === key)
    .sort((a, b) => a.timestamp - b.timestamp);

  if (pending.length === 0) return cloudItems;

  const mergedMap = new Map<string, any>();
  cloudItems.forEach(item => {
    if (item && item.id) {
      mergedMap.set(item.id, item);
    }
  });

  pending.forEach(m => {
    if (m.action === 'delete') {
      mergedMap.delete(m.docId);
    } else if (m.action === 'write' && m.data) {
      mergedMap.set(m.docId, m.data);
    }
  });

  return Array.from(mergedMap.values());
}

export async function processPendingMutations() {
  if (isProcessingQueue) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

  const queue = getPendingMutations().sort((a, b) => a.timestamp - b.timestamp);
  if (queue.length === 0) return;

  isProcessingQueue = true;
  try {
    for (const mutation of queue) {
      const path = `${mutation.collection}/${mutation.docId}`;
      try {
        const docRef = doc(db, mutation.collection, mutation.docId);
        if (mutation.action === 'write' && mutation.data !== undefined) {
          await setDoc(docRef, sanitizeForFirestore(mutation.data), { merge: true });
        } else if (mutation.action === 'delete') {
          await deleteDoc(docRef);
        }
        removePendingMutation(mutation.collection, mutation.docId, mutation.action);
      } catch (err: any) {
        handleFirestoreError(
          err,
          mutation.action === 'delete' ? OperationType.DELETE : OperationType.WRITE,
          path
        );
        updateRealmSyncStatus('error', err?.message || 'Sync write failed');
        // Stop retrying immediately if network is unavailable
        const msg = String(err?.message || '').toLowerCase();
        if (msg.includes('offline') || msg.includes('unavailable') || msg.includes('network')) {
          break;
        }
      }
    }
    if (getPendingMutations().length === 0) {
      updateRealmSyncStatus('synced', '');
    }
  } finally {
    isProcessingQueue = false;
  }
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes('the client is offline')) {
      console.warn('Firestore client is currently offline; changes will sync once online.');
    }
  }
}

/**
 * Starts bi-directional real-time Cloud Firestore synchronization across all
 * devices opening the app. Returns an unsubscribe cleanup function.
 */
export function startRealtimeSync(realmDBInstance: any): () => void {
  if (activeCleanup) {
    activeCleanup();
    activeCleanup = null;
  }

  activeRealmDB = realmDBInstance;
  updateRealmSyncStatus('connecting', '');

  testConnection();

  const unsubscribers: Unsubscribe[] = [];
  let hasInitialSnapshot = false;

  // Flush any offline edits queued from a previous session
  processPendingMutations();

  // 1. Subscribe to all document list collections
  SYNC_COLLECTIONS.forEach(({ key, maxDocs }) => {
    const colQuery = query(collection(db, key), limit(maxDocs));

    const unsub = onSnapshot(
      colQuery,
      (snapshot) => {
        hasInitialSnapshot = true;
        const cloudItems = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
        const localItems = readLocalCollection(key);

        // One-time safe migration: if cloud collection is completely empty on first connect
        // and this device already holds local records, upload them to the cloud instead of wiping them.
        if (
          snapshot.empty &&
          !isWipingDatabase &&
          !isCollectionMigrated(key) &&
          localItems.length > 0 &&
          key !== 'gym_notifications'
        ) {
          markCollectionMigrated(key);
          syncLocalToFirestore(key, localItems);
          updateRealmSyncStatus('synced', '');
          return;
        }

        markCollectionMigrated(key);

        const merged = mergeCloudAndPending(key, cloudItems);
        isIncomingFirestoreUpdate = true;
        try {
          localStorage.setItem(key, JSON.stringify(merged));
          if (activeRealmDB) {
            activeRealmDB.notifyReactOnly();
          }
        } finally {
          isIncomingFirestoreUpdate = false;
        }

        updateRealmSyncStatus('synced', '');
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, key);
        updateRealmSyncStatus('error', error.message || 'Realtime sync error');
      }
    );

    unsubscribers.push(unsub);
  });

  // 2. Subscribe to centralized settings doc ('gym_settings/default')
  const settingsRef = doc(db, 'gym_settings', 'default');
  const unsubSettings = onSnapshot(
    settingsRef,
    (snap) => {
      hasInitialSnapshot = true;
      if (!snap.exists()) {
        if (!isWipingDatabase && !isCollectionMigrated('gym_settings')) {
          markCollectionMigrated('gym_settings');
          const rawLocal = localStorage.getItem('gym_settings');
          if (rawLocal) {
            try {
              const parsed = JSON.parse(rawLocal);
              if (parsed && typeof parsed === 'object') {
                syncDocToFirestore('gym_settings', 'default', parsed);
              }
            } catch {
              // ignore invalid local JSON
            }
          }
        }
        updateRealmSyncStatus('synced', '');
        return;
      }

      markCollectionMigrated('gym_settings');

      const pendingSettings = getPendingMutations().find(
        m => m.collection === 'gym_settings' && m.docId === 'default' && m.action === 'write'
      );
      const nextSettings = pendingSettings?.data ?? snap.data();

      isIncomingFirestoreUpdate = true;
      try {
        localStorage.setItem('gym_settings', JSON.stringify(nextSettings));
        if (activeRealmDB) {
          activeRealmDB.notifyReactOnly();
        }
      } finally {
        isIncomingFirestoreUpdate = false;
      }

      updateRealmSyncStatus('synced', '');
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, 'gym_settings/default');
      updateRealmSyncStatus('error', error.message || 'Settings sync error');
    }
  );
  unsubscribers.push(unsubSettings);

  // 3. Automatically flush pending offline writes when the device reconnects
  onlineHandler = () => {
    processPendingMutations();
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('online', onlineHandler);
  }

  // Ensure initial status resolves if cached snapshots are quiet
  const fallbackTimer = setTimeout(() => {
    if (!hasInitialSnapshot && activeRealmDB?.syncStatus === 'connecting') {
      updateRealmSyncStatus('synced', '');
    }
  }, 4000);

  activeCleanup = () => {
    clearTimeout(fallbackTimer);
    unsubscribers.forEach(unsub => unsub());
    if (typeof window !== 'undefined' && onlineHandler) {
      window.removeEventListener('online', onlineHandler);
      onlineHandler = null;
    }
  };

  return activeCleanup;
}

export async function syncDocToFirestore(key: string, docId: string, data: any) {
  if (isIncomingFirestoreUpdate) return;
  if (!key || !docId || data === undefined) return;

  const cleanData = sanitizeForFirestore(data);
  if (cleanData === undefined) return;

  // Record optimistically so immediate snapshots don't flash stale data
  addPendingMutation(key, docId, 'write', cleanData);

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return;
  }

  try {
    const docRef = doc(db, key, docId);
    await setDoc(docRef, cleanData, { merge: true });
    removePendingMutation(key, docId, 'write');
    updateRealmSyncStatus('synced', '');
  } catch (err: any) {
    handleFirestoreError(err, OperationType.WRITE, `${key}/${docId}`);
    updateRealmSyncStatus('error', err?.message || 'Failed to sync document');
  }
}

export async function deleteDocFromFirestore(key: string, docId: string) {
  if (isIncomingFirestoreUpdate) return;
  if (!key || !docId) return;

  addPendingMutation(key, docId, 'delete');

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return;
  }

  try {
    const docRef = doc(db, key, docId);
    await deleteDoc(docRef);
    removePendingMutation(key, docId, 'delete');
    updateRealmSyncStatus('synced', '');
  } catch (err: any) {
    handleFirestoreError(err, OperationType.DELETE, `${key}/${docId}`);
    updateRealmSyncStatus('error', err?.message || 'Failed to delete document');
  }
}

export async function deleteDocsFromFirestoreBatch(key: string, docIds: string[]) {
  if (isIncomingFirestoreUpdate) return;
  if (!key || !Array.isArray(docIds) || docIds.length === 0) return;

  const validIds = docIds.filter((id): id is string => typeof id === 'string' && id.length > 0);
  if (validIds.length === 0) return;

  const CHUNK_SIZE = 400;
  for (let i = 0; i < validIds.length; i += CHUNK_SIZE) {
    const chunk = validIds.slice(i, i + CHUNK_SIZE);
    try {
      const batch = writeBatch(db);
      chunk.forEach(id => {
        batch.delete(doc(db, key, id));
      });
      await batch.commit();
      chunk.forEach(id => {
        removePendingMutation(key, id, 'delete');
      });
    } catch (err: any) {
      handleFirestoreError(err, OperationType.DELETE, `${key} (batch)`);
      updateRealmSyncStatus('error', err?.message || 'Batch delete failed');
    }
  }
}

export async function syncLocalToFirestore(key: string, list: any[]) {
  if (isIncomingFirestoreUpdate) return;
  if (!key || !Array.isArray(list) || list.length === 0) return;

  const validItems = list.filter(item => item && typeof item.id === 'string' && item.id.length > 0);
  if (validItems.length === 0) return;

  const CHUNK_SIZE = 400;
  for (let i = 0; i < validItems.length; i += CHUNK_SIZE) {
    const chunk = validItems.slice(i, i + CHUNK_SIZE);
    try {
      const batch = writeBatch(db);
      chunk.forEach(item => {
        const cleanItem = sanitizeForFirestore(item);
        batch.set(doc(db, key, item.id), cleanItem, { merge: true });
      });
      await batch.commit();
    } catch (err: any) {
      handleFirestoreError(err, OperationType.WRITE, `${key} (batch)`);
      chunk.forEach(item => {
        addPendingMutation(key, item.id, 'write', item);
      });
      updateRealmSyncStatus('error', err?.message || 'Batch sync failed');
    }
  }
}
