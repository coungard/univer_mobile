import * as Keychain from 'react-native-keychain';
import { useConnection } from '../src/api/offline';
import { endOfflineSession } from '../src/auth/authService';
import { queueRevocation, retryRevocations } from '../src/auth/pendingRevocations';

jest.mock('../src/auth/authService', () => ({ endOfflineSession: jest.fn() }));

let saved: string | undefined;
const logout = jest.mocked(endOfflineSession);

beforeEach(() => {
  saved = undefined;
  logout.mockReset().mockResolvedValue(undefined);
  useConnection.setState({ disconnected: false });
  jest.mocked(Keychain.getGenericPassword).mockImplementation(async () =>
    saved ? { username: 'pending', password: saved, service: 'test' } as Keychain.UserCredentials : false,
  );
  jest.mocked(Keychain.setGenericPassword).mockImplementation(async (_, value) => {
    saved = value;
    return { service: 'test' } as Keychain.Result;
  });
  jest.mocked(Keychain.resetGenericPassword).mockImplementation(async () => {
    saved = undefined;
    return true;
  });
});

test('после перезапуска читает очередь из защищённого хранилища и ждёт сети', async () => {
  saved = JSON.stringify(['old']);
  useConnection.setState({ disconnected: true });
  await retryRevocations();
  expect(logout).not.toHaveBeenCalled();
  useConnection.setState({ disconnected: false });
  await Promise.all([retryRevocations(), retryRevocations()]);
  expect(logout).toHaveBeenCalledTimes(1);
  expect(logout).toHaveBeenCalledWith('old');
  expect(saved).toBeUndefined();
});

test('повторяет только неудачные запросы, не дублирует запись', async () => {
  await Promise.all([queueRevocation('one'), queueRevocation('one'), queueRevocation('two')]);
  logout.mockRejectedValueOnce(new Error('timeout'));
  await retryRevocations();
  expect(saved).toBe('["one"]');
  await retryRevocations();
  expect(logout.mock.calls).toEqual([['one'], ['two'], ['one']]);
  expect(saved).toBeUndefined();
});

test('выход во время отправки предыдущего запроса не теряется', async () => {
  await queueRevocation('one');
  logout.mockImplementationOnce(() => queueRevocation('two'));
  await retryRevocations();
  expect(saved).toBe('["two"]');
});
