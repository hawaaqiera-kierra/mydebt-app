/**
 * Profile / settings screen.
 * Shows the static profile header, three finance stats, account actions,
 * privacy link, a "Try On" push notification reminder (phone only) and logout.
 */
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';

import {
  AppScreen,
  Avatar,
  Button,
  Card,
  Chevron,
  ConfirmDialog,
  ListCard,
  Row,
  T,
} from '../../components/mydebt-ui';
import { apiGet, apiPost, Debt, DtiResult, User } from '../../constants/api';
import { colors, formatRM, radius } from '../../constants/mydebt';
import {
  getNotificationAccess,
  NotificationAccess,
  sendExampleNotification,
} from '../../constants/notifications';
import { clearUser, getUser, setUser as setSessionUser } from '../../constants/session';

function GroupLabel({ children }: { children: string }) {
  return (
    <T mono style={styles.groupLabel}>
      {children}
    </T>
  );
}

function RowIcon({ name }: { name: keyof typeof Ionicons.glyphMap }) {
  return (
    <View style={styles.rowIcon}>
      <Ionicons name={name} size={16} color={colors.forest} />
    </View>
  );
}

export default function Settings() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(getUser());
  const [income, setIncome] = useState<string | null>(null);
  const [expenses, setExpenses] = useState<string | null>(null);
  const [incomeAfterExpenses, setIncomeAfterExpenses] = useState<number | null>(null);
  const [activeCount, setActiveCount] = useState(0);
  const [error, setError] = useState('');
  const [notifyError, setNotifyError] = useState('');
  const [trying, setTrying] = useState(false);
  const [notificationAccess, setNotificationAccess] = useState<NotificationAccess>(
    Platform.OS === 'web' ? 'unavailable' : 'ask'
  );
  const [exampleDebt, setExampleDebt] = useState<Debt | null>(null);
  const [logoutVisible, setLogoutVisible] = useState(false);

  /** Loads settings, profile, DTI and debt count together. */
  const viewProfile = useCallback(async () => {
    const current = getUser();
    if (!current) {
      router.replace('/login');
      return;
    }

    try {
      const [profileRes, dtiRes, debtsRes] = await Promise.all([
        apiPost<{ profile: User }>('/api/profile', { debtorID: current.debtorID }),
        apiGet<DtiResult>(`/api/dti?debtorID=${current.debtorID}`),
        apiGet<{ debts: Debt[] }>(`/api/debts?debtorID=${current.debtorID}`),
      ]);

      const profile = profileRes.profile;
      setIncome(profile.monthlyIncome);
      setExpenses(profile.monthlyExpenses);
      const activeDebts = (debtsRes.debts ?? []).filter((d) => d.status === 'active');
      setActiveCount(activeDebts.length);
      // The example reminder uses one of the user's own debts when they have one.
      setExampleDebt(activeDebts[0] ?? null);

      const profileIncome = profile.monthlyIncome !== null ? Number(profile.monthlyIncome) : null;
      const profileExpenses = profile.monthlyExpenses !== null ? Number(profile.monthlyExpenses) : null;
      const computedIncomeAfterExpenses =
        profileIncome !== null && profileExpenses !== null
          ? Math.max(0, profileIncome - profileExpenses)
          : null;
      setIncomeAfterExpenses(
        dtiRes.incomeAfterExpenses !== undefined
          ? Number(dtiRes.incomeAfterExpenses)
          : computedIncomeAfterExpenses
      );

      const merged = { ...current, ...profile };
      setUser(merged);
      setSessionUser(merged);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    }
  }, [router]);

  useFocusEffect(
    useCallback(() => {
      viewProfile();
      // Re-check on focus: the user may have changed it in the phone's Settings.
      getNotificationAccess().then(setNotificationAccess).catch(() => {});
    }, [viewProfile])
  );

  /**
   * "Try On": asks for notification permission if needed, then shows an
   * example payment reminder (~5 seconds). If notifications were turned off
   * and the prompt can no longer be shown, opens the phone's Settings instead.
   */
  const tryReminder = async () => {
    setNotifyError('');
    if (notificationAccess === 'blocked') {
      void Linking.openSettings();
      return;
    }
    setTrying(true);
    try {
      const shown = await sendExampleNotification(exampleDebt);
      const access = await getNotificationAccess();
      setNotificationAccess(access);
      if (!shown) {
        setNotifyError("Notifications are off. Turn them on for MyDebt in your phone's Settings.");
      }
    } catch (e) {
      setNotifyError(e instanceof Error ? e.message : 'Could not show the reminder.');
    } finally {
      setTrying(false);
    }
  };

  const confirmLogout = () => setLogoutVisible(true);

  return (
    <AppScreen title="Profile" back={false}>
      <View style={styles.profile}>
        <Avatar />
        <View style={{ flex: 1 }}>
          <T style={{ fontWeight: '600', fontSize: 15 }}>{user?.debtorName ?? 'Loading…'}</T>
          <T style={{ fontSize: 12, color: colors.inkSoft }}>{user?.debtorEmail ?? '—'}</T>
        </View>
        <View style={styles.activePill}>
          <T style={styles.activePillText}>{activeCount} active</T>
        </View>
      </View>

      <Card style={{ flexDirection: 'row', marginBottom: 18, paddingHorizontal: 0 }}>
        <Stat
          value={incomeAfterExpenses === null ? '—' : formatRM(incomeAfterExpenses)}
          label="Income after expenses"
        />
        <Stat value={income === null ? '—' : formatRM(Number(income))} label="Monthly income" />
        <Stat value={expenses === null ? '—' : formatRM(Number(expenses))} label="Monthly expenses" last />
      </Card>

      <View style={styles.group}>
        <GroupLabel>Account</GroupLabel>
        <ListCard style={styles.listCard} pad={8}>
          <Row onPress={() => router.push('/edit-profile')}>
            <RowIcon name="person-outline" />
            <View style={styles.rowText}>
              <T style={styles.label}>Update profile</T>
            </View>
            <Chevron />
          </Row>
        </ListCard>
      </View>

      <View style={styles.group}>
        <GroupLabel>Debt tools</GroupLabel>
        <ListCard style={styles.listCard} pad={8}>
          <Row onPress={() => router.push('/calendar')}>
            <RowIcon name="calendar-outline" />
            <View style={styles.rowText}>
              <T style={styles.label}>Payment calendar</T>
            </View>
            <Chevron />
          </Row>
        </ListCard>
      </View>

      <View style={styles.group}>
        <GroupLabel>Privacy</GroupLabel>
        <ListCard style={styles.listCard} pad={8}>
          <Row onPress={() => router.push('/privacy-policy')}>
            <RowIcon name="shield-checkmark-outline" />
            <View style={styles.rowText}>
              <T style={styles.label}>Privacy policy</T>
            </View>
            <Chevron />
          </Row>
        </ListCard>
      </View>

      {Platform.OS !== 'web' && (
        <View style={styles.group}>
          <GroupLabel>Notifications</GroupLabel>
          <ListCard style={styles.listCard} pad={8}>
            <Row>
              <RowIcon name="notifications-outline" />
              <View style={styles.rowText}>
                <T style={styles.label}>Push Notification Reminder</T>
              </View>
              <Button
                label="Try On"
                variant="outline"
                style={styles.tryButton}
                onPress={tryReminder}
                disabled={trying}
              />
            </Row>
          </ListCard>
          {notifyError !== '' && <T style={styles.notifyError}>{notifyError}</T>}
        </View>
      )}

      <Button label="Log out" variant="danger" style={{ marginTop: 6 }} onPress={confirmLogout} />
      {error !== '' && <T style={{ color: colors.rust, fontSize: 13, marginTop: 12 }}>{error}</T>}

      <ConfirmDialog
        visible={logoutVisible}
        title="Log out"
        message="Are you sure you want to log out?"
        onClose={() => setLogoutVisible(false)}
        horizontal
        actions={[
          {
            label: 'Log out',
            variant: 'danger',
            onPress: () => {
              setLogoutVisible(false);
              clearUser();
              router.replace('/login');
            },
          },
          { label: 'Cancel', variant: 'ghost', onPress: () => setLogoutVisible(false) },
        ]}
      />
    </AppScreen>
  );
}

function Stat({
  value,
  label,
  color = colors.ink,
  last,
}: {
  value: string;
  label: string;
  color?: string;
  last?: boolean;
}) {
  return (
    <View style={[styles.stat, !last && styles.statBorder]}>
      <T mono style={{ fontWeight: '700', fontSize: 16, color }}>
        {value}
      </T>
      <T style={{ fontSize: 11, color: colors.sage }}>{label}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  profile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
    backgroundColor: colors.lavenderPale,
    borderRadius: 24,
    padding: 14,
  },
  stat: { flex: 1, alignItems: 'center' },
  statBorder: { borderRightWidth: 1, borderRightColor: colors.line },
  activePill: {
    backgroundColor: colors.lime,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  activePillText: { fontSize: 10, fontWeight: '700', color: colors.ink },
  group: { marginBottom: 22 },
  listCard: { paddingVertical: 6 },
  groupLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.sage,
    textTransform: 'uppercase',
    letterSpacing: 0.7,
    marginBottom: 8,
  },
  rowIcon: {
    width: 34,
    height: 34,
    borderRadius: radius.base,
    backgroundColor: colors.paper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: { flex: 1 },
  label: { fontSize: 14, fontWeight: '600', color: colors.ink },
  subLabel: { fontSize: 11, color: colors.sage, marginTop: 2 },
  notifyError: { fontSize: 12, color: colors.rust, lineHeight: 17, marginTop: 8 },
  tryButton: { paddingVertical: 8, paddingHorizontal: 16, minHeight: 0 },
});
