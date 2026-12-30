import * as Keychain from 'react-native-keychain';
import { createMMKV, deleteMMKV } from 'react-native-mmkv';
import { apiClient, isRevoked } from '../src/api/client';
import { eraseOffline, openOffline, useConnection } from '../src/api/offline';
import { fetchAllPages } from '../src/api/pagination';
import { queryClient } from '../src/api/queryClient';
import type { LectureDto, Page } from '../src/api/types';
import { localWeek, lessonStatus } from '../src/features/schedule/weekParity';
import { env } from '../src/config/env';

jest.mock('../src/auth/authService', () => ({}));

const values = new Map<string, string>();
const disk = {
  encrypt: jest.fn(),
  contains: (key: string) => values.has(key),
  clearAll: () => values.clear(),
  getAllKeys: () => [...values.keys()],
  getString: (key: string) => values.get(key),
  remove: (key: string) => values.delete(key),
  set: (key: string, value: string) => values.set(key, value),
};

beforeAll(() => {
  Object.defineProperty(globalThis, 'crypto', { configurable: true, value: require('crypto').webcrypto });
});

beforeEach(() => {
  jest.mocked(createMMKV).mockReturnValue(disk as unknown as ReturnType<typeof createMMKV>);
});
afterEach(async () => { await eraseOffline(); });

test('после выхода новый вход меняет ключ, сохраняя нативный экземпляр MMKV (#113)', async () => {
  const token = 'eyJhbGciOiJub25lIn0.eyJzdWIiOiJ0ZXN0IiwicmVhbG1fYWNjZXNzIjp7InJvbGVzIjpbIlJPTEVfU1RVREVOVCJdfX0.';
  jest.mocked(Keychain.getGenericPassword).mockResolvedValue(false);
  await openOffline(token);
  queryClient.setQueryData(['students', 'test'], { groupId: 'old' });
  expect(values.has('["students","test"]')).toBe(true);
  await eraseOffline();
  await eraseOffline();
  await openOffline(token);
  expect(deleteMMKV).not.toHaveBeenCalled();
  expect(createMMKV).toHaveBeenCalledTimes(1);
  expect(disk.encrypt).toHaveBeenLastCalledWith(jest.mocked(Keychain.setGenericPassword).mock.calls.at(-1)?.[1], 'AES-256');
  expect(useConnection.getState().storageError).toBe(false);
  expect(queryClient.getQueryData(['students', 'test'])).toBeUndefined();
});

test.each([
  ['STUDENT', 'me', 'eyJhbGciOiJub25lIn0.eyJzdWIiOiJ0ZXN0IiwicmVhbG1fYWNjZXNzIjp7InJvbGVzIjpbIlJPTEVfU1RVREVOVCJdfX0.'],
  ['TEACHER', 'teaching', 'eyJhbGciOiJub25lIn0.eyJzdWIiOiJ0ZXN0IiwicmVhbG1fYWNjZXNzIjp7InJvbGVzIjpbIlJPTEVfVEVBQ0hFUiJdfX0.'],
])('восстанавливает расписание %s и сохраняет его при обрыве связи', async (role, kind, token) => {
  const owner = [env.apiBaseUrl, role, 'test'].join('|');
  values.set('owner', owner);
  values.set('["broken"]', '{');
  jest.mocked(Keychain.getGenericPassword).mockResolvedValue({
    username: owner, password: 'key', service: 'test',
  } as Keychain.UserCredentials);
  const queryKey = ['lectures', kind];
  await openOffline(token);
  const items = [{ id: 'later-week' }];
  await queryClient.fetchQuery({ queryKey, queryFn: async () => items });
  expect(useConnection.getState().savedAt).toBeGreaterThan(0);
  queryClient.clear();
  await openOffline(token);
  expect(queryClient.getQueryData(queryKey)).toEqual(items);
  expect(values.has('["broken"]')).toBe(false);
  await expect(queryClient.fetchQuery({ queryKey, staleTime: 0, retry: false,
    queryFn: async () => { throw new Error('offline'); },
  })).rejects.toThrow('offline');
  expect(queryClient.getQueryData(queryKey)).toEqual(items);
  await queryClient.fetchQuery({ queryKey, staleTime: 0, queryFn: async () => [] });
  expect(queryClient.getQueryData(queryKey)).toEqual([]);
  if (role === 'STUDENT') {
    queryClient.setQueryData(['students', 'test'], { groupId: 'old' });
    queryClient.setQueryData(['classmates', 'test', 'old'], [{ id: 'old-peer' }]);
    queryClient.setQueryData(['students', 'test'], { groupId: 'new' });
    expect(queryClient.getQueryData(queryKey)).toBeUndefined();
    expect(queryClient.getQueryData(['classmates', 'test', 'old'])).toBeUndefined();
    expect(values.has(JSON.stringify(queryKey))).toBe(false);
    expect(useConnection.getState().savedAt).toBe(0);
    expect(useConnection.getState().storageError).toBe(false);
  }
  await eraseOffline();
  expect(values.size).toBe(0);
  expect(queryClient.getQueryData(queryKey)).toBeUndefined();
});

test('прерванная пагинация не возвращает часть расписания', async () => {
  await expect(fetchAllPages(async (page) => {
    if (page) throw new Error('offline');
    return { content: [1], last: false } as Page<number>;
  })).rejects.toThrow('offline');
});

test('отличает отказ Keycloak от временного сбоя', () => {
  expect(isRevoked({ code: 'invalid_grant' })).toBe(true);
  expect(isRevoked({ code: 'token_refresh_failed', message: 'timeout' })).toBe(false);
});

test('неполная первая неделя и следующая пара', () => {
  expect(localWeek('2026-09-02', '2027-01-31', '2026-08-31').weekNumber).toBe(1);
  expect(localWeek('2026-09-02', '2027-01-31', '2026-09-07').weekParity).toBe('EVEN');
  expect(localWeek('2026-09-02', '2027-01-31', '2027-02-01').inSemester).toBe(false);
  const rows = [
    { title: 'История', scheduledTime: '2026-09-07T10:00:00', durationMinutes: 45 },
    { title: 'Право', scheduledTime: '2026-09-07T11:00:00' },
  ] as LectureDto[];
  expect(lessonStatus(rows, Date.parse('2026-09-07T10:30:00'))).toContain('История · До следующей пары 30 мин');
});

test('без сети изменения не отправляются и не попадают в очередь', async () => {
  const adapter = jest.fn();
  useConnection.setState({ disconnected: true });
  try {
    await expect(apiClient.post('/users/me/character/reroll', {}, { adapter })).rejects.toThrow('Нет соединения');
  } finally {
    useConnection.setState({ disconnected: false });
  }
  expect(adapter).not.toHaveBeenCalled();
  expect(queryClient.getMutationCache().getAll()).toHaveLength(0);
});
