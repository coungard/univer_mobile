import NetInfo from '@react-native-community/netinfo';
import { useQuery } from '@tanstack/react-query';
import React, { useEffect, useState } from 'react';
import { AppState, Pressable, StyleSheet } from 'react-native';
import { Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getClassmates } from '../api/endpoints/characters';
import type { LectureDto, StudentDto } from '../api/types';
import { mediaUrl } from '../api/mediaUrl';
import { saveImage, useConnection } from '../api/offline';
import { queryClient } from '../api/queryClient';
import { retryRevocations } from '../auth/pendingRevocations';
import { useAuthStore } from '../auth/authStore';
import { useMyAttendanceQuery } from '../features/attendance/hooks';
import { characterUrl } from '../features/characters/character';
import { useAllCoursesQuery } from '../features/courses/hooks';
import { useOwnStudentQuery, useOwnTeacherQuery, useSemesterQuery } from '../features/profile/hooks';
import { useEffectiveBellScheduleQuery, useGroupPairsQuery, useMyLecturesQuery, useOwnWeekScheduleCycleQuery } from '../features/schedule/hooks';
import { useTeacherLecturesQuery } from '../features/teacher/hooks';
import { lessonStatus } from '../features/schedule/weekParity';

function usePortraits(photo?: string | null, small?: string | null, portrait?: string, thumbnail?: string) {
  const offline = useConnection((s) => s.disconnected || s.unavailable);
  useEffect(() => {
    if (offline) return;
    saveImage('small', mediaUrl(small)).catch(() => undefined);
    saveImage('photo', mediaUrl(photo)).catch(() => undefined);
    saveImage('portrait', characterUrl(portrait)).catch(() => undefined);
    saveImage('thumbnail', characterUrl(thumbnail)).catch(() => undefined);
  }, [photo, small, portrait, thumbnail, offline]);
}

function StudentSync() {
  const { data } = useOwnStudentQuery();
  const group = data?.groupId ?? undefined;
  const cycle = useOwnWeekScheduleCycleQuery(group);
  useSemesterQuery(cycle.data?.semesterId);
  useGroupPairsQuery(group);
  useEffectiveBellScheduleQuery(data?.universityId ?? undefined);
  useMyLecturesQuery();
  useMyAttendanceQuery();
  useQuery({ queryKey: ['classmates', data?.id, group], queryFn: getClassmates, enabled: !!group });
  usePortraits(data?.avatarUrl, data?.avatarThumbnailUrl, data?.character?.imageUrl, data?.character?.thumbnailUrl);
  return null;
}

function TeacherSync() {
  const { data } = useOwnTeacherQuery();
  useTeacherLecturesQuery();
  useAllCoursesQuery();
  usePortraits(data?.avatarUrl, data?.avatarThumbnailUrl, data?.character?.imageUrl, data?.character?.thumbnailUrl);
  return null;
}

function refresh() {
  if (!useConnection.getState().disconnected) {
    queryClient.invalidateQueries({ refetchType: 'active' }, { cancelRefetch: false });
  }
}

export function OfflineStatus() {
  const { disconnected, unavailable, savedAt, storageError } = useConnection();
  const { status, role } = useAuthStore();
  const [now, setNow] = useState(Date.now);
  const { top } = useSafeAreaInsets();
  useEffect(() => {
    retryRevocations();
    const stop = NetInfo.addEventListener((state) => {
      const wasOffline = useConnection.getState().disconnected;
      const offline = state.isConnected === false || state.isInternetReachable === false;
      useConnection.setState({ disconnected: offline });
      if (wasOffline && !offline) {
        retryRevocations();
        refresh();
      }
    });
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        retryRevocations();
        refresh();
      }
    });
    const timer = setInterval(() => {
      setNow(Date.now());
      if (AppState.currentState !== 'active') return;
      retryRevocations();
      if (useConnection.getState().unavailable) refresh();
    }, 60000);
    return () => { stop(); sub.remove(); clearInterval(timer); };
  }, []);
  const signedIn = status === 'authenticated';
  const stale = savedAt > 0 && now - savedAt > 86400000;
  const warning = disconnected ? 'Нет сети · Только просмотр' : unavailable ? 'Сервер недоступен' :
    storageError ? 'Не удалось сохранить данные' : stale ? 'Расписание могло измениться' : '';
  const key = role === 'TEACHER' ? 'teaching' : 'me';
  const student = queryClient.getQueryData<StudentDto>(['students', useAuthStore.getState().claims?.sub]);
  const lessons = queryClient.getQueryData<LectureDto[]>(key === 'me'
    ? ['lectures', key, student?.universityId, student?.groupId] : ['lectures', key]);
  const detail = !signedIn ? 'Для входа нужен интернет' : !savedAt ? 'Для первой загрузки нужен интернет' :
    'Расписание от ' + new Date(savedAt).toLocaleString('ru-RU') + (stale ? ' · Возможны изменения' : '');
  return (
    <>
      {signedIn && role === 'STUDENT' && <StudentSync />}
      {signedIn && role === 'TEACHER' && <TeacherSync />}
      {!!warning && (
        <Pressable style={[styles.banner, { paddingTop: top + 4 }]} onPress={refresh} accessibilityRole="button">
          <Text style={styles.text}>{warning} · {detail}</Text>
          {signedIn && !!lessons?.length && <Text style={styles.text}>{lessonStatus(lessons, now)}</Text>}
        </Pressable>
      )}
    </>
  );
}
const styles = StyleSheet.create({
  banner: { backgroundColor: '#603722', paddingHorizontal: 12, paddingBottom: 6 },
  text: { color: '#fff', fontSize: 13, textAlign: 'center' },
});
