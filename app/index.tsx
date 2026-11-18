/** Splash screen shown while the app decides where to navigate. */
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Animated, Easing, Image, StyleSheet, View } from 'react-native';

import { T, useLightStatusBar } from '../components/mydebt-ui';
import { colors } from '../constants/mydebt';

export default function Splash() {
  const router = useRouter();
  const [slide] = useState(new Animated.Value(0));
  useLightStatusBar();

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(slide, {
        toValue: 1,
        duration: 1200,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true,
      })
    );
    loop.start();
    const timer = setTimeout(() => router.replace('/login'), 1800);
    return () => {
      loop.stop();
      clearTimeout(timer);
    };
  }, [router, slide]);

  const translateX = slide.interpolate({ inputRange: [0, 1], outputRange: [0, 72] });

  return (
    <View style={styles.wrap}>
      <View style={styles.mark}>
        <Image source={require('../assets/images/mydebt-profile.png')} style={styles.logo} resizeMode="cover" />
      </View>
      <T mono style={styles.tagline}>
        Every ringgit, accounted for
      </T>
      <View style={styles.loader}>
        <Animated.View style={[styles.loaderBar, { transform: [{ translateX }] }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    backgroundColor: '#134D01',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  mark: {
    width: 168,
    aspectRatio: 940 / 788,
    borderRadius: 28,
    backgroundColor: '#134D01',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  logo: { width: '100%', height: '100%' },
  tagline: {
    color: 'rgba(255,255,255,0.65)',
    fontSize: 11,
    letterSpacing: 0.9,
    textTransform: 'uppercase',
  },
  loader: {
    width: 120,
    height: 3,
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: 2,
    marginTop: 30,
    overflow: 'hidden',
  },
  loaderBar: { width: 48, height: 3, borderRadius: 2, backgroundColor: colors.lime },
});
