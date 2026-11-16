/**
 * Local notification helpers.
 *
 * Reminder flow:
 * 1. Home calls syncDebtReminders() with active debts + payment history.
 * 2. This file schedules "before due", "due today" and overdue follow-ups.
 * 3. A payment cancels that debt's reminder for the paid month.
 *
 * All debt reminders use the title "MyDebt Payment Reminder".
 */
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import type { Debt, Payment } from './api';
import { formatRM } from './mydebt';

// Android notification channels.
export const REMINDER_CHANNEL = 'debt-reminders';
export const CODE_CHANNEL = 'account-codes';

// Bump this when reminder copy/scheduling changes. Old schedules without the
// current version are removed on app start (see clearOldDebtReminders).
const REMINDER_SCHEDULE_VERSION = 2;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

function formatDate(date: Date) {
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

/** Stable key for a calendar month, e.g. "2026-11". */
export function monthKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * Overdue copy is provider-specific:
 * - PTPTN warns about CCRIS and shows the amount still owed.
 * - BNPL providers show the late-fee-inclusive total when available.
 */
function overdueMessage(debt: Debt, due: Date) {
  const name = debt.debtName;
  const date = formatDate(due);
  const preview = debt.latePreview;

  if (debt.debtType === 'PTPTN') {
    const amount = preview ? ` You still need to pay ${formatRM(preview.totalIfLate)}.` : '';
    return `${name} was due on ${date} and is now overdue.${amount} Your CCRIS record will be affected. Pay immediately to protect your record.`;
  }

  if (preview && preview.lateFee > 0) {
    return `${name} was due on ${date} and is now overdue. With the late charge, you now need to pay ${formatRM(
      preview.totalIfLate
    )}.`;
  }

  if (preview) {
    return `${name} was due on ${date} and is now overdue. You now need to pay ${formatRM(
      preview.totalIfLate
    )}.`;
  }

  return `${name} was due on ${date} and is now overdue. Late charges apply. Pay immediately to avoid paying more.`;
}

/**
 * Requests notification permission once and creates the Android channel.
 * Returns false on web or when the user denied permission.
 */
async function ensurePermission() {
  if (Platform.OS === 'web') return false;

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(REMINDER_CHANNEL, {
      name: 'Debt payment reminders',
      // eslint-disable-next-line import/namespace
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#1B4332',
      sound: 'default',
    });

    // Android 12+ may deliver reminders late without exact-alarm access.
    try {
      const exact = await Notifications.getExactAlarmPermissionsAsync();
      if (!exact.granted && exact.canAskAgain) {
        await Notifications.requestExactAlarmPermissionsAsync();
      }
    } catch {
      // Older Android versions do not expose this permission.
    }
  }

  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;

  const requested = await Notifications.requestPermissionsAsync({
    ios: {
      allowAlert: true,
      allowBadge: false,
      allowSound: true,
    },
  });
  return requested.granted;
}

/** Schedules a sample reminder 5 seconds from now (Profile page test button). */
export async function sendTestNotification() {
  if (Platform.OS === 'web') return false;
  const allowed = await ensurePermission();
  if (!allowed) return false;

  await Notifications.scheduleNotificationAsync({
    content: {
      title: 'MyDebt Payment Reminder',
      body: "We'll give you a friendly nudge before each payment so you can pay comfortably and on time.",
      data: { url: '/home' },
      sound: 'default',
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: new Date(Date.now() + 5000),
      channelId: REMINDER_CHANNEL,
    },
  });
  return true;
}

/** Shows a 4-digit verification/reset code as a local notification. */
export async function sendCodeNotification(
  code: string,
  kind: 'verification' | 'reset',
  expiresMinutes: number
) {
  if (Platform.OS === 'web') return false;
  const allowed = await ensurePermission();
  if (!allowed) return false;

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CODE_CHANNEL, {
      name: 'Account verification codes',
      // eslint-disable-next-line import/namespace
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#6C4CF1',
      sound: 'default',
    });
  }

  const label = kind === 'reset' ? 'password reset' : 'verification';
  await Notifications.scheduleNotificationAsync({
    content: {
      title: `MyDebt ${label} email`,
      body: `Your 4-digit ${label} code is ${code}. It expires in ${expiresMinutes} minutes.`,
      data: { url: kind === 'reset' ? '/forgot' : '/login' },
      sound: 'default',
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: new Date(Date.now() + 1000),
      channelId: CODE_CHANNEL,
    },
  });
  return true;
}

/** Cancels every scheduled local notification (used when reminders are turned off). */
export async function disableDebtReminders() {
  if (Platform.OS === 'web') return;
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
  } catch (error) {
    console.warn('Could not cancel debt reminders:', error);
  }
}

/**
 * Removes reminder schedules created by older app versions.
 * This fixes stale notifications that still show old wording or amounts.
 */
export async function clearOldDebtReminders() {
  if (Platform.OS === 'web') return;
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    for (const item of scheduled) {
      const data = item.content.data as
        | { debtID?: number; dueMonth?: string; scheduleVersion?: number }
        | undefined;
      const isDebtReminder =
        data?.debtID !== undefined ||
        data?.dueMonth !== undefined ||
        item.content.title === 'MyDebt Payment Reminder';
      const isCurrentSchedule = data?.scheduleVersion === REMINDER_SCHEDULE_VERSION;
      if (isDebtReminder && !isCurrentSchedule) {
        await Notifications.cancelScheduledNotificationAsync(item.identifier);
      }
    }
  } catch (error) {
    console.warn('Could not clear old debt reminders:', error);
  }
}

/** Cancels reminders for one debt/month after a payment has been logged. */
export async function cancelDebtMonthReminders(debtID: number, dueMonth: string) {
  if (Platform.OS === 'web') return;
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    for (const item of scheduled) {
      const data = item.content.data as { debtID?: number; dueMonth?: string } | undefined;
      if (data?.debtID === debtID && data?.dueMonth === dueMonth) {
        await Notifications.cancelScheduledNotificationAsync(item.identifier);
      }
    }
  } catch (error) {
    console.warn('Could not cancel this month reminders:', error);
  }
}

type Candidate = {
  date: Date;
  due: Date;
  debt: Debt;
  kind: 'before' | 'due' | 'overdue';
  dueMonth: string;
};

/** Human-language body for a before/due/overdue reminder. */
function reminderBody(item: Candidate) {
  const date = formatDate(item.due);

  if (item.kind === 'overdue') {
    return overdueMessage(item.debt, item.due);
  }
  if (item.kind === 'due') {
    return `${item.debt.debtName} is due today (${date}). Pay today and keep your plan on track. You can do it!`;
  }
  return `${item.debt.debtName} is due on ${date}. Paying a little early keeps things stress-free. You've got this!`;
}

/**
 * Rebuilds the local reminder schedule.
 * For the next 6 months each active debt gets:
 * - a reminder `reminderDaysBefore` days before the due date
 * - a due-date notification
 * - follow-ups 1 and 3 days after the due date
 * Months that already have a logged payment are skipped.
 * iOS allows up to 64 pending notifications, so only the soonest 60 are kept.
 */
export async function syncDebtReminders(debts: Debt[], enabled: boolean, paymentHistory: Payment[] = []) {
  if (Platform.OS === 'web') return 0;

  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
    if (!enabled) return 0;
    if (!(await ensurePermission())) return 0;

    const paidMonths = new Set(
      paymentHistory.map((payment) => {
        const date = new Date(payment.paymentDate);
        return `${payment.debtID}-${monthKey(date)}`;
      })
    );

    const now = new Date();
    const candidates: Candidate[] = [];

    for (const debt of debts.filter((item) => item.status === 'active')) {
      const dueDay = Number(debt.dueDate);
      const rawReminderDays = Number(debt.reminderDaysBefore ?? 3);
      const reminderDays = Number.isFinite(rawReminderDays)
        ? Math.min(14, Math.max(0, Math.round(rawReminderDays)))
        : 3;
      if (!Number.isInteger(dueDay) || dueDay < 1) continue;

      for (let offset = 0; offset < 6; offset += 1) {
        const month = new Date(now.getFullYear(), now.getMonth() + offset, 1);
        const dueMonth = monthKey(month);
        if (paidMonths.has(`${debt.debtID}-${dueMonth}`)) continue;

        const lastDay = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
        const due = new Date(
          month.getFullYear(),
          month.getMonth(),
          Math.min(dueDay, lastDay),
          9,
          0,
          0,
          0
        );

        const before = new Date(due.getFullYear(), due.getMonth(), due.getDate() - reminderDays, 9, 0, 0, 0);
        if (before.getTime() > now.getTime()) {
          candidates.push({ date: before, due, debt, kind: 'before', dueMonth });
        }
        if (due.getTime() > now.getTime()) {
          candidates.push({ date: due, due, debt, kind: 'due', dueMonth });
        }
        const overdue1 = new Date(due.getFullYear(), due.getMonth(), due.getDate() + 1, 9, 0, 0, 0);
        if (overdue1.getTime() > now.getTime()) {
          candidates.push({ date: overdue1, due, debt, kind: 'overdue', dueMonth });
        }
        const overdue3 = new Date(due.getFullYear(), due.getMonth(), due.getDate() + 3, 9, 0, 0, 0);
        if (overdue3.getTime() > now.getTime()) {
          candidates.push({ date: overdue3, due, debt, kind: 'overdue', dueMonth });
        }
      }
    }

    candidates.sort((a, b) => a.date.getTime() - b.date.getTime());
    const schedule = candidates.slice(0, 60);

    for (const item of schedule) {
      const title = 'MyDebt Payment Reminder';
      const body = reminderBody(item);

      await Notifications.scheduleNotificationAsync({
        content: {
          title,
          body,
          data: {
            url: '/payment-tracker',
            debtID: item.debt.debtID,
            dueMonth: item.dueMonth,
            scheduleVersion: REMINDER_SCHEDULE_VERSION,
          },
          sound: 'default',
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: item.date,
          channelId: REMINDER_CHANNEL,
        },
      });
    }

    return schedule.length;
  } catch (error) {
    console.warn('Could not schedule debt reminders:', error);
    return 0;
  }
}
