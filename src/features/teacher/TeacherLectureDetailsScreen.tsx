import { useConnection } from '../../api/offline';
import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Checkbox, ProgressBar, Text, useTheme } from 'react-native-paper';
import { ApiError, describeError } from '../../api/errors';
import { Avatar } from '../../components/Avatar';
import { EmptyState } from '../../components/EmptyState';
import { QueryErrorState } from '../../components/QueryErrorState';
import { TeacherStackScreenProps } from '../../navigation/types';
import { useLibraryColors } from '../../theme/library';
import { CharacterHistory } from '../characters/CharacterHistory';
import { formatDayDate, formatTime } from '../schedule/dateUtils';
import { useLectureQuery } from '../schedule/hooks';
import { useLectureAttendanceStatsQuery, useLectureRosterQuery, useMarkAttendanceMutation } from './hooks';

type Props = TeacherStackScreenProps<'LectureDetails'>;

/**
 * Детали занятия для преподавателя — то же самое `LectureDto`, что и студенческий
 * `LectureDetailsScreen`, плюс отметка посещаемости и статистика по лекции (ROADMAP.md "Фаза 6").
 * Ростер — активные (`ACTIVE`) зачисления курса лекции, не студенты по группе: прямого эндпоинта
 * «студенты группы» для роли `TEACHER` нет (см. `api/endpoints/enrollments.ts`), а зачисление — и
 * есть то условие, которое реально проверяет `POST /attendance` (иначе `422`).
 */
export function TeacherLectureDetailsScreen({ route }: Props) {
  const offline = useConnection((s) => s.disconnected || s.unavailable);
  const { lectureId } = route.params;
  const lecture = useLectureQuery(lectureId);
  const stats = useLectureAttendanceStatsQuery(lectureId);
  const roster = useLectureRosterQuery(lectureId, lecture.data?.courseId);
  const mark = useMarkAttendanceMutation(lectureId);
  const theme = useTheme();
  const c = useLibraryColors();
  const [profile, setProfile] = useState<{ id: string; name: string }>();

  if (lecture.isLoading) {
    return (
      <View style={styles.center}>
        <Text>Загрузка занятия…</Text>
      </View>
    );
  }

  if (!lecture.data) {
    return (
      <View style={styles.center}>
        <QueryErrorState error={lecture.error} onRetry={() => lecture.refetch()} />
      </View>
    );
  }

  const start = new Date(lecture.data.scheduledTime);
  const end = lecture.data.durationMinutes != null ? new Date(start.getTime() + lecture.data.durationMinutes * 60000) : null;

  const handleToggle = (studentId: string, current: boolean | undefined) => {
    mark.mutate(
      { studentId, attended: !current },
      {
        onError: (error) =>
          Alert.alert('Не удалось отметить', error instanceof ApiError ? error.message : 'Попробуйте ещё раз.'),
      },
    );
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text variant="headlineSmall">{lecture.data.title}</Text>
      <Text style={styles.muted}>
        {formatDayDate(start)}, {formatTime(start)}
        {end ? ` – ${formatTime(end)}` : ''}
        {lecture.data.room ? ` · ауд. ${lecture.data.room}` : ''}
      </Text>

      <View style={styles.section}>
        <Text variant="labelLarge" style={styles.label}>
          Посещаемость
        </Text>
        {stats.isLoading ? (
          <Text variant="bodyMedium">Загрузка…</Text>
        ) : !stats.data ? (
          <Text variant="bodyMedium" style={styles.muted}>
            {describeError(stats.error).message}
          </Text>
        ) : (
          <>
            <Text variant="bodyLarge">
              Отмечено {stats.data.attendedCount ?? 0} из {stats.data.totalMarked ?? 0} (
              {Math.round((stats.data.attendanceRate ?? 0) * 100)}%)
            </Text>
            <ProgressBar
              progress={stats.data.attendanceRate ?? 0}
              style={styles.progressBar}
              color={theme.colors.primary}
            />
          </>
        )}
      </View>

      <View style={styles.section}>
        <Text variant="labelLarge" style={styles.label}>
          Ростер (активные зачисления курса)
        </Text>
        <Text style={styles.caption}>
          Нажмите на фото, чтобы открыть историю персонажей студента.
        </Text>

        {roster.isLoading ? (
          <Text variant="bodyMedium">Загрузка…</Text>
        ) : roster.isError ? (
          <Text variant="bodyMedium" style={styles.muted}>
            {describeError(roster.error).message}
          </Text>
        ) : roster.roster.length === 0 ? (
          <EmptyState
            title="Никто не зачислен"
            description="На этот курс пока нет активных зачислений — отмечать некого."
          />
        ) : (
          roster.roster.map((entry) => {
            const name = entry.name || 'Студент ' + entry.studentId.slice(0, 8);
            return (
              <View key={entry.studentId} style={styles.rosterRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={'История персонажей · ' + name}
                  onPress={() => setProfile({ id: entry.studentId, name })}
                >
                  <Avatar url={entry.photo} initials={name.charAt(0)} size={40} backgroundColor={c.navy} textColor={c.cream} />
                </Pressable>
                <View style={styles.mark}>
                  <Checkbox.Item
                    disabled={offline}
                    label={name}
                    status={entry.attended === undefined ? 'indeterminate' : entry.attended ? 'checked' : 'unchecked'}
                    onPress={() => handleToggle(entry.studentId, entry.attended)}
                  />
                </View>
              </View>
            );
          })
        )}
      </View>
      {profile && <CharacterHistory userId={profile.id} name={profile.name} close={() => setProfile(undefined)} />}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  rosterRow: { flexDirection: 'row', alignItems: 'center' },
  mark: { flex: 1 },
  container: {
    padding: 24,
    gap: 4,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 24,
  },
  muted: {
    opacity: 0.6,
  },
  section: {
    marginTop: 20,
  },
  label: {
    opacity: 0.6,
    marginBottom: 2,
  },
  caption: {
    opacity: 0.5,
    fontSize: 12,
    marginBottom: 8,
  },
  progressBar: {
    marginTop: 8,
    height: 8,
    borderRadius: 4,
  },
});
