import { apiClient } from '../client';
import type { components } from '../generated/schema';

type Schema = components['schemas'];
export type Character = Required<Schema['CharacterDto']>;
export type CharacterState = Omit<Required<Schema['CharacterStateDto']>, 'character' | 'candidates' | 'unlockAt'> & {
  character: Character;
  candidates: Character[];
  unlockAt: string | null;
};
export type CharacterPeriod = Omit<Schema['CharacterHistoryDto'], 'character'> & {
  character: Character;
};
export type Classmate = Schema['CharacterPeerDto'] & { id: string; character: Character };

const path = '/users/me/character';

export async function getCharacter() {
  return (await apiClient.get<CharacterState>(path)).data;
}

export async function drawCharacter(request: Schema['CharacterDrawRequest']) {
  return (await apiClient.post<CharacterState>(path + '/reroll', request)).data;
}

export async function confirmCharacter(request: Schema['CharacterConfirmRequest']) {
  return (await apiClient.post<CharacterState>(path + '/confirm', request)).data;
}

export async function getCharacterHistory(userId: string) {
  return (await apiClient.get<CharacterPeriod[]>('/users/' + userId + '/character/history')).data;
}

export async function getClassmates() {
  return (await apiClient.get<Classmate[]>('/users/me/classmates')).data;
}
