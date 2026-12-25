import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import { Alert, Image } from 'react-native';
import { Button } from 'react-native-paper';
import Renderer, { act } from 'react-test-renderer';
import { apiClient } from '../src/api/client';
import { CharacterState } from '../src/api/endpoints/characters';
import { ApiError } from '../src/api/errors';
import { env } from '../src/config/env';
import { choiceHint, moscowDate, semesterName } from '../src/features/characters/character';
import { CharacterCard } from '../src/features/characters/CharacterCard';

jest.mock('../src/api/client', () => ({ apiClient: { get: jest.fn(), post: jest.fn() } }));
jest.mock('@react-navigation/native', () => ({ useFocusEffect: jest.fn() }));

const owl = {
  id: 'uni',
  name: 'Уни',
  mascot: true,
  imageUrl: '/api/v1/characters/uni/512.webp',
  thumbnailUrl: '/api/v1/characters/uni/128.webp',
};
const first = { ...owl, id: '03-einstein', name: 'Альберт Эйнштейн', mascot: false };
const end = '2027-01-31T21:00:00Z';
const start: CharacterState = {
  character: owl,
  revision: 'r1',
  attemptsLeft: 1,
  canDraw: true,
  available: true,
  candidates: [],
  semesterEndExclusive: end,
  unlockAt: null,
};
const offer = {
  ...start,
  candidates: [first],
  attemptsLeft: 0,
  canDraw: false,
  available: false,
  revision: 'r3',
};
const key = ['character', 'owner'];
let client: QueryClient;
let renderer: Renderer.ReactTestRenderer;

async function render(state: CharacterState) {
  client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: Infinity, gcTime: Infinity },
      mutations: { gcTime: Infinity },
    },
  });
  client.setQueryData(key, state);
  jest.mocked(apiClient.get).mockResolvedValue({ data: state });
  await act(async () => {
    renderer = Renderer.create(
      <QueryClientProvider client={client}>
        <CharacterCard userId="owner" hasGender />
      </QueryClientProvider>,
    );
  });
}

function buttons(name: string) {
  return renderer.root.findAllByType(Button).filter((button) => button.props.children === name);
}

beforeEach(() => {
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});
afterEach(async () => {
  await act(async () => renderer?.unmount());
  client?.clear();
  jest.clearAllMocks();
  jest.restoreAllMocks();
});

test('применяет московскую дату даже на последнем дне января по UTC', () => {
  expect(moscowDate(end)).toContain('1 февраля 2027');
  expect(semesterName('2026-09-01')).toBe('Осень 2026');
  expect(semesterName('2027-02-01')).toBe('Весна 2027');
  expect(choiceHint({ ...start, canDraw: false, available: false }, false)).toContain('До уточнения пола');
  expect(choiceHint(start)).toContain('только одно предложение');
  expect(choiceHint(offer)).toContain('оставьте текущего');
});

test('отображает талисман и отправляет только один запрос при двойном нажатии', async () => {
  await render(start);
  expect(
    renderer.root
      .findAllByType(Image)
      .some((image) => image.props.source?.uri === env.apiBaseUrl + '/characters/uni/512.webp'),
  ).toBe(true);
  jest.mocked(apiClient.post).mockResolvedValueOnce({ data: offer });
  const button = buttons('Показать предложение')[0];
  await act(async () => {
    button.props.onPress();
    button.props.onPress();
  });
  expect(apiClient.post).toHaveBeenCalledTimes(1);
  expect(apiClient.post).toHaveBeenCalledWith('/users/me/character/reroll', { revision: 'r1' });
});

test.each([first, owl])('после перезапуска можно подтвердить $name', async (selected) => {
  await render(offer);
  expect(buttons('Выбрать')).toHaveLength(1);
  expect(buttons('Показать предложение')).toHaveLength(0);
  expect(buttons('Вторая попытка')).toHaveLength(0);
  const button = selected.mascot ? buttons('Оставить текущего')[0] : buttons('Выбрать')[0];
  button.props.onPress();
  expect(apiClient.post).not.toHaveBeenCalled();
  const confirm = jest.mocked(Alert.alert).mock.calls[0][2]?.[1];
  const result = { ...offer, candidates: [], character: selected, unlockAt: end };
  jest.mocked(apiClient.post).mockResolvedValueOnce({ data: result });
  await act(async () => {
    confirm?.onPress?.();
  });
  expect(apiClient.post).toHaveBeenCalledWith('/users/me/character/confirm', {
    revision: 'r3',
    characterId: selected.id,
  });
  expect(client.getQueryData(key)).toEqual(result);
});

test('не предлагает повторный розыгрыш даже при старом ответе сервера', async () => {
  await render({ ...offer, canDraw: true, attemptsLeft: 1 });
  expect(buttons('Показать предложение')).toHaveLength(0);
  expect(buttons('Выбрать')).toHaveLength(1);
});

test('конфликт обновляет состояние с сервера без повторной выдачи', async () => {
  await render(start);
  jest.mocked(apiClient.post).mockRejectedValueOnce(new ApiError(409, 'Уже занято'));
  jest.mocked(apiClient.get).mockResolvedValueOnce({ data: offer });
  await act(async () => {
    buttons('Показать предложение')[0].props.onPress();
  });
  expect(apiClient.get).toHaveBeenCalledWith('/users/me/character');
  expect(client.getQueryData(key)).toEqual(offer);
  expect(Alert.alert).toHaveBeenCalledWith('Проверьте выбор', 'Уже занято');
});
