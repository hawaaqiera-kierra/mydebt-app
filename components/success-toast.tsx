/**
 * Global success toast.
 * Wrap the app in SuccessToastProvider and call useSuccessToast().showSuccess(message).
 */
import { Ionicons } from '@expo/vector-icons';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { T } from './mydebt-ui';
import { colors, radius } from '../constants/mydebt';

const TOAST_DURATION = 5000;

type SuccessToastContextValue = {
  showSuccess: (message: string) => void;
};

const SuccessToastContext = createContext<SuccessToastContextValue | null>(null);

export function useSuccessToast() {
  const context = useContext(SuccessToastContext);
  if (!context) {
    throw new Error('useSuccessToast must be used inside SuccessToastProvider');
  }
  return context.showSuccess;
}

export function SuccessToastProvider({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const [message, setMessage] = useState<string | null>(null);
  const [translateY] = useState(() => new Animated.Value(-120));
  const [opacity] = useState(() => new Animated.Value(0));
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showSuccess = useCallback(
    (nextMessage: string) => {
      if (hideTimer.current) {
        clearTimeout(hideTimer.current);
        hideTimer.current = null;
      }

      setMessage(nextMessage);
      translateY.stopAnimation();
      opacity.stopAnimation();

      Animated.parallel([
        Animated.timing(translateY, {
          toValue: 0,
          duration: 260,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 220,
          useNativeDriver: Platform.OS !== 'web',
        }),
      ]).start();

      hideTimer.current = setTimeout(() => {
        Animated.parallel([
          Animated.timing(translateY, {
            toValue: -120,
            duration: 240,
            easing: Easing.in(Easing.cubic),
            useNativeDriver: Platform.OS !== 'web',
          }),
          Animated.timing(opacity, {
            toValue: 0,
            duration: 200,
            useNativeDriver: Platform.OS !== 'web',
          }),
        ]).start(({ finished }) => {
          if (finished) setMessage(null);
        });
      }, TOAST_DURATION);
    },
    [opacity, translateY]
  );

  useEffect(
    () => () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
    },
    []
  );

  const value = useMemo(() => ({ showSuccess }), [showSuccess]);

  return (
    <SuccessToastContext.Provider value={value}>
      {children}
      {message !== null && (
        <Animated.View
          pointerEvents="none"
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={[
            styles.wrap,
            {
              top: insets.top + 10,
              opacity,
              transform: [{ translateY }],
            },
          ]}>
          <View style={styles.toast}>
            <View style={styles.icon}>
              <Ionicons name="checkmark" size={16} color={colors.white} />
            </View>
            <T style={styles.text}>{message}</T>
          </View>
        </Animated.View>
      )}
    </SuccessToastContext.Provider>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 9999,
    elevation: 20,
  },
  toast: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: radius.base,
    borderWidth: 1,
    borderColor: colors.limeDeep,
    backgroundColor: colors.lime,
    shadowColor: colors.forest,
    shadowOpacity: 0.25,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  icon: {
    width: 30,
    height: 30,
    borderRadius: radius.base,
    backgroundColor: colors.forest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, color: colors.ink, fontSize: 13, fontWeight: '600', lineHeight: 18 },
});
