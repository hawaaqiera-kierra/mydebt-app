/** Reminder list: upcoming, due today and overdue debts. */
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  AppScreen,
  Card,
  DebtIcon,
  DebtTypePill,
  Note,
  Pill,
  SectionTitle,
  T,
} from '../components/mydebt-ui';
import { apiGet, RemindersResult } from '../constants/api';
import { colors, formatRM, radius } from '../constants/mydebt';
import { markRemindersSeen, reminderKey } from '../constants/reminder-seen';
import { getUser } from '../constants/session';

type Reminder = {
  tone: 'rust' | 'amber' | 'forest';
  debtType: string;
  title: string;
  debtName: string;
  amount: number;
  time: string;
};

export default function Reminders() {
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const user = getUser();
    if (!user) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiGet<RemindersResult>(`/api/reminders?debtorID=${user.debtorID}`);
      const rawReminders = res.reminders ?? [];
      const items: Reminder[] = rawReminders.map((r) => ({
        tone: r.overdue ? 'rust' : r.due_soon ? 'amber' : 'forest',
        debtType: r.debtType,
        title: r.overdue
          ? 'Payment overdue'
          : r.days === 0
            ? 'Payment due today'
            : 'Payment coming up',
        debtName: r.debtName,
        amount: Number(r.monthlyInstallment || 0),
        time: r.overdue ? 'Overdue' : r.days === 0 ? 'Today' : r.days === 1 ? 'Tomorrow' : `In ${r.days} days`,
      }));
      setReminders(items);

      // Opening this page counts as reading the current reminders, so the
      // Home bell dot is cleared the next time Home regains focus.
      await markRemindersSeen(user.debtorID, rawReminders.map(reminderKey));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const overdueCount = reminders.filter((r) => r.tone === 'rust').length;
  const dueSoonCount = reminders.filter((r) => r.tone === 'amber').length;
  const upcomingCount = reminders.filter((r) => r.tone === 'forest').length;

  return (
    <AppScreen title="Reminders">
      <Card style={styles.summaryCard}>
        <View style={styles.summaryTop}>
          <View style={styles.summaryIcon}>
            <Ionicons name="notifications-outline" size={21} color={colors.ink} />
          </View>
          <View style={{ flex: 1 }}>
            <T style={styles.summaryTitle}>Stay ahead of your payments</T>
            <T style={styles.summaryText}>Gentle reminders help you avoid extra charges.</T>
          </View>
        </View>

        <View style={styles.summaryStats}>
          <View style={styles.summaryStat}>
            <T style={styles.summaryValue}>{overdueCount}</T>
            <T style={styles.summaryLabel}>Overdue</T>
          </View>
          <View style={styles.summaryStat}>
            <T style={styles.summaryValue}>{dueSoonCount}</T>
            <T style={styles.summaryLabel}>Due soon</T>
          </View>
          <View style={styles.summaryStat}>
            <T style={styles.summaryValue}>{upcomingCount}</T>
            <T style={styles.summaryLabel}>Upcoming</T>
          </View>
        </View>
      </Card>

      {loading ? (
        <T style={styles.loading}>Loading reminders…</T>
      ) : error !== '' ? (
        <T style={styles.error}>{error}</T>
      ) : (
        <>
          <SectionTitle>Your reminders</SectionTitle>

          {reminders.length === 0 ? (
            <Card style={styles.emptyCard}>
              <View style={styles.emptyIcon}>
                <Ionicons name="checkmark" size={24} color={colors.ink} />
              </View>
              <T style={styles.emptyTitle}>All caught up</T>
              <T style={styles.emptyText}>No payments are due right now.</T>
            </Card>
          ) : (
            reminders.map((reminder) => (
              <Card
                key={`${reminder.debtName}-${reminder.time}`}
                style={[styles.reminderCard, reminder.tone === 'rust' && styles.overdueCard]}>
                <DebtIcon debtType={reminder.debtType} size={40} />

                <View style={{ flex: 1 }}>
                  <T style={styles.reminderTitle}>{reminder.title}</T>
                  <View style={styles.metaRow}>
                    <DebtTypePill debtType={reminder.debtType} />
                    <T style={styles.debtName} numberOfLines={1}>
                      {reminder.debtName}
                    </T>
                  </View>
                </View>

                <View style={styles.rightCol}>
                  <Pill tone={reminder.tone}>{reminder.time}</Pill>
                  <T mono style={styles.amount}>
                    {formatRM(reminder.amount)}
                  </T>
                </View>
              </Card>
            ))
          )}

          <View style={styles.noteWrap}>
            <Note icon="notifications-outline">
              Reminders are scheduled on your device. You can change them in Profile.
            </Note>
          </View>
        </>
      )}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  summaryCard: {
    backgroundColor: colors.lavenderPale,
    borderColor: colors.lavenderPale,
    marginTop: 4,
  },
  summaryTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  summaryIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.base,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryTitle: { fontSize: 15, fontWeight: '700', color: colors.ink },
  summaryText: { fontSize: 11, color: colors.inkSoft, lineHeight: 16, marginTop: 2 },
  summaryStats: {
    flexDirection: 'row',
    marginTop: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(48,78,33,0.12)',
  },
  summaryStat: { flex: 1, alignItems: 'center' },
  summaryValue: { fontSize: 20, fontWeight: '700', color: colors.ink },
  summaryLabel: { fontSize: 9.5, color: colors.inkSoft, marginTop: 2, textTransform: 'uppercase', letterSpacing: 0.4 },
  loading: { fontSize: 13, color: colors.sage, marginTop: 22 },
  error: { fontSize: 13, color: colors.rust, marginTop: 22 },
  reminderCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    marginBottom: 10,
  },
  overdueCard: { backgroundColor: colors.rustPale, borderColor: colors.rustPale },
  reminderTitle: { fontSize: 14, fontWeight: '700', color: colors.ink },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  debtName: { flexShrink: 1, fontSize: 11, color: colors.inkSoft },
  rightCol: { alignItems: 'flex-end', gap: 5 },
  amount: { fontSize: 12, fontWeight: '700', color: colors.ink },
  emptyCard: { alignItems: 'center', paddingVertical: 26 },
  emptyIcon: {
    width: 52,
    height: 52,
    borderRadius: radius.base,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: colors.ink },
  emptyText: { fontSize: 12, color: colors.sage, marginTop: 3 },
  noteWrap: { marginTop: 14 },
});
