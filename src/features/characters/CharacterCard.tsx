import { useConnection } from '../../api/offline';
import { useFocusEffect } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, StyleSheet, View } from 'react-native';
import { ActivityIndicator, Button, Portal, Snackbar, Text } from 'react-native-paper';
import {
  Character,
  CharacterState,
  confirmCharacter,
  drawCharacter,
  getCharacter,
} from '../../api/endpoints/characters';
import { ApiError } from '../../api/errors';
import { libraryFonts, useLibraryColors } from '../../theme/library';
import { choiceHint, moscowDate } from './character';
import { CharacterHistory, Portrait } from './CharacterHistory';

const stateKey = (userId: string) => ['character', userId] as const;

// Состояние доступности вычисляется сервером. В фоне опрос останавливается.
export function CharacterNotice({ userId }: { userId: string }) {
  const [active, setActive] = useState(AppState.currentState === 'active');
  const [visible, setVisible] = useState(false);
  const { data, refetch } = useQuery({
    queryKey: stateKey(userId),
    queryFn: getCharacter,
    enabled: active,
    refetchInterval: active ? 60_000 : false,
  });
  const available = !!data?.canDraw && !data.candidates.length;
  useEffect(() => {
    const listener = AppState.addEventListener('change', (next) => {
      setActive(next === 'active');
      if (next === 'active') refetch();
    });
    return () => listener.remove();
  }, [refetch]);
  useEffect(() => setVisible(available), [available]);
  return (
    <Portal>
      <Snackbar visible={visible} onDismiss={() => setVisible(false)} duration={6000}>
        Можно сменить персонажа. Откройте «Мой персонаж» в профиле.
      </Snackbar>
    </Portal>
  );
}

interface Choice {
  revision: string;
  characterId?: string;
}

export function CharacterCard({ userId, hasGender }: { userId: string; hasGender: boolean }) {
  const c = useLibraryColors();
  const client = useQueryClient();
  const [history, setHistory] = useState(false);
  const offline = useConnection((s) => s.disconnected || s.unavailable);
  const busy = useRef(false);
  const key = stateKey(userId);
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: key, queryFn: getCharacter });
  useFocusEffect(
    useCallback(() => {
      refetch();
    }, [refetch]),
  );

  const mutation = useMutation({
    mutationFn: ({ revision, characterId }: Choice) =>
      characterId ? confirmCharacter({ revision, characterId }) : drawCharacter({ revision }),
    onMutate: () => client.cancelQueries({ queryKey: key }),
    onSuccess: async (state: CharacterState, choice) => {
      await client.cancelQueries({ queryKey: key });
      client.setQueryData(key, state);
      if (choice.characterId) {
        for (const section of ['characterHistory', 'students', 'teachers', 'classmates']) {
          client.invalidateQueries({ queryKey: [section, userId] });
        }
      }
    },
    onError: async (error) => {
      await refetch();
      Alert.alert(
        'Проверьте выбор',
        error instanceof ApiError && error.status === 409
          ? error.message
          : 'Не удалось подтвердить результат. Перед повтором обновите профиль.',
      );
    },
    onSettled: () => {
      busy.current = false;
    },
  });

  if (isLoading) return <ActivityIndicator />;
  if (!data) return <Button onPress={() => refetch()}>Загрузить персонажа</Button>;

  const submit = (characterId?: string) => {
    if (busy.current) return;
    busy.current = true;
    mutation.mutate({ revision: data.revision, characterId });
  };
  const ask = (candidate: Character) => {
    const label = candidate.id === data.character.id ? 'Оставить' : 'Выбрать';
    Alert.alert(
      label + ' «' + candidate.name + '»?',
      'Следующая смена доступна с ' +
        moscowDate(data.semesterEndExclusive) +
        ' (МСК). Фотографию можно менять в любое время.',
      [
        { text: 'Отмена', style: 'cancel' },
        { text: label, onPress: () => submit(candidate.id) },
      ],
    );
  };
  const disabled = mutation.isPending || isError || offline;
  return (
    <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
      <Text style={[styles.heading, { color: c.terracotta }]}>МОЙ ПЕРСОНАЖ</Text>
      <View style={styles.row}>
        <Portrait character={data.character} size={86} />
        <View style={styles.flex}>
          <Text style={[styles.name, { color: c.ink }]}>{data.character.name}</Text>
          <Text variant="bodySmall" style={{ color: c.inkMuted }}>
            {data.character.mascot ? 'Талисман Univer' : 'Персонаж университета'}
          </Text>
        </View>
      </View>
      <Text style={{ color: data.available ? c.sage : c.ink }}>{choiceHint(data, hasGender)}</Text>
      {data.candidates.slice(0, 1).map((candidate) => (
        <View key={candidate.id} style={[styles.row, styles.candidate, { backgroundColor: c.accentTint }]}>
          <Portrait character={candidate} size={72} />
          <View style={styles.flex}>
            <Text variant="titleMedium">{candidate.name}</Text>
            <Button mode="outlined" disabled={disabled} onPress={() => ask(candidate)}>
              Выбрать
            </Button>
          </View>
        </View>
      ))}
      {isError && <Button onPress={() => refetch()}>Обновить выбор</Button>}
      {data.canDraw && !data.candidates.length && (
        <Button
          mode="contained"
          buttonColor={c.terracottaButton}
          textColor={c.onButton}
          disabled={disabled}
          loading={mutation.isPending}
          onPress={() => submit()}
        >
          Показать предложение
        </Button>
      )}
      {data.candidates.length > 0 && (
        <Button mode="outlined" disabled={disabled} onPress={() => ask(data.character)}>
          Оставить текущего
        </Button>
      )}
      <Button icon="history" textColor={c.terracotta} onPress={() => setHistory(true)}>
        История персонажей
      </Button>
      {history && <CharacterHistory userId={userId} name="Мои персонажи" close={() => setHistory(false)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16, borderRadius: 18, borderWidth: 1, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  flex: { flex: 1, gap: 4 },
  name: { fontFamily: libraryFonts.headingBold, fontSize: 22 },
  heading: { fontSize: 12, fontWeight: '700', letterSpacing: 1.4 },
  candidate: { padding: 10, borderRadius: 14 },
});
