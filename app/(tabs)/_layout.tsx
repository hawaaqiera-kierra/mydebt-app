/**
 * Bottom tab navigator.
 * The tab bar floats above the page and uses a translucent blurred background
 * (glassmorphism) while keeping the lime active bubble.
 */
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { Tabs } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { T } from '../../components/mydebt-ui';
import { colors, radius } from '../../constants/mydebt';

type IconName = keyof typeof Ionicons.glyphMap;

type TabBarProps = {
  state: {
    index: number;
    routes: { key: string; name: string }[];
  };
  emitter: {
    emit: (event: { type: 'tabPress'; target: string; canPreventDefault: true }) => {
      defaultPrevented: boolean;
    };
  };
  navigateToTab: (routeKey: string) => void;
};

const TABS: Record<string, { label: string; active: IconName; inactive: IconName }> = {
  home: { label: 'Home', active: 'home', inactive: 'home-outline' },
  debts: { label: 'Debts', active: 'card', inactive: 'card-outline' },
  calculator: { label: 'Affordability', active: 'calculator', inactive: 'calculator-outline' },
  reports: { label: 'Reports', active: 'bar-chart', inactive: 'bar-chart-outline' },
  settings: { label: 'Profile', active: 'person', inactive: 'person-outline' },
};

function CustomTabBar({ state, emitter, navigateToTab }: TabBarProps) {
  const insets = useSafeAreaInsets();
  const [tabsWidth, setTabsWidth] = useState(0);
  const [position] = useState(() => new Animated.Value(state.index));
  const tabWidth = tabsWidth > 0 ? tabsWidth / state.routes.length : 0;

  useEffect(() => {
    Animated.spring(position, {
      toValue: state.index,
      useNativeDriver: true,
      damping: 18,
      stiffness: 190,
      mass: 0.8,
    }).start();
  }, [position, state.index]);

  const translateX = position.interpolate({
    inputRange: state.routes.map((_, index) => index),
    outputRange: state.routes.map((_, index) => index * tabWidth),
  });

  return (
    <View style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, 8) }]}>
      <View style={styles.bar}>
        <View style={styles.blurClip} pointerEvents="none">
          <BlurView
            intensity={55}
            tint="light"
            blurMethod="dimezisBlurView"
            style={StyleSheet.absoluteFill}
          />
        </View>
        <View
          style={styles.tabs}
          onLayout={(event) => setTabsWidth(event.nativeEvent.layout.width)}>
          {tabWidth > 0 && (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.bubble,
                {
                  width: tabWidth - 6,
                  transform: [{ translateX }],
                },
              ]}
            />
          )}
          {state.routes.map((route, index) => {
            const focused = state.index === index;
            const config = TABS[route.name];
            if (!config) return null;

            return (
              <Pressable
                key={route.key}
                onPress={() => {
                  const event = emitter.emit({
                    type: 'tabPress',
                    target: route.key,
                    canPreventDefault: true,
                  });
                  if (!focused && !event.defaultPrevented) navigateToTab(route.key);
                }}
                style={styles.tab}>
                <Ionicons
                  name={focused ? config.active : config.inactive}
                  size={18}
                  color={focused ? colors.forest : colors.sage}
                />
                <T style={[styles.label, { color: focused ? colors.forest : colors.sage }]} numberOfLines={1}>
                  {config.label}
                </T>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

export default function TabLayout() {
  return (
    <Tabs
      tabBar={(props) => <CustomTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          position: 'absolute',
          backgroundColor: 'transparent',
          borderTopWidth: 0,
          elevation: 0,
        },
      }}>
      <Tabs.Screen name="home" options={{ title: 'Home' }} />
      <Tabs.Screen name="debts" options={{ title: 'Debts' }} />
      <Tabs.Screen name="calculator" options={{ title: 'Calculator' }} />
      <Tabs.Screen name="reports" options={{ title: 'Reports' }} />
      <Tabs.Screen name="settings" options={{ title: 'Profile' }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 20,
    paddingHorizontal: 14,
    paddingTop: 8,
    backgroundColor: 'transparent',
  },
  bar: {
    maxWidth: 620,
    width: '100%',
    alignSelf: 'center',
    height: 64,
    borderRadius: radius.base,
    backgroundColor: 'rgba(255,255,255,0.42)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.72)',
    flexDirection: 'row',
    paddingHorizontal: 6,
    shadowColor: colors.ink,
    shadowOpacity: 0.12,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  blurClip: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: radius.base,
    overflow: 'hidden',
  },
  tabs: {
    flex: 1,
    flexDirection: 'row',
    position: 'relative',
  },
  bubble: {
    position: 'absolute',
    top: 6,
    left: 3,
    height: 50,
    borderRadius: radius.base,
    backgroundColor: colors.lime,
    shadowColor: colors.forest,
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingVertical: 6,
  },
  label: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.1,
    textAlign: 'center',
    maxWidth: '100%',
    paddingHorizontal: 2,
    backgroundColor: 'transparent',
    // Remove any inherited text shadow/outline on Android.
    textShadowColor: 'transparent',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 0,
    includeFontPadding: false,
  },
});
