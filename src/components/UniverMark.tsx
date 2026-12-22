import React, { createContext, useContext, useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, StyleSheet, Text, View } from 'react-native';
import { libraryFonts, libraryStyles } from '../theme/library';

const Opening = createContext<Animated.Value | null>(null);

// Один таймлайн на запуск. Смена SplashScreen на LoginScreen не закрывает книгу заново.
export function BookOpening({ children }: React.PropsWithChildren) {
  const opening = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let active = true;
    const finish = () => opening.setValue(1);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', finish);
    AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
      if (!active) return;
      if (reduced) return finish();
      Animated.timing(opening, {
        toValue: 1,
        duration: 540,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
        isInteraction: false,
      }).start();
    }, finish);
    return () => {
      active = false;
      subscription.remove();
      opening.stopAnimation();
    };
  }, [opening]);
  return <Opening.Provider value={opening}>{children}</Opening.Provider>;
}

export function UniverMark({ width = 180 }: { width?: number }) {
  const styles = useStyles();
  const opening = useContext(Opening);
  const height = (width * 11) / 12;
  const scaleY = opening?.interpolate({ inputRange: [0, 1], outputRange: [0.05, 1] }) ?? 1;
  const ribbonScale = opening?.interpolate({ inputRange: [0, 1], outputRange: [0.28, 1] }) ?? 1;
  return (
    <View style={styles.mark} accessible accessibilityLabel="Univer">
      <View style={{ width, height }}>
        <Image source={require('../../assets/brand/stack.png')} style={styles.layer} />
        <Animated.Image
          source={require('../../assets/brand/cover.png')}
          style={[styles.layer, styles.cover, { transform: [{ scaleY }] }]}
        />
        <Animated.Image
          source={require('../../assets/brand/ribbon.png')}
          style={[styles.layer, styles.ribbon, { transform: [{ scaleY: ribbonScale }] }]}
        />
      </View>
      <Animated.View style={{ opacity: opening ?? 1 }}>
        <Text allowFontScaling={false} style={[styles.title, { fontSize: width * 0.3 }]}>
          Univer
        </Text>
      </Animated.View>
    </View>
  );
}

const useStyles = libraryStyles((c) => ({
  mark: { alignItems: 'center', gap: 12 },
  layer: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  cover: { transformOrigin: '50% 45%' },
  ribbon: { transformOrigin: '50% 49%' },
  title: { color: c.ink, fontFamily: libraryFonts.headingBold },
}));
