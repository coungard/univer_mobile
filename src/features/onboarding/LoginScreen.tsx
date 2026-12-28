import { useConnection } from '../../api/offline';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useLayoutEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, ScrollView, StatusBar, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Snackbar, Text, useTheme } from 'react-native-paper';
import { UniverMark } from '../../components/UniverMark';
import { ErrorBanner } from '../../components/ErrorBanner';
import { SpineBand } from '../../components/SpineBand';
import { useSessionNoticeStore } from '../../auth/sessionNotice';
import { useAuth } from '../../auth/useAuth';
import { AuthStackParamList } from '../../navigation/types';
import { libraryFonts, libraryStyles, useLibraryColors } from '../../theme/library';

type Props = NativeStackScreenProps<AuthStackParamList, 'Login'>;

export function LoginScreen({ navigation }: Props) {
  const c = useLibraryColors();
  const { width, height } = useWindowDimensions();
  const styles = useStyles();
  const markWidth = Math.min(180, width * 0.44, height * 0.225);
  const mark = useRef<React.ComponentRef<typeof View>>(null);
  const progress = useRef(new Animated.Value(0)).current;
  const offset = useRef(new Animated.Value(0)).current;

  // Measure the final position after safe insets and text layout, then move from the splash anchor.
  useLayoutEffect(() => {
    let active = true;
    mark.current?.measureInWindow((_, y) => {
      if (!active) return;
      offset.setValue(height / 2 - 35 - (markWidth * 11) / 24 - y);
      AccessibilityInfo.isReduceMotionEnabled().then(
        (reduced) => {
          if (!active) return;
          if (reduced) {
            progress.setValue(1);
            return;
          }
          Animated.timing(progress, {
            toValue: 1,
            duration: 360,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
            isInteraction: false,
          }).start();
        },
        () => progress.setValue(1)
      );
    });
    return () => {
      active = false;
      progress.stopAnimation();
    };
  }, [height, markWidth, offset, progress]);
  const translateY = Animated.multiply(offset, Animated.subtract(1, progress));
  const scale = progress.interpolate({ inputRange: [0, 1], outputRange: [180 / markWidth, 1] });
  const { dark } = useTheme();
  const offline = useConnection((s) => s.disconnected);
  const { isLoggingIn, loginError, login } = useAuth();
  const notice = useSessionNoticeStore((state) => state.notice);
  const dismissNotice = useSessionNoticeStore((state) => state.dismiss);

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} />
      <Animated.View style={{ transform: [{ scaleX: progress }] }}>
        <SpineBand compact />
      </Animated.View>
      <ScrollView contentContainerStyle={styles.layout} bounces={false}>
        <ErrorBanner message={loginError} onDismiss={() => {}} />

        <View style={styles.content}>
          <View ref={mark} collapsable={false}>
            <Animated.View style={{ transform: [{ translateY }, { scale }] }}>
              <UniverMark width={markWidth} />
            </Animated.View>
          </View>
          <Animated.View style={{ opacity: progress }}>
            <Text style={styles.subtitle}>Расписание, лекции и посещаемость</Text>
          </Animated.View>
        </View>

        <View style={styles.actions}>
          <Button
            mode="contained"
            onPress={() => login()}
            loading={isLoggingIn}
            disabled={offline || isLoggingIn}
            buttonColor={c.terracottaButton}
            textColor={c.onButton}
            style={styles.primaryButton}
            contentStyle={styles.primaryButtonContent}
            labelStyle={styles.primaryButtonLabel}
          >
            Войти
          </Button>

          <Button
            mode="outlined"
            onPress={() => navigation.navigate('RegisterRoleChoice')}
            disabled={offline || isLoggingIn}
            textColor={c.terracottaButton}
            style={styles.secondaryButton}
            contentStyle={styles.secondaryButtonContent}
            labelStyle={styles.secondaryButtonLabel}
          >
            Зарегистрироваться
          </Button>
        </View>
      </ScrollView>
      {/* How the last session ended, e.g. «Аккаунт удалён» (issue #86). */}
      <Snackbar visible={!!notice} onDismiss={dismissNotice} duration={4000}>
        {notice ?? ''}
      </Snackbar>
    </SafeAreaView>
  );
}

const useStyles = libraryStyles((c) => ({
  container: {
    flex: 1,
    backgroundColor: c.background,
  },
  layout: { flexGrow: 1 },
  content: {
    paddingVertical: 28,
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    paddingHorizontal: 40,
  },
  subtitle: {
    fontFamily: libraryFonts.bodyRegular,
    fontSize: 17,
    textAlign: 'center',
    color: c.inkMuted,
    maxWidth: 245,
    lineHeight: 24,
  },
  actions: {
    paddingHorizontal: 24,
    paddingBottom: 24,
    gap: 12,
  },
  primaryButton: {
    borderRadius: 10,
  },
  primaryButtonContent: {
    height: 56,
  },
  primaryButtonLabel: {
    fontFamily: libraryFonts.bodyBold,
    fontSize: 16,
  },
  secondaryButton: {
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: c.terracottaButton,
  },
  secondaryButtonContent: {
    height: 54,
  },
  secondaryButtonLabel: {
    fontFamily: libraryFonts.bodyBold,
    fontSize: 16,
  },
}));
