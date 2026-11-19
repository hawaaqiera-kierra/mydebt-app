/** Notification inbox: only the messages that were pushed for this month's debts. */
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppScreen, Card, T } from '../components/mydebt-ui';
import { apiGet, RemindersResult } from '../constants/api';
import { buildReminderMessage, REMINDER_TITLE } from '../constants/notifications';
import { colors, radius } from '../constants/mydebt';
import { markNotificationRead, reminderKey } from '../constants/reminder-seen';
import { getUser } from '../constants/session';

type NotificationMessage = {
  title: string;
  message: string;
  time: string;
  overdue: boolean;
};

export default function Notifications() {
  const [messages, setMessages] = useState<NotificationMessage[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const getReminders = useCallback(async () => {
    const user = getUser();
    if (!user) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiGet<RemindersResult>(`/api/reminders?debtorID=${user.debtorID}`);
      const rawReminders = res.reminders ?? [];
      const items: NotificationMessage[] = rawReminders.map((r) => {
        const due = new Date(`${r.next_due}T00:00:00`);
        const kind = r.overdue ? 'overdue' : r.days === 0 ? 'due' : 'before';
        const message = buildReminderMessage(r, due, kind);
        return {
          title: REMINDER_TITLE,
          message,
          time: r.overdue ? 'Overdue' : r.days === 0 ? 'Today' : r.days === 1 ? 'Tomorrow' : `In ${r.days} days`,
          overdue: r.overdue,
        };
      });
      setMessages(items);

      // Opening this page counts as reading the current notifications, so the
      // Home bell dot is cleared the next time Home regains focus.
      await markNotificationRead(user.debtorID, rawReminders.map(reminderKey));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      getReminders();
    }, [getReminders])
  );

  return (
    <AppScreen title="Notifications">
      {loading ? (
        <T style={styles.loading}>Loading notifications…</T>
      ) : error !== '' ? (
        <T style={styles.error}>{error}</T>
      ) : messages.length === 0 ? (
        <Card style={styles.emptyCard}>
          <View style={styles.emptyIcon}>
            <Ionicons name="notifications-off-outline" size={23} color={colors.ink} />
          </View>
          <T style={styles.emptyTitle}>No notifications</T>
          <T style={styles.emptyText}>You are all caught up for this month.</T>
        </Card>
      ) : (
        messages.map((item, index) => (
          <Card
            key={`${item.title}-${item.time}-${index}`}
            style={[styles.notificationCard, item.overdue && styles.overdueCard]}>
            <View style={styles.notificationTop}>
              <View style={styles.appIcon}>
                <Ionicons name="notifications" size={15} color={colors.ink} />
              </View>
              <T style={styles.appName}>MyDebt</T>
              <T style={styles.time}>{item.time}</T>
            </View>
            <T style={styles.notificationTitle}>{item.title}</T>
            <T style={styles.notificationMessage}>{item.message}</T>
          </Card>
        ))
      )}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  loading: { fontSize: 13, color: colors.sage, marginTop: 22 },
  error: { fontSize: 13, color: colors.rust, marginTop: 22 },
  notificationCard: { padding: 14, marginBottom: 10 },
  overdueCard: { backgroundColor: colors.rustPale, borderColor: colors.rustPale },
  notificationTop: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 9 },
  appIcon: {
    width: 28,
    height: 28,
    borderRadius: 10,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  appName: { flex: 1, fontSize: 12, fontWeight: '700', color: colors.inkSoft },
  time: { fontSize: 11, color: colors.sage },
  notificationTitle: { fontSize: 14, fontWeight: '700', color: colors.ink },
  notificationMessage: { fontSize: 13, lineHeight: 19, color: colors.inkSoft, marginTop: 3 },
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
});
