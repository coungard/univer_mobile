import type { CharacterState } from '../../api/endpoints/characters';
import { env } from '../../config/env';

export function characterUrl(path?: string) {
  if (!path) return undefined;
  return path.startsWith('/api/v1/') ? env.apiBaseUrl + path.slice('/api/v1'.length) : path;
}

export function moscowDate(instant: string) {
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Moscow',
  }).format(new Date(instant));
}

export function semesterName(start?: string) {
  if (!start) return '';
  const [year, month] = start.split('-');
  return (month === '02' ? 'Весна ' : 'Осень ') + year;
}

export function choiceHint(state: CharacterState, hasGender = true) {
  if (!hasGender && !state.canDraw && !state.candidates.length) {
    return 'Пол в профиле не указан. До уточнения пола случайный выбор недоступен.';
  }
  if (state.candidates.length > 0) {
    return 'Примите предложение или оставьте текущего персонажа до ' + moscowDate(state.semesterEndExclusive) + ' (МСК).';
  }
  if (state.unlockAt) return 'Смена доступна с ' + moscowDate(state.unlockAt) + ' (МСК).';
  if (!state.canDraw) return state.character.mascot
    ? 'Мы сообщим, когда в вашем вузе станет доступен персонаж.'
    : 'В вашем вузе пока нет свободных персонажей.';
  return 'За семестр можно увидеть только одно предложение. Вы сможете принять его или оставить текущего персонажа.';
}
