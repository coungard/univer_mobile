import React from 'react';
import { Image, Text, useWindowDimensions, View } from 'react-native';
import { useTheme } from 'react-native-paper';
import { libraryFonts, libraryStyles } from '../theme/library';
import { SpineBand } from './SpineBand';

interface Props {
  name: string;
  detail: string;
  renderAvatar: (size: number) => React.ReactNode;
}

// Одно оформление для предпросмотра регистрации и билета с редактируемым фото.
export function StudentTicket({ name, detail, renderAvatar }: Props) {
  const { width, fontScale } = useWindowDimensions();
  const compact = width < 375 || fontScale > 1.15;
  const styles = useStyles();
  const { dark } = useTheme();
  const size = compact ? 54 : 80;
  const seal = (
    <Image
      accessible={false}
      source={require('../../assets/brand/seal.png')}
      style={[styles.seal, compact && styles.smallSeal, dark && styles.gold]}
    />
  );
  return (
    <View style={styles.shadow}>
      <View style={styles.ticket}>
        <SpineBand compact />
        <View style={styles.body}>
          <View style={styles.row}>
            <Text style={styles.heading}>СТУДЕНЧЕСКИЙ БИЛЕТ</Text>
            {compact && seal}
          </View>
          <View style={styles.row}>
            {renderAvatar(size)}
            <View style={styles.identity}>
              <Text style={[styles.name, !name && styles.placeholder]}>{name || 'Имя Фамилия'}</Text>
              <Text style={[styles.detail, !detail && styles.placeholder]}>{detail || '@логин'}</Text>
            </View>
            {!compact && seal}
          </View>
        </View>
      </View>
    </View>
  );
}

const useStyles = libraryStyles((c) => ({
  shadow: {
    shadowColor: '#492313',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 3,
    borderRadius: 16,
    backgroundColor: c.surface,
  },
  ticket: {
    borderWidth: 1,
    borderColor: c.terracotta,
    borderRadius: 16,
    overflow: 'hidden',
  },
  body: { padding: 16, gap: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heading: {
    flex: 1,
    color: c.terracotta,
    fontFamily: libraryFonts.bodyBold,
    fontSize: 13,
    letterSpacing: 1.7,
  },
  identity: { flex: 1, gap: 5 },
  name: { fontFamily: libraryFonts.headingBold, fontSize: 20, color: c.ink },
  detail: {
    fontFamily: libraryFonts.bodyRegular,
    fontSize: 13,
    color: c.inkMuted,
  },
  placeholder: { color: c.inkFaint },
  seal: { width: 68, height: 68, tintColor: c.terracotta },
  smallSeal: { width: 36, height: 36 },
  gold: { tintColor: c.gold },
}));
