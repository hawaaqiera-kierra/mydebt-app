/**
 * Payment tracker.
 * Logs one payment per debt per calendar month and shows the on-time/late
 * confirmation dialog with the applicable late fee.
 */
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  AppScreen,
  Button,
  Card,
  ConfirmDialog,
  DebtIcon,
  DebtTypePill,
  Pill,
  SectionTitle,
  T,
} from '../components/mydebt-ui';
import { useSuccessToast } from '../components/success-toast';
import { apiGet, apiPost, CalendarResult, Debt, Payment } from '../constants/api';
import { colors, formatRM } from '../constants/mydebt';
import { cancelPaidReminder, monthKey } from '../constants/notifications';
import { getUser } from '../constants/session';

function today() {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

function parseDateOnly(value?: string | null) {
  if (!value) return null;
  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    const [year, month, day] = text.split('-').map(Number);
    if (!year || !month || !day) return null;
    return new Date(year, month - 1, day);
  }
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return null;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function effectiveStartDate(debt: Debt) {
  const startDate = parseDateOnly(debt.startDate);
  const addedDate = parseDateOnly(debt.created_at);
  return startDate && addedDate
    ? new Date(Math.max(startDate.getTime(), addedDate.getTime()))
    : startDate || addedDate;
}

/** Due date in a specific month, or null if the debt did not exist yet. */
function dueDateForMonth(debt: Debt, year: number, monthIndex: number) {
  const dueDay = Number(debt.dueDate || 1);
  const lastDay = new Date(year, monthIndex + 1, 0).getDate();
  const due = new Date(year, monthIndex, Math.min(dueDay, lastDay));
  const effectiveStart = effectiveStartDate(debt);
  if (effectiveStart && due < effectiveStart) return null;
  return due;
}

/**
 * The next due date for this debt. If this month's due day passed before the
 * debt started, the first payment is next month instead of immediately overdue.
 */
function nextDueDate(debt: Debt, now: Date = new Date()) {
  return (
    dueDateForMonth(debt, now.getFullYear(), now.getMonth()) ??
    dueDateForMonth(debt, now.getFullYear(), now.getMonth() + 1) ??
    new Date(now.getFullYear(), now.getMonth() + 1, Number(debt.dueDate || 1))
  );
}

function daysUntil(date: Date, now: Date = new Date()) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((date.getTime() - start.getTime()) / (24 * 60 * 60 * 1000));
}

function monthKeyFor(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatPaymentDate(value?: string | null) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value).slice(0, 10);
  return `${date.getDate()} ${MONTHS_SHORT[date.getMonth()]} ${date.getFullYear()}`;
}

/** Local midnight for a date value, so comparisons ignore time zones. */
function toLocalDay(value?: string | null) {
  if (!value) return null;
  const date = new Date(value);
  if (!Number.isNaN(date.getTime())) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
  }
  const [year, month, day] = String(value).slice(0, 10).split('-').map(Number);
  if (!year || !month || !day) return null;
  return new Date(year, month - 1, day);
}

function ordinalSuffix(n: number) {
  const v = n % 100;
  const s = ['th', 'st', 'nd', 'rd'];
  return v >= 11 && v <= 13 ? 'th' : s[Math.min(v % 10, 3)];
}

function dueLabel(days: number) {
  if (days < 0) return `Overdue by ${Math.abs(days)} day${Math.abs(days) === 1 ? '' : 's'}`;
  if (days === 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  return `Due in ${days} days`;
}

/** Amount that would be paid now (remaining balance if smaller than instalment). */
function paymentAmount(debt: Debt) {
  return Math.min(Number(debt.monthlyInstallment || 0), Number(debt.remainingAmount || 0));
}

export default function PaymentTracker() {
  const router = useRouter();
  const showSuccess = useSuccessToast();
  const [debts, setDebts] = useState<Debt[]>([]);
  const [paidThisMonth, setPaidThisMonth] = useState<Set<number>>(new Set());
  const [monthFilter, setMonthFilter] = useState<'current' | 'next' | 'previous' | 'all'>('current');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'overdue' | 'completed'>('all');
  const [pending, setPending] = useState<Debt | null>(null);
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [lateInfo, setLateInfo] = useState<{
    debtName: string;
    debtType: string;
    amount: number;
    penalty: number;
  } | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  /** Loads active debts and this month's calendar to know what is already paid. */
  const viewPaymentHistory = useCallback(async () => {
    const user = getUser();
    if (!user) {
      router.replace('/login');
      return;
    }
    try {
      const now = new Date();
      const [debtsRes, calendarRes] = await Promise.all([
        apiGet<{ debts: Debt[] }>(`/api/debts?debtorID=${user.debtorID}`),
        apiGet<CalendarResult>(
          `/api/calendar?debtorID=${user.debtorID}&year=${now.getFullYear()}&month=${now.getMonth() + 1}`
        ),
      ]);
      const allDebts = debtsRes.debts ?? [];
      setDebts(allDebts);
      setPaidThisMonth(
        new Set((calendarRes.events ?? []).filter((event) => event.paid).map((event) => event.debtID))
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    }
  }, [router]);

  useFocusEffect(
    useCallback(() => {
      viewPaymentHistory();
    }, [viewPaymentHistory])
  );

  /** Opens the confirmation dialog and stores the debt being paid. */
  const openPayment = (debt: Debt) => {
    const value = paymentAmount(debt);
    if (!Number.isFinite(value) || value <= 0) {
      setError('This debt has no payment amount left.');
      return;
    }
    setError('');
    setPending(debt);
    setConfirmVisible(true);
  };

  const closeConfirm = () => {
    if (saving) return;
    setConfirmVisible(false);
    setPending(null);
  };

  /**
   * Logs the payment, then cancels that debt/month's local reminders.
   * A 409 from the backend means a payment already exists for this month.
   */
  const logPayment = async (debt: Debt) => {
    const user = getUser();
    if (!user) return;
    const value = paymentAmount(debt);

    setConfirmVisible(false);
    setSaving(true);
    setError('');
    try {
      const res = await apiPost<{
        ok: boolean;
        late: boolean;
        chargeRate: number;
        penalty: number;
        totalAmount: number;
        debt: Debt;
        history: Payment[];
        payment: Payment;
      }>(`/api/debts/${debt.debtID}/payments`, {
        debtorID: user.debtorID,
        amount: value,
        paymentDate: today(),
        paymentStatus: 'completed',
        paymentTime: new Date().toTimeString().slice(0, 8),
      });

      setPending(null);
      void cancelPaidReminder(debt.debtID, monthKey(new Date()));
      if (!res.late) {
        showSuccess('Your Debt Payment Successfully Logged');
      }
      await viewPaymentHistory();

      if (res.late) {
        setLateInfo({
          debtName: debt.debtName,
          debtType: debt.debtType,
          amount: Number(res.payment?.amount ?? res.totalAmount ?? value + res.penalty),
          penalty: res.penalty,
        });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setSaving(false);
    }
  };

  const closeLateInfo = () => {
    setLateInfo(null);
    showSuccess('Your Debt Payment Successfully Logged');
  };

  const pendingValue = pending ? paymentAmount(pending) : 0;
  const pendingPastDue = pending ? daysUntil(nextDueDate(pending)) < 0 : false;
  const pendingLateTotal = pending?.latePreview?.totalIfLate ?? pendingValue;
  const pendingLateFee = pending?.latePreview?.lateFee ?? 0;
  const now = new Date();
  const currentMonthKey = monthKeyFor(now);
  const nextMonthDate = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const nextMonthKey = monthKeyFor(nextMonthDate);
  const previousMonthKey = monthKeyFor(new Date(now.getFullYear(), now.getMonth() - 1, 1));
  const activeDebts = debts.filter((debt) => debt.status === 'active');
  const statusFor = (debt: Debt) => {
    if (monthFilter === 'previous') return debt.paymentStatusByMonth?.[previousMonthKey] ?? null;
    if (monthFilter === 'next') {
      return debt.paymentStatusByMonth?.[nextMonthKey] ?? 'pending';
    }
    return debt.currentPaymentStatus ?? (monthFilter === 'all' ? 'pending' : null);
  };
  /** Completed payments only count as overdue when they were paid late. */
  const displayStatusFor = (debt: Debt) => {
    const base = statusFor(debt);
    if (base !== 'completed') return base;
    const monthDate =
      monthFilter === 'previous'
        ? new Date(now.getFullYear(), now.getMonth() - 1, 1)
        : monthFilter === 'next'
          ? new Date(now.getFullYear(), now.getMonth() + 1, 1)
          : new Date(now.getFullYear(), now.getMonth(), 1);
    const key = monthKeyFor(monthDate);
    const due = dueDateForMonth(debt, monthDate.getFullYear(), monthDate.getMonth());
    const paid = toLocalDay(debt.paymentDatesByMonth?.[key]);
    return paid && due && paid > due ? 'overdue' : 'completed';
  };
  /** SDD method: filterPaymentStatus(). */
  const filterPaymentStatus = (debt: Debt) =>
    statusFilter === 'all' || displayStatusFor(debt) === statusFilter;
  const monthDebts =
    monthFilter === 'previous'
      ? debts.filter((debt) => Boolean(debt.paymentStatusByMonth?.[previousMonthKey]))
      : monthFilter === 'current'
        ? activeDebts.filter((debt) => Boolean(debt.currentPaymentStatus))
        : monthFilter === 'next'
          ? activeDebts.filter((debt) =>
              Boolean(dueDateForMonth(debt, nextMonthDate.getFullYear(), nextMonthDate.getMonth()))
            )
          : activeDebts;
  const visibleDebts = monthDebts.filter(filterPaymentStatus);
  const orderedDebts = [...visibleDebts].sort((a, b) => {
    const statusRank = (debt: Debt) => {
      const status = statusFor(debt);
      if (monthFilter === 'previous') {
        return status === 'overdue' ? 0 : status === 'pending' ? 1 : 2;
      }
      if (monthFilter === 'next') return 0;
      return status === 'completed' || paidThisMonth.has(debt.debtID) ? 1 : 0;
    };
    const rank = statusRank(a) - statusRank(b);
    if (rank !== 0) return rank;
    if (monthFilter === 'previous') return Number(a.dueDate) - Number(b.dueDate);
    if (monthFilter === 'next') {
      const dueA = dueDateForMonth(a, nextMonthDate.getFullYear(), nextMonthDate.getMonth());
      const dueB = dueDateForMonth(b, nextMonthDate.getFullYear(), nextMonthDate.getMonth());
      return (dueA?.getTime() ?? 0) - (dueB?.getTime() ?? 0);
    }
    return nextDueDate(a).getTime() - nextDueDate(b).getTime();
  });

  return (
    <AppScreen title="Log payment">
      <View style={styles.introCard}>
        <T style={styles.intro}>One payment per debt each month.</T>
      </View>

      <View style={styles.filterSection}>
        <T style={styles.filterLabel}>Month</T>
        <View style={styles.filterRow}>
          {[
            { key: 'current' as const, label: 'This month' },
            { key: 'next' as const, label: 'Next month' },
            { key: 'previous' as const, label: 'Last month' },
            { key: 'all' as const, label: 'All' },
          ].map((filter) => {
            const active = monthFilter === filter.key;
            return (
              <Pressable
                key={filter.key}
                onPress={() => setMonthFilter(filter.key)}
                style={[styles.filterChip, active && styles.filterChipActive]}>
                <T style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                  {filter.label}
                </T>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.filterSection}>
        <T style={styles.filterLabel}>Payment status</T>
        <View style={styles.filterRow}>
          {[
            { key: 'all' as const, label: 'All' },
            { key: 'pending' as const, label: 'Pending' },
            { key: 'overdue' as const, label: 'Overdue' },
            { key: 'completed' as const, label: 'Completed' },
          ].map((filter) => {
            const active = statusFilter === filter.key;
            return (
              <Pressable
                key={filter.key}
                onPress={() => setStatusFilter(filter.key)}
                style={[styles.filterChip, active && styles.filterChipActive]}>
                <T style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                  {filter.label}
                </T>
              </Pressable>
            );
          })}
        </View>
      </View>

      {orderedDebts.length === 0 ? (
        <Card>
          <T style={{ fontSize: 13, color: colors.sage }}>
            {statusFilter === 'all'
              ? monthFilter === 'previous'
                ? 'No payments recorded last month.'
                : monthFilter === 'next'
                  ? 'No payments due next month.'
                  : monthFilter === 'current'
                    ? 'No payments for this month.'
                    : 'No payments in your list.'
              : `No ${statusFilter} payments ${
                  monthFilter === 'previous'
                    ? 'last month'
                    : monthFilter === 'next'
                      ? 'next month'
                      : monthFilter === 'current'
                        ? 'this month'
                        : 'in your list'
                }.`}
          </T>
        </Card>
      ) : (
        <>
          <SectionTitle first>
            {monthFilter === 'previous'
              ? 'Last month'
              : monthFilter === 'next'
                ? 'Next month'
                : monthFilter === 'current'
                  ? 'This month'
                  : 'All payments'}
          </SectionTitle>
          {orderedDebts.map((debt) => {
            const dueDay = Number(debt.dueDate);
            const status = statusFor(debt);
            const nextMonthDue = dueDateForMonth(
              debt,
              nextMonthDate.getFullYear(),
              nextMonthDate.getMonth()
            );
            const days =
              monthFilter === 'previous'
                ? null
                : monthFilter === 'next'
                  ? nextMonthDue
                    ? daysUntil(nextMonthDue)
                    : null
                  : daysUntil(nextDueDate(debt));
            const windowDays = Number(debt.reminderDaysBefore ?? 3);
            const currentDue = nextDueDate(debt);
            const isCurrentDue =
              currentDue.getFullYear() === now.getFullYear() &&
              currentDue.getMonth() === now.getMonth();
            const canLog =
              (monthFilter === 'current' || monthFilter === 'all') &&
              isCurrentDue &&
              days !== null &&
              days <= windowDays;
            const daysUntilOpen = days === null ? 0 : Math.max(0, days - windowDays);
            const alreadyPaid =
              status === 'completed' ||
              ((monthFilter === 'current' || monthFilter === 'all') &&
                paidThisMonth.has(debt.debtID));
            const selectedMonthKey =
              monthFilter === 'previous'
                ? previousMonthKey
                : monthFilter === 'next'
                  ? nextMonthKey
                  : currentMonthKey;
            const completedDate =
              status === 'completed'
                ? debt.paymentDatesByMonth?.[selectedMonthKey] ?? null
                : null;
            const selectedMonthDate =
              monthFilter === 'previous'
                ? new Date(now.getFullYear(), now.getMonth() - 1, 1)
                : monthFilter === 'next'
                  ? new Date(now.getFullYear(), now.getMonth() + 1, 1)
                  : new Date(now.getFullYear(), now.getMonth(), 1);
            const scheduledDue = dueDateForMonth(
              debt,
              selectedMonthDate.getFullYear(),
              selectedMonthDate.getMonth()
            );
            const paidDay = toLocalDay(completedDate);
            // A completed payment is only "overdue" when it was paid after the due day.
            const paidLate = Boolean(paidDay && scheduledDue && paidDay > scheduledDue);
            const displayStatus = paidLate ? 'overdue' : status;
            const statusTone =
              displayStatus === 'completed' ? 'forest' : displayStatus === 'overdue' ? 'rust' : 'amber';
            const statusLabel =
              displayStatus === 'completed' ? 'Completed' : displayStatus === 'overdue' ? 'Overdue' : 'Pending';
            const dueText = alreadyPaid
              ? completedDate
                ? `Paid on ${formatPaymentDate(completedDate)}`
                : 'Paid'
              : days === null
                ? `Due day ${dueDay}${ordinalSuffix(dueDay)}`
                : `${dueLabel(days)} · ${dueDay}${ordinalSuffix(dueDay)}`;

            return (
              <Card key={debt.debtID} style={{ marginBottom: 12 }}>
                <View style={styles.row}>
                  <DebtIcon debtType={debt.debtType} size={40} />
                  <View style={{ flex: 1 }}>
                    <View style={styles.nameRow}>
                      <T style={styles.name}>{debt.debtName}</T>
                      <Pill tone={statusTone}>{statusLabel}</Pill>
                    </View>
                    <View style={styles.metaRow}>
                      <DebtTypePill debtType={debt.debtType} />
                      <T style={[styles.meta, displayStatus === 'overdue' && { color: colors.rust }]}>
                        {dueText}
                      </T>
                    </View>
                  </View>
                  <T mono style={styles.amount}>
                    {formatRM(Number(debt.monthlyInstallment || 0))}
                  </T>
                </View>

                <View style={styles.balanceRow}>
                  <T style={styles.balanceLabel}>Remaining balance</T>
                  <T mono style={styles.balanceValue}>
                    {formatRM(Number(debt.remainingAmount || 0))}
                  </T>
                </View>

                {monthFilter !== 'previous' && !alreadyPaid && debt.latePreview && (
                  <View style={styles.latePreviewRow}>
                    <View style={{ flex: 1 }}>
                      <T style={styles.latePreviewLabel}>If paid late</T>
                      <T style={styles.latePreviewNote}>
                        {debt.latePreview.lateFee > 0
                          ? `Includes ${formatRM(debt.latePreview.lateFee)} late fee`
                          : 'No monetary late fee'}
                      </T>
                    </View>
                    <T mono style={styles.latePreviewValue}>
                      {formatRM(debt.latePreview.totalIfLate)}
                    </T>
                  </View>
                )}

                {alreadyPaid ? (
                  <T style={styles.paidNote}>
                    {completedDate
                      ? paidLate
                        ? `Paid on ${formatPaymentDate(completedDate)}, after the due date.`
                        : `Completed on ${formatPaymentDate(completedDate)}.`
                      : 'Completed.'}
                    {monthFilter === 'previous' ? '' : ' Available again next month.'}
                  </T>
                ) : monthFilter === 'previous' ? null : canLog ? (
                  <Button
                    label={saving ? 'Logging…' : 'Log payment'}
                    style={{ marginTop: 10 }}
                    onPress={() => openPayment(debt)}
                    disabled={saving}
                  />
                ) : (
                  <T style={styles.locked}>
                    Opens in {daysUntilOpen} day{daysUntilOpen === 1 ? '' : 's'}.
                  </T>
                )}
              </Card>
            );
          })}
        </>
      )}

      {error !== '' && <T style={styles.error}>{error}</T>}

      <ConfirmDialog
        visible={confirmVisible && !!pending}
        title="Confirm payment"
        message={
          pending
            ? pendingPastDue
              ? `${pending.debtName}\nBase payment: ${formatRM(
                  pendingValue
                )}\nLate fee: ${formatRM(pendingLateFee)}\nTotal to record: ${formatRM(pendingLateTotal)}\n\nThis payment is overdue. The late fee will be included.`
              : `Are you sure you have paid this debt?\n\n${pending.debtName} — ${formatRM(pendingValue)}`
            : ''
        }
        onClose={closeConfirm}
        horizontal={!pendingPastDue}
        actions={[
          { label: 'Cancel', variant: 'ghost', onPress: closeConfirm },
          {
            label: 'Confirm payment',
            onPress: () => void logPayment(pending as Debt),
          },
        ]}
      />

      <ConfirmDialog
        visible={!!lateInfo}
        title="Late payment logged"
        message={
          lateInfo
            ? `Payment of ${formatRM(lateInfo.amount)} was logged late for ${lateInfo.debtName}. ${
                lateInfo.penalty > 0
                  ? `This includes a ${formatRM(lateInfo.penalty)} late fee.`
                  : lateInfo.debtType === 'PTPTN'
                    ? 'No monetary late fee applies, but your CCRIS record may be affected.'
                    : 'No monetary late fee applies.'
              }`
            : ''
        }
        onClose={closeLateInfo}
        actions={[{ label: 'OK', onPress: closeLateInfo }]}
      />
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  introCard: {
    backgroundColor: colors.lavenderPale,
    borderRadius: 24,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginTop: 4,
    marginBottom: 18,
  },
  intro: { fontSize: 12, color: colors.inkSoft, lineHeight: 18 },
  filterSection: { marginBottom: 12 },
  filterLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.sage,
    textTransform: 'uppercase',
    letterSpacing: 0.7,
    marginBottom: 7,
  },
  filterRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  filterChip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 100,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
  },
  filterChipActive: { backgroundColor: colors.forest, borderColor: colors.forest },
  filterChipText: { fontSize: 11, fontWeight: '600', color: colors.inkSoft },
  filterChipTextActive: { color: colors.white },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  name: { fontWeight: '600', fontSize: 14 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 },
  meta: { flexShrink: 1, fontSize: 12, color: colors.sage },
  amount: { fontWeight: '600', fontSize: 14 },
  balanceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 },
  balanceLabel: { fontSize: 12, color: colors.sage },
  balanceValue: { fontSize: 13, color: colors.inkSoft },
  latePreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  latePreviewLabel: { fontSize: 12, fontWeight: '600', color: colors.rust },
  latePreviewNote: { fontSize: 11, color: colors.sage, marginTop: 2 },
  latePreviewValue: { fontSize: 13, fontWeight: '600', color: colors.rust },
  locked: { fontSize: 12, color: colors.sage, lineHeight: 17, marginTop: 10 },
  paidNote: { fontSize: 11, color: colors.forest, marginTop: 7, textAlign: 'center' },
  error: { color: colors.rust, fontSize: 13, marginTop: 12 },
});
