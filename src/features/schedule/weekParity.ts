import { LectureDto, SemesterWeekDto, WeekParity } from '../../api/types';

/** Номер и чётность недели семестра по правилу сервера (#107). */
export interface SemesterWeek {
  number: number;
  parity: 'ODD' | 'EVEN';
}

/** `"2026-09-01"` as local midnight — `new Date("2026-09-01")` would be UTC midnight. */
export function parseLocalDate(date: string): Date {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day);
}

/** Back to `"2026-09-01"` in local time — a date for a route param. */
export function formatLocalDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * The week of `GET /semesters/{id}/week`, or `null` outside the semester (`inSemester: false`) — the
 * first and last weeks count even if the semester covers only part of them.
 */
export function semesterWeekOf(dto: SemesterWeekDto | undefined): SemesterWeek | null {
  // `null`, not just missing, in JSON outside the semester.
  if (!dto?.inSemester || typeof dto.weekNumber !== 'number') return null;
  if (dto.weekParity !== 'ODD' && dto.weekParity !== 'EVEN') return null;
  return { number: dto.weekNumber, parity: dto.weekParity };
}

/** e.g. «7-я неделя · нечётная» — the line under the week's dates. */
export function semesterWeekLabel(week: SemesterWeek): string {
  return `${week.number}-я неделя · ${week.parity === 'ODD' ? 'нечётная' : 'чётная'}`;
}

interface PairSlot {
  dayOfWeek: string;
  weekParity: WeekParity;
  pairNumber: number;
}

/**
 * The first pair number of the bell schedule that is free on `dayOfWeek` for `parity`: not taken by
 * a pair of the group on that day with the same parity or «Каждую неделю» — and for «Каждую неделю»
 * not taken by any. `null` when all are taken.
 */
export function firstFreePairNumber(
  numbers: readonly number[],
  pairs: readonly PairSlot[],
  dayOfWeek: string,
  parity: WeekParity,
): number | null {
  const taken = new Set(
    pairs
      .filter((p) => p.dayOfWeek === dayOfWeek && (parity === 'BOTH' || p.weekParity === 'BOTH' || p.weekParity === parity))
      .map((p) => p.pairNumber),
  );
  return [...numbers].sort((a, b) => a - b).find((n) => !taken.has(n)) ?? null;
}

// Считаем календарные недели с понедельника, включая неполную первую неделю.
export function localWeek(start: string, end: string, day: string): SemesterWeekDto {
  const monday = (iso: string) => {
    const date = new Date(iso + 'T00:00:00Z');
    return date.getTime() - ((date.getUTCDay() + 6) % 7) * 86400000;
  };
  const n = (monday(day) - monday(start)) / 604800000 + 1;
  if (n < 1 || monday(day) > monday(end)) return { inSemester: false };
  return { inSemester: true, weekNumber: n, weekParity: n % 2 ? 'ODD' : 'EVEN' };
}

export function lessonStatus(items: LectureDto[], now: number) {
  let current = '';
  let next = Infinity;
  let nextTitle = '';
  for (const lesson of items) {
    const start = Date.parse(lesson.scheduledTime);
    if (start <= now && now < start + (lesson.durationMinutes ?? 0) * 60000) current = 'Сейчас: ' + lesson.title;
    if (start > now && start < next) {
      next = start;
      nextTitle = lesson.title;
    }
  }
  return [current, next < Infinity ? 'До следующей пары ' + Math.ceil((next - now) / 60000) + ' мин · ' + nextTitle : '']
    .filter(Boolean).join(' · ');
}
