import * as Keychain from 'react-native-keychain';
import { queryClient } from '../src/api/queryClient';
import { useConnection } from '../src/api/offline';
import { endKeycloakSession, revokeRefreshToken } from '../src/auth/authService';
import { useAuthStore } from '../src/auth/authStore';
import { clearTokens } from '../src/auth/keychain';
import { finishAccountDeletion, performLogout } from '../src/auth/sessionManager';
import { useSessionNoticeStore } from '../src/auth/sessionNotice';

jest.mock('../src/auth/keychain', () => ({
  clearTokens: jest.fn(() => Promise.resolve()),
  loadTokens: jest.fn(),
  saveTokens: jest.fn(),
}));

jest.mock('../src/auth/authService', () => ({
  endOfflineSession: jest.fn().mockResolvedValue(undefined),
  revokeRefreshToken: jest.fn(() => Promise.resolve()),
  endKeycloakSession: jest.fn(() => Promise.resolve()),
  login: jest.fn(),
  loginWithPassword: jest.fn(),
  refreshTokens: jest.fn(),
}));

/**
 * An unsigned JWT is enough, the store only decodes the claims:
 * `{ "alg": "none" }.{ "sub": "user-1", "realm_access": { "roles": ["STUDENT"] } }`.
 */
const ACCESS_TOKEN =
  'eyJhbGciOiJub25lIn0.eyJzdWIiOiJ1c2VyLTEiLCJyZWFsbV9hY2Nlc3MiOnsicm9sZXMiOlsiU1RVREVOVCJdfX0.';

function signIn() {
  useAuthStore.getState().setSession({ accessToken: ACCESS_TOKEN, refreshToken: 'refresh', idToken: 'id' });
  queryClient.setQueryData(['students', 'me'], { id: 'user-1' });
}

beforeEach(() => {
  jest.clearAllMocks();
  useConnection.setState({ disconnected: false });
  useSessionNoticeStore.getState().dismiss();
  signIn();
});

describe('finishAccountDeletion', () => {
  it('forgets the session on the device and leaves a word for the login screen', async () => {
    await finishAccountDeletion();

    expect(clearTokens).toHaveBeenCalledTimes(1);
    expect(useAuthStore.getState().status).toBe('unauthenticated');
    expect(useAuthStore.getState().accessToken).toBeNull();
    expect(queryClient.getQueryData(['students', 'me'])).toBeUndefined();
    expect(useSessionNoticeStore.getState().notice).toBe('Аккаунт удалён');
  });

  it("doesn't end the Keycloak session: the user is already gone there", async () => {
    await finishAccountDeletion();
    expect(endKeycloakSession).not.toHaveBeenCalled();
  });

  it('still signs out when the keychain fails', async () => {
    jest.mocked(clearTokens).mockRejectedValueOnce(new Error('keychain'));
    await expect(finishAccountDeletion()).rejects.toThrow('keychain');
    expect(useAuthStore.getState().status).toBe('unauthenticated');
    expect(queryClient.getQueryData(['students', 'me'])).toBeUndefined();
  });
});

describe('performLogout', () => {
  it('отзывает токен один раз даже без idToken и при двух нажатиях', async () => {
    useAuthStore.setState({ idToken: null });
    await Promise.all([performLogout(), performLogout()]);
    expect(revokeRefreshToken).toHaveBeenCalledTimes(1);
    expect(revokeRefreshToken).toHaveBeenCalledWith('refresh');
    expect(endKeycloakSession).not.toHaveBeenCalled();
  });

  it('при ошибке отзыва завершает SSO и очищает устройство', async () => {
    jest.mocked(revokeRefreshToken).mockRejectedValueOnce(new Error('timeout'));
    await performLogout();
    expect(endKeycloakSession).toHaveBeenCalledWith('id');
    expect(clearTokens).toHaveBeenCalled();
    expect(useSessionNoticeStore.getState().notice).toContain('Повторим отзыв');
    expect(Keychain.setGenericPassword).toHaveBeenCalledWith('pending', JSON.stringify(['refresh']), expect.anything());
  });

  it('без сети очищает данные без попытки открыть браузер', async () => {
    useConnection.setState({ disconnected: true });
    await performLogout();
    expect(revokeRefreshToken).not.toHaveBeenCalled();
    expect(endKeycloakSession).not.toHaveBeenCalled();
    expect(useAuthStore.getState().refreshToken).toBeNull();
    expect(useSessionNoticeStore.getState().notice).toContain('Повторим отзыв');
    expect(Keychain.setGenericPassword).toHaveBeenCalledWith('pending', JSON.stringify(['refresh']), expect.anything());
  });

  it('drops the cached data of the user who signed out too', async () => {
    await performLogout();

    expect(endKeycloakSession).toHaveBeenCalledWith('id');
    expect(useAuthStore.getState().status).toBe('unauthenticated');
    expect(queryClient.getQueryData(['students', 'me'])).toBeUndefined();
    expect(jest.mocked(revokeRefreshToken).mock.invocationCallOrder[0]).toBeLessThan(
      jest.mocked(endKeycloakSession).mock.invocationCallOrder[0],
    );
    expect(useSessionNoticeStore.getState().notice).toBeNull();
  });
});
