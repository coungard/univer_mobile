import { sessionEpoch, useConnection } from './offline';
import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { ensureFreshAccessToken, forceLogout } from '../auth/sessionManager';
import { useAuthStore } from '../auth/authStore';
import { env } from '../config/env';
import { NetworkError, toApiError } from './errors';

declare module 'axios' {
  interface InternalAxiosRequestConfig {
    _retriedAfterRefresh?: boolean;
    epoch?: number;
  }
}

export const apiClient = axios.create({
  baseURL: env.apiBaseUrl,
  timeout: 15000,
});

apiClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  config.epoch = sessionEpoch();
  const { disconnected, unavailable } = useConnection.getState();
  const write = config.method !== 'get' && config.url !== '/students/me/week-schedule-cycle';
  if (disconnected || (unavailable && write && useAuthStore.getState().status === 'authenticated')) {
    throw new NetworkError();
  }
  const { accessToken } = useAuthStore.getState();
  if (accessToken) {
    config.headers.set('Authorization', `Bearer ${accessToken}`);
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => {
    if (response.config.epoch !== sessionEpoch()) throw new NetworkError();
    return response;
  },
  async (error: AxiosError) => {
    const { config, response } = error;

    if (config && config.epoch !== sessionEpoch()) throw new NetworkError();
    if (!response || response.status >= 500) useConnection.setState({ unavailable: true });
    if (!response) {
      // No response at all — offline, DNS failure, timeout, etc. (see API.md: this is distinct
      // from a 401, which means "reached the server but the token is bad").
      return Promise.reject(new NetworkError());
    }

    // Single silent-refresh-and-retry attempt per request (Фаза 1, issue "Тихий refresh").
    if (response.status === 401 && config && !config._retriedAfterRefresh) {
      config._retriedAfterRefresh = true;
      try {
        await ensureFreshAccessToken();
        return apiClient(config);
      } catch (reason) {
        if (config.epoch !== sessionEpoch()) throw new NetworkError();
        if (!isRevoked(reason)) {
          useConnection.setState({ unavailable: true });
          throw new NetworkError();
        }
        await forceLogout();
        return Promise.reject(toApiError(401, response.data));
      }
    }

    return Promise.reject(toApiError(response.status, response.data));
  },
);
export function isRevoked(reason: unknown) {
  const error = reason as { code?: string; message?: string; error?: string };
  return /invalid_grant|invalid_token|session not active|token is not active|refresh token expired/i.test(
    [error?.code, error?.message, error?.error].join(' '),
  );
}
