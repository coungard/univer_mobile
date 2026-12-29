import { endOfflineSession, revokeRefreshToken } from '../src/auth/authService';
import { env, keycloakEndpoints } from '../src/config/env';

jest.mock('react-native-app-auth', () => ({}));

afterEach(() => {
  jest.restoreAllMocks();
});

test('отзывает refresh-токен публичного клиента через форму Keycloak', async () => {
  const request = jest.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true } as Response);
  await revokeRefreshToken('example+a&b');
  const [url, options] = request.mock.calls[0];
  expect(url).toBe(keycloakEndpoints.revocationEndpoint);
  expect(options?.method).toBe('POST');
  expect(String(options?.body)).toBe(
    'client_id=' + env.clientId + '&token_type_hint=refresh_token&token=example%2Ba%26b',
  );
});

test('отложенный выход адресован конкретной сессии', async () => {
  const request = jest.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true } as Response);
  await endOfflineSession('old+token');
  expect(request).toHaveBeenCalledWith(keycloakEndpoints.endSessionEndpoint, expect.objectContaining({
    method: 'POST',
    body: 'client_id=' + env.clientId + '&refresh_token=old%2Btoken',
  }));
});

test('подтверждённый invalid_token завершает повтор, временная ошибка сохраняет его', async () => {
  const request = jest.spyOn(globalThis, 'fetch');
  request.mockResolvedValueOnce({ status: 400, json: async () => ({ error: 'invalid_token' }) } as Response);
  await expect(endOfflineSession('expired')).resolves.toBeUndefined();
  request.mockResolvedValueOnce({ status: 503, ok: false } as Response);
  await expect(endOfflineSession('retry')).rejects.toThrow('Keycloak');
});

test('ошибка HTTP не считается подтверждением отзыва', async () => {
  jest.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: false } as Response);
  await expect(revokeRefreshToken('example')).rejects.toThrow('Keycloak');
});
