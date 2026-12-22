import React from 'react';
import { View } from 'react-native';
import { UniverMark } from '../../components/UniverMark';
import { libraryStyles } from '../../theme/library';

// Положение стопки совпадает с LaunchScreen. Восстановление сессии управляет временем показа.
export function SplashScreen() {
  const styles = useStyles();
  return (
    <View style={styles.container}>
      <View style={styles.books}>
        <UniverMark />
      </View>
      <View style={styles.dots} accessible accessibilityLabel="Загрузка" accessibilityRole="progressbar">
        {[1, 0.65, 0.32].map((opacity) => (
          <View key={opacity} style={[styles.dot, { opacity }]} />
        ))}
      </View>
    </View>
  );
}

const useStyles = libraryStyles((c) => ({
  container: { flex: 1, alignItems: 'center', backgroundColor: c.background },
  books: { position: 'absolute', top: '50%', marginTop: -117.5 },
  dots: { position: 'absolute', bottom: '12%', flexDirection: 'row', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: c.terracotta },
}));
