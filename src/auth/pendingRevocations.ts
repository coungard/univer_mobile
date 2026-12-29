import * as Keychain from 'react-native-keychain';
import { useConnection } from '../api/offline';
import { env } from '../config/env';
import { endOfflineSession } from './authService';

// Отдельная запись не участвует в восстановлении входа и очистке кэша профиля.
const service = ['univer-mobile.pending-logout.v1', env.backend, env.realm, env.clientId].join('.');
let writes = Promise.resolve();
let running: Promise<void> | undefined;

async function read(): Promise<string[]> {
  const saved = await Keychain.getGenericPassword({ service });
  if (!saved) return [];
  const tokens: unknown = JSON.parse(saved.password);
  if (!Array.isArray(tokens) || !tokens.every((t) => typeof t === 'string')) {
    throw new Error('Не удалось прочитать очередь выхода');
  }
  return tokens;
}

// Сетевые запросы выполняются вне блокировки. После ответа перечитываем очередь,
// чтобы не потерять новый выход, произошедший во время отправки.
function update(change: (tokens: string[]) => string[]) {
  const task = writes.then(async () => {
    const next = change(await read());
    if (!next.length) {
      await Keychain.resetGenericPassword({ service });
    } else if (!(await Keychain.setGenericPassword('pending', JSON.stringify(next), { service }))) {
      throw new Error('Не удалось сохранить отложенный выход');
    }
  });
  writes = task.catch(() => undefined);
  return task;
}

export function queueRevocation(token: string) {
  return update((tokens) => [...new Set([...tokens, token])]);
}

async function drain() {
  await writes;
  for (const token of await read()) {
    if (useConnection.getState().disconnected) return;
    try {
      await endOfflineSession(token);
    } catch {
      continue;
    }
    await update((tokens) => tokens.filter((item) => item !== token));
  }
}

export function retryRevocations(): Promise<void> {
  if (useConnection.getState().disconnected) return Promise.resolve();
  running ??= drain()
    .catch(() => undefined) // При сбое запись остаётся до следующего подключения или повтора.
    .finally(() => { running = undefined; });
  return running;
}
