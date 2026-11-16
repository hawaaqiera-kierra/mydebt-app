/**
 * Profile / settings screen.
 * Shows the static profile header, three finance stats, account actions,
 * notification toggles, privacy link and logout.
 */
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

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
  Toggle,
} from '../../components/mydebt-ui';
import { apiGet, apiPost, Debt, DtiResult, User } from '../../constants/api';
import { colors, formatRM, radius, setActiveCurrency } from '../../constants/mydebt';
import { disableDebtReminders, sendTestNotification } from '../../constants/notifications';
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
  const [reminders, setReminders] = useState(true);
  const [overdue, setOverdue] = useState(true);
  const [user, setUser] = useState<User | null>(getUser());
  const [income, setIncome] = useState<string | null>(null);
  const [expenses, setExpenses] = useState<string | null>(null);
  const [incomeAfterExpenses, setIncomeAfterExpenses] = useState<number | null>(null);
  const [activeCount, setActiveCount] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [testingNotification, setTestingNotification] = useState(false);
  const [logoutVisible, setLogoutVisible] = useState(false);

  /** Loads settings, profile, DTI and debt count together. */
  const load = useCallback(async () => {
    const current = getUser();
    if (!current) {
      router.replace('/login');
      return;
    }

    try {
      const [settingsRes, profileRes, dtiRes, debtsRes] = await Promise.all([
        apiPost<{ settings: Record<string, unknown> }>('/api/settings', { debtorID: current.debtorID }),
        apiPost<{ profile: User }>('/api/profile', { debtorID: current.debtorID }),
        apiGet<DtiResult>(`/api/dti?debtorID=${current.debtorID}`),
        apiGet<{ debts: Debt[] }>(`/api/debts?debtorID=${current.debtorID}`),
      ]);

      const s = settingsRes.settings ?? {};
      const profile = profileRes.profile;
      const nextCurrency = profile.currency || current.currency || 'MYR';

      setReminders(!!s.notify_reminders);
      setOverdue(!!s.notify_overdue);
      setIncome(profile.monthlyIncome);
      setExpenses(profile.monthlyExpenses);
      setActiveCount((debtsRes.debts ?? []).filter((d) => d.status === 'active').length);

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

      const merged = { ...current, ...profile, currency: nextCurrency };
      setUser(merged);
      setSessionUser(merged);
      setActiveCurrency(nextCurrency);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    }
  }, [router]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  /** Persists a notification preference and cancels schedules when disabled. */
  const toggleNotify = async (field: 'notify_reminders' | 'notify_overdue', value: boolean) => {
    const current = getUser();
    if (!current) return;
    setSaving(true);
    setError('');
    try {
      await apiPost('/api/settings/update', { debtorID: current.debtorID, [field]: value });
      if (field === 'notify_reminders') {
        setReminders(value);
        if (!value) void disableDebtReminders();
      }
      if (field === 'notify_overdue') setOverdue(value);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setSaving(false);
    }
  };

  /** Sends a sample local notification (~5 seconds) for device testing. */
  const testNotification = async () => {
    setError('');
    setNotice('');
    if (Platform.OS === 'web') {
      setError('Test notifications are only available on a phone or tablet.');
      return;
    }
    setTestingNotification(true);
    try {
      const scheduled = await sendTestNotification();
      if (!scheduled) {
        setError(
          'Notifications are not allowed. Enable them in Settings → Notifications → Expo Go, then try again.'
        );
      } else {
        setNotice('Test notification sent. It appears in about 5 seconds.');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send the test notification.');
    } finally {
      setTestingNotification(false);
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
          <Row onPress={() => router.push('/edit-password')}>
            <RowIcon name="key-outline" />
            <View style={styles.rowText}>
              <T style={styles.label}>Update password</T>
              <T style={styles.subLabel}>Change your login password</T>
            </View>
            <Chevron />
          </Row>
          <Row onPress={() => router.push('/update-finances')}>
            <RowIcon name="wallet-outline" />
            <View style={styles.rowText}>
              <T style={styles.label}>Update finances</T>
              <T style={styles.subLabel}>Monthly income and expenses</T>
            </View>
            <Chevron />
          </Row>
        </ListCard>
      </View>

      <View style={styles.group}>
        <GroupLabel>Notifications</GroupLabel>
        <ListCard style={styles.listCard} pad={8}>
          <Row>
            <RowIcon name="notifications-outline" />
            <View style={styles.rowText}>
              <T style={styles.label}>Payment reminders</T>
              <T style={styles.subLabel}>Remind me before each due date</T>
            </View>
            <Toggle value={reminders} onValueChange={(v) => void toggleNotify('notify_reminders', v)} />
          </Row>
          <Row>
            <RowIcon name="alert-circle-outline" />
            <View style={styles.rowText}>
              <T style={styles.label}>Overdue alerts</T>
              <T style={styles.subLabel}>Alert me when a payment is late</T>
            </View>
            <Toggle value={overdue} onValueChange={(v) => void toggleNotify('notify_overdue', v)} />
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
              <T style={styles.subLabel}>How your data is handled</T>
            </View>
            <Chevron />
          </Row>
        </ListCard>
      </View>

      <Button label="Log out" variant="danger" style={{ marginTop: 6 }} onPress={confirmLogout} />
      <Button
        label={testingNotification ? 'Sending…' : 'Send test'}
        variant="outline"
        style={{ marginTop: 10 }}
        onPress={testNotification}
        disabled={testingNotification}
      />
      {notice !== '' && <T style={styles.notice}>{notice}</T>}
      {saving && <T style={{ color: colors.sage, fontSize: 13, marginTop: 12 }}>Saving…</T>}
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
  notice: { fontSize: 12, color: colors.forest, lineHeight: 17, marginTop: 8 },
});
