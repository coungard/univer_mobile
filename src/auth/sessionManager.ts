import { eraseOffline, openOffline, sessionEpoch, useConnection } from '../api/offline';
import { endKeycloakSession, login as browserLogin, loginWithPassword, refreshTokens, revokeRefreshToken } from './authService';
import { useAuthStore } from './authStore';
import { clearTokens, loadTokens, saveTokens, StoredTokens } from './keychain';
import { queueRevocation, retryRevocations } from './pendingRevocations';
import { useSessionNoticeStore } from './sessionNotice';

/**
 * Non-React session orchestration, used by both UI code (`useAuth`) and the axios interceptor
 * (`../api/client`) — the latter can't be a React hook, so the logic lives here instead of inside
 * `useAuth` itself.
 */

/** Called once from the splash screen. Populates `authStore` from whatever is in the keychain. */
export async function restoreSession(): Promise<void> {
  try {
    const tokens = await loadTokens();
    if (tokens) {
      await openOffline(tokens.accessToken);
      useAuthStore.getState().setSession(tokens);
      return;
    }
  } catch {
    useSessionNoticeStore.getState().show('Не удалось восстановить вход на устройстве');
  }
  useAuthStore.getState().clearSession();
}

export async function performLogin(): Promise<void> {
  await retryRevocations();
  await startSession(await browserLogin());
}

/** Straight to a profile after registration — see `authService.loginWithPassword`. */
export async function performPasswordLogin(username: string, password: string): Promise<void> {
  await startSession(await loginWithPassword(username, password));
}

/** A fresh sign-in: the login screen's word about the previous session no longer applies. */
async function startSession(tokens: StoredTokens): Promise<void> {
  await eraseOffline();
  await saveTokens(tokens);
  await openOffline(tokens.accessToken);
  useAuthStore.getState().setSession(tokens);
  useSessionNoticeStore.getState().dismiss();
}

let loggingOut: Promise<void> | null = null;

export function performLogout(): Promise<void> {
  loggingOut ??= logoutOnce().finally(() => {
    loggingOut = null;
  });
  return loggingOut;
}

async function logoutOnce(): Promise<void> {
  const { idToken, refreshToken } = useAuthStore.getState();
  const offline = useConnection.getState().disconnected;
  let revoked = !refreshToken;
  try {
    if (refreshToken && !offline) {
      revoked = await revokeRefreshToken(refreshToken).then(() => true, () => false);
    }
    if (idToken && !offline) {
      await endKeycloakSession(idToken).catch(() => {
        useSessionNoticeStore.getState().show('Не удалось завершить сеанс в браузере');
      });
    }
  } finally {
    if (!revoked && refreshToken) {
      try {
        await queueRevocation(refreshToken);
        useSessionNoticeStore.getState().show('Вы вышли на устройстве. Повторим отзыв токена при подключении.');
      } catch {
        useSessionNoticeStore.getState().show('Не удалось отложить отзыв токена. Завершите сеанс в Keycloak.');
      }
    }
    await clearLocalSession();
    if (!revoked && !useConnection.getState().disconnected) retryRevocations();
  }
}

/**
 * After `DELETE /users/me` answered `204` (issue #86): the Keycloak user and its sessions are gone
 * already, so there's no end-session call — only the local part of signing out, and a word on the
 * login screen.
 */
export async function finishAccountDeletion(): Promise<void> {
  await clearLocalSession();
  useSessionNoticeStore.getState().show('Аккаунт удалён');
}

/**
 * Forgets the session on the device: tokens in the Keychain/Keystore, the in-memory session (which
 * swaps the app for the login screen) and every cached query of the old user.
 */
async function clearLocalSession(): Promise<void> {
  try {
    await clearTokens();
  } finally {
    useAuthStore.getState().clearSession();
    inFlightRefresh = null;
    await eraseOffline();
  }
}

let inFlightRefresh: Promise<StoredTokens> | null = null;

/**
 * Refreshes the access token, coalescing concurrent callers into a single Keycloak request (e.g.
 * several screens' queries all hitting a 401 at once after the token expires). Throws if the
 * refresh token itself is invalid/revoked — callers should treat that as "force logout".
 */
export async function ensureFreshAccessToken(): Promise<string> {
  const { refreshToken } = useAuthStore.getState();
  if (loggingOut) throw new Error('Выполняется выход');
  if (!refreshToken) throw new Error('Нет активной сессии.');

  if (!inFlightRefresh) {
    const epoch = sessionEpoch();
    const request = refreshTokens(refreshToken).then(async (tokens) => {
      if (loggingOut || epoch !== sessionEpoch()) throw new Error('Сессия изменилась');
      await saveTokens(tokens);
      if (epoch !== sessionEpoch()) throw new Error('Сессия изменилась');
      useAuthStore.getState().setSession(tokens);
      return tokens;
    }).finally(() => {
      if (inFlightRefresh === request) inFlightRefresh = null;
    });
    inFlightRefresh = request;
  }
  return (await inFlightRefresh).accessToken;
}

/** Refresh failed unrecoverably (revoked/expired refresh token) — drop the session everywhere. */
export async function forceLogout(): Promise<void> {
  await clearLocalSession();
}
