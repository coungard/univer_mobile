import 'react-native-get-random-values';
import * as Keychain from 'react-native-keychain';
import { createMMKV } from 'react-native-mmkv';
import { create } from 'zustand';
import { decodeAccessToken, primaryRole } from '../auth/jwt';
import { env } from '../config/env';
import { queryClient } from './queryClient';

declare const crypto: { getRandomValues(bytes: Uint8Array): Uint8Array };

const service = 'univer.offline.v1';
const allowed = new Set([
  'students', 'teachers', 'groups', 'universities', 'faculties', 'departments', 'studyYears',
  'semesters', 'weekScheduleCycles', 'pairs', 'bellScheduleEntries', 'lectures', 'attendance',
  'character', 'classmates', 'courses', 'enrollments',
]);
const retention = 190 * 86400000;
export const useConnection = create(() => ({ disconnected: false, unavailable: false, savedAt: 0, storageError: false }));
// Слушатель AppState в MMKV обращается к экземпляру после возврата из браузера.
// Удаление нативного хранилища оставляло слушателю недействительный указатель (#113).
let instance: ReturnType<typeof createMMKV> | undefined;
let disk: ReturnType<typeof createMMKV> | undefined;

function randomKey() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, '0')).join('');
}

let unsubscribe: (() => void) | undefined;
let epoch = 0;
export const sessionEpoch = () => epoch;

export function resetOffline() {
  epoch++;
  unsubscribe?.();
  unsubscribe = undefined;
  try {
    if (disk) {
      disk.clearAll();
      disk.encrypt(randomKey(), 'AES-256');
    }
  } catch {
    useConnection.setState({ storageError: true });
  } finally {
    disk = undefined;
    queryClient.clear();
    useConnection.setState({ savedAt: 0, unavailable: false });
  }
}

export async function eraseOffline() {
  try {
    resetOffline();
  } finally {
    await Keychain.resetGenericPassword({ service }).catch(() => false);
  }
}

export async function openOffline(token: string) {
  const claims = decodeAccessToken(token);
  const role = primaryRole(claims);
  if (!claims?.sub || !role) return;
  const owner = [env.apiBaseUrl, role, claims.sub].join('|');
  unsubscribe?.();
  unsubscribe = undefined;
  disk = undefined;
  const current = ++epoch;
  const schedule = role === 'TEACHER' ? 'teaching' : 'me';
  try {
    const saved = await Keychain.getGenericPassword({ service });
    if (current !== epoch) return;
    const restore = saved && saved.username === owner;
    const encryptionKey = saved && restore ? saved.password : randomKey();
    if (!restore) await Keychain.setGenericPassword(owner, encryptionKey, { service });
    if (current !== epoch) return;
    if (!instance) {
      instance = createMMKV({ id: service, encryptionKey, encryptionType: 'AES-256' });
    } else if (!restore || instance.getString('owner') !== owner) {
      instance.clearAll();
      instance.encrypt(encryptionKey, 'AES-256');
    }
    const store = instance;
    disk = store;
    useConnection.setState({ storageError: false });
    if (!restore || store.getString('owner') !== owner) {
      store.clearAll();
      store.set('owner', owner);
    }
    for (const key of store.getAllKeys()) {
      if (!key.startsWith('[')) continue;
      try {
        const parts = JSON.parse(key);
        const item = JSON.parse(store.getString(key) ?? '');
        const list = parts?.[0] === 'lectures' && ['me', 'teaching'].includes(parts[1]);
        if (!Array.isArray(parts) || !allowed.has(parts[0]) || !Number.isFinite(item.at) ||
            (list && (!Array.isArray(item.data) || item.data.some((row: { id?: string }) => !row?.id))) ||
            Date.now() - item.at > retention || item.data === undefined) {
          store.remove(key);
          continue;
        }
        queryClient.setQueryData(parts, item.data, { updatedAt: item.at });
        if (parts[0] === 'lectures' && parts[1] === schedule) useConnection.setState({ savedAt: item.at });
      } catch {
        store.remove(key);
      }
    }
    unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      if (current !== epoch || event.type !== 'updated' || event.action.type !== 'success') return;
      const { queryKey, state } = event.query;
      if (!allowed.has(String(queryKey[0])) || (event.action.manual && queryKey[0] === 'attendance')) return;
      try {
        if (queryKey[0] === 'students' && queryKey[1] === claims.sub) {
          const profile = state.data as { groupId?: string; universityId?: string };
          const scope = JSON.stringify([profile.universityId, profile.groupId]);
          if (store.contains('scope') && store.getString('scope') !== scope) {
            for (const prefix of ['lectures', 'attendance', 'classmates', 'pairs', 'weekScheduleCycles']) {
              queryClient.removeQueries({ queryKey: [prefix] });
              for (const name of store.getAllKeys()) {
                if (name.startsWith('["' + prefix + '"')) store.remove(name);
              }
            }
            useConnection.setState({ savedAt: 0 });
          }
          store.set('scope', scope);
        }
        store.set(JSON.stringify(queryKey), JSON.stringify({ at: state.dataUpdatedAt, data: state.data }));
        if (queryKey[0] === 'lectures' && queryKey[1] === schedule) {
          useConnection.setState({ savedAt: state.dataUpdatedAt, unavailable: false });
        }
      } catch {
        useConnection.setState({ storageError: true });
      }
    });
  } catch {
    useConnection.setState({ storageError: true });
  }
}

// Фотография и персонаж владельца остаются в том же зашифрованном хранилище.
export function localImage(url: string | undefined) {
  if (!url || !disk) return url;
  return disk.getString('img:' + url) ?? url;
}

export async function saveImage(slot: string, url?: string) {
  const current = epoch;
  const store = disk;
  if (!store) return;
  const previous = store.getString(slot);
  if (previous && previous !== url) store.remove('img:' + previous);
  if (!url || useConnection.getState().disconnected || store.contains('img:' + url)) return;
  store.set(slot, url);
  const res = await fetch(url);
  if (!res.ok) return;
  const blob = await res.blob();
  if (blob.size > 5 * 1024 * 1024 || !blob.type.startsWith('image/')) return;
  const reader = new FileReader();
  reader.onload = () => {
    if (current === epoch && store === disk && store.getString(slot) === url && typeof reader.result === 'string') {
      try {
        store.set('img:' + url, reader.result);
      } catch {
        useConnection.setState({ storageError: true });
      }
    }
  };
  reader.readAsDataURL(blob);
}
