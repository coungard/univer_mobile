import { z } from 'zod';
import { Gender } from '../../api/types';

export const GENDER_OPTIONS: readonly { value: Gender; label: string }[] = [
  { value: 'MALE', label: 'Мужской' },
  { value: 'FEMALE', label: 'Женский' },
];

/** The registration forms' field. Nothing picked yet reads as «Укажите пол», like the server's 400. */
export const genderSchema = z.enum(['MALE', 'FEMALE'], { error: 'Укажите пол' });
