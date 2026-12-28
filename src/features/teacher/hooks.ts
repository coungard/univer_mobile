import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getLectureAttendance,
  getLectureAttendanceStats,
  markAttendance,
} from '../../api/endpoints/attendance';
import { getCourseEnrollments } from '../../api/endpoints/enrollments';
import { getGroup } from '../../api/endpoints/groups';
import {
  createLecture,
  generateLecture,
  generateSemesterLectures,
  getTeaching,
} from '../../api/endpoints/lectures';
import { getPairs } from '../../api/endpoints/pairs';
import { fetchAllPages } from '../../api/pagination';
import { GenerateLectureRequest, GroupDto, LectureInput } from '../../api/types';
import { useOwnUserId } from '../profile/hooks';

export function useTeacherLecturesQuery() {
  const result = useQuery({
    queryKey: ['lectures', 'teaching'],
    queryFn: () => fetchAllPages(getTeaching),
    select: (items) => [...items].reverse(),
  });
  return { ...result, data: result.data ?? [] };
}

/**
 * The signed-in teacher's own `Pair` templates — source material for "генерация одной лекции"/"на
 * весь семестр" (ROADMAP.md "Фаза 6"). No "pairs by teacher" endpoint exists (`TEACHER` also has no
 * `POST`/`PUT`/`DELETE` on `/pairs` at all — see API.md, those templates come from `STUDENT`/`ADMIN`),
 * so this filters `getPairs`'s full list client-side on `PairDto.teacherId`, same approach as
 * `useOwnCoursesQuery`.
 */
export function useOwnPairsQuery() {
  const teacherId = useOwnUserId();
  const pairs = useQuery({
    queryKey: ['pairs', 'all'],
    queryFn: () => fetchAllPages((page) => getPairs(page)),
  });
  return {
    ...pairs,
    data: (pairs.data ?? []).filter((pair) => pair.teacherId === teacherId),
  };
}

/**
 * Resolves a handful of group ids to their `GroupDto` — `LectureFormScreen`'s group picker, which
 * only ever deals with the few groups already used by the teacher's own `Pair` templates for the
 * selected course (see that screen). Shares its `['groups', id]` cache entries with
 * `useGroupAcademicPathQuery` in `features/profile/hooks.ts`.
 */
export function useGroupsByIds(groupIds: string[]) {
  const results = useQueries({
    queries: groupIds.map((id) => ({
      queryKey: ['groups', id],
      queryFn: () => getGroup(id),
    })),
  });
  return {
    data: results.map((result) => result.data).filter((group): group is GroupDto => group !== undefined),
    isLoading: results.some((result) => result.isLoading),
  };
}

export function useCreateLectureMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (lecture: LectureInput) => createLecture(lecture),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['lectures'] }),
  });
}

/** `POST /lectures/generate` — single lecture from a `Pair` template on a date (`GenerateLectureScreen`). */
export function useGenerateLectureMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: GenerateLectureRequest) => generateLecture(request),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['lectures'] }),
  });
}

/** После генерации обновляем все списки, включая личное расписание преподавателя. */
export function useTeacherGenerateSemesterLecturesMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (weekScheduleCycleId: string) => generateSemesterLectures(weekScheduleCycleId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['lectures'] }),
  });
}

/**
 * A lecture's attendance roster: `ACTIVE` enrollments of its course, each paired with its existing
 * mark (`undefined` = not yet marked) — `TeacherLectureDetailsScreen`'s checkbox list (ROADMAP.md
 * "Фаза 6"). Only `ACTIVE` enrollments are included so the common case never hits the `422`
 * ("not ACTIVE") the mark endpoint would otherwise return — see `api/endpoints/attendance.ts`.
 */
export interface RosterEntry {
  studentId: string;
  name?: string;
  photo?: string;
  attended: boolean | undefined;
}

export function useLectureRosterQuery(lectureId: string, courseId: string | undefined) {
  const enrollments = useQuery({
    queryKey: ['enrollments', 'course', courseId],
    queryFn: () => fetchAllPages((page) => getCourseEnrollments(courseId as string, page)),
    select: (list) => list.filter((enrollment) => enrollment.status === 'ACTIVE'),
    enabled: courseId !== undefined,
  });
  const attendance = useQuery({
    queryKey: ['attendance', 'lecture', lectureId],
    queryFn: () => fetchAllPages((page) => getLectureAttendance(lectureId, page)),
  });

  const attendedByStudent = new Map((attendance.data ?? []).map((mark) => [mark.studentId, mark.attended ?? false]));
  const roster: RosterEntry[] = (enrollments.data ?? []).map((enrollment) => ({
    studentId: enrollment.studentId,
    name: enrollment.studentFullname,
    photo: enrollment.studentAvatarThumbnailUrl,
    attended: attendedByStudent.get(enrollment.studentId),
  }));

  return {
    roster,
    isLoading: enrollments.isLoading || attendance.isLoading,
    isError: (enrollments.isError && !enrollments.data) || (attendance.isError && !attendance.data),
    error: enrollments.error ?? attendance.error,
    refetch: () => {
      enrollments.refetch();
      attendance.refetch();
    },
  };
}

export function useLectureAttendanceStatsQuery(lectureId: string) {
  return useQuery({
    queryKey: ['attendance', 'lecture', lectureId, 'stats'],
    queryFn: () => getLectureAttendanceStats(lectureId),
  });
}

/**
 * `POST /attendance` for one roster row. Invalidates every `['attendance', 'lecture', lectureId, ...]`
 * query (both the mark list `useLectureRosterQuery` reads and the stats above — TanStack's
 * prefix-match invalidation covers both with one call) so the checkbox and the summary update
 * together right after a tap.
 */
export function useMarkAttendanceMutation(lectureId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ studentId, attended }: { studentId: string; attended: boolean }) =>
      markAttendance({ studentId, lectureId, attended }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['attendance', 'lecture', lectureId] }),
  });
}
