import { useQuery } from '@tanstack/react-query';
import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { ActivityIndicator, Button, Icon, Text } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Character, getCharacterHistory, getClassmates } from '../../api/endpoints/characters';
import { Avatar } from '../../components/Avatar';
import { libraryFonts, useLibraryColors } from '../../theme/library';
import { characterUrl, moscowDate, semesterName } from './character';

export function Portrait({ character, size }: { character: Partial<Character>; size: number }) {
  const c = useLibraryColors();
  return (
    <Avatar
      size={size}
      initials={character.name?.slice(0, 1) ?? '?'}
      url={characterUrl(size > 60 ? character.imageUrl : character.thumbnailUrl)}
      backgroundColor={c.navy}
      textColor={c.cream}
    />
  );
}

interface ProfileProps {
  userId: string;
  name: string;
  close: () => void;
}

export function CharacterHistory({ userId, name, close }: ProfileProps) {
  const c = useLibraryColors();
  const history = useQuery({
    queryKey: ['characterHistory', userId],
    queryFn: () => getCharacterHistory(userId),
    staleTime: 0,
  });
  return (
    <Modal visible animationType="slide" onRequestClose={close}>
      <SafeAreaView style={[styles.page, { backgroundColor: c.background }]}>
        <View style={styles.row}>
          <Text style={[styles.title, styles.flex, { color: c.ink }]}>{name}</Text>
          <Button onPress={close}>Закрыть</Button>
        </View>
        <Text style={{ color: c.inkMuted }}>История персонажей</Text>
        <ScrollView contentContainerStyle={styles.list}>
          {history.isLoading && <ActivityIndicator />}
          {history.isError && <Button onPress={() => history.refetch()}>Повторить загрузку</Button>}
          {history.data?.length === 0 && <Text>История пока пуста</Text>}
          {history.data?.map((period, index) => (
            <View
              key={period.assignedAt + ':' + index}
              style={[styles.row, styles.item, { backgroundColor: c.surface }]}
            >
              <Portrait character={period.character} size={period.endedAt ? 52 : 86} />
              <View style={styles.flex}>
                <Text variant="titleMedium">{period.character.name}</Text>
                <Text style={{ color: c.terracotta }}>{semesterName(period.semester)}</Text>
                <Text variant="bodySmall" style={{ color: c.inkMuted }}>
                  {period.assignedAt && moscowDate(period.assignedAt)} —{' '}
                  {period.endedAt ? moscowDate(period.endedAt) : 'сейчас'}
                </Text>
              </View>
            </View>
          ))}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

export function Classmates({ userId, groupId }: { userId: string; groupId: string }) {
  const c = useLibraryColors();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<{ id: string; name: string }>();
  const peers = useQuery({
    queryKey: ['classmates', userId, groupId],
    queryFn: getClassmates,
    enabled: open,
    staleTime: 0,
  });
  return (
    <View>
      <Button icon="account-group-outline" mode="outlined" onPress={() => setOpen(!open)}>
        {open ? 'Скрыть одногруппников' : 'Одногруппники'}
      </Button>
      {open && (
        <View style={styles.list}>
          {peers.isLoading && <ActivityIndicator />}
          {peers.isError && <Button onPress={() => peers.refetch()}>Повторить загрузку</Button>}
          {peers.data?.length === 0 && <Text>В группе пока нет других студентов.</Text>}
          {peers.data?.map((peer) => {
            const name = peer.fullname || 'Студент';
            const initials = name
              .trim()
              .split(/\s+/)
              .slice(0, 2)
              .map((word) => word[0])
              .join('');
            return (
              <Pressable
                key={peer.id}
                accessibilityRole="button"
                onPress={() => setSelected({ id: peer.id, name })}
                style={[styles.row, styles.item, { backgroundColor: c.surface }]}
              >
                <Avatar
                  url={peer.avatarThumbnailUrl}
                  initials={initials}
                  size={40}
                  backgroundColor={c.navy}
                  textColor={c.cream}
                />
                <View style={styles.flex}>
                  <Text variant="titleSmall">{name}</Text>
                  <Text variant="bodySmall">{peer.character.name}</Text>
                </View>
                <Portrait character={peer.character} size={40} />
                <Icon source="chevron-right" size={18} />
              </Pressable>
            );
          })}
        </View>
      )}
      {selected && <CharacterHistory userId={selected.id} name={selected.name} close={() => setSelected(undefined)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, paddingHorizontal: 20, paddingTop: 16 },
  title: { fontFamily: libraryFonts.headingBold, fontSize: 24 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  item: { padding: 14, borderRadius: 16 },
  flex: { flex: 1 },
  list: { gap: 12, paddingVertical: 16 },
});
