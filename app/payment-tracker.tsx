/**
 * Payment tracker.
 * Logs one payment per debt per calendar month and shows the on-time/late
 * confirmation dialog with the applicable late fee.
 */
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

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
import { cancelDebtMonthReminders, monthKey } from '../constants/notifications';
import { getUser } from '../constants/session';

function today() {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

function daysUntilDue(dueDate: number, now: Date = new Date()) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const due = new Date(now.getFullYear(), now.getMonth(), dueDate);
  return Math.round((due.getTime() - start.getTime()) / (24 * 60 * 60 * 1000));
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
  const load = useCallback(async () => {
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
      const active = (debtsRes.debts ?? [])
        .filter((d) => d.status === 'active')
        .sort((a, b) => Number(a.dueDate) - Number(b.dueDate));
      setDebts(active);
      setPaidThisMonth(
        new Set((calendarRes.events ?? []).filter((event) => event.paid).map((event) => event.debtID))
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    }
  }, [router]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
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
  const submitPayment = async (debt: Debt, paidOnTime?: boolean) => {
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
        ...(typeof paidOnTime === 'boolean' ? { paidOnTime } : {}),
      });

      setPending(null);
      void cancelDebtMonthReminders(debt.debtID, monthKey(new Date()));
      if (!res.late) {
        showSuccess('Your Debt Payment Successfully Logged');
      }
      await load();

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

  const pendingValue = pending ? paymentAmount(pending) : 0;  const pendingPastDue = pending ? daysUntilDue(Number(pending.dueDate)) < 0 : false;
  const pendingLateTotal = pending?.latePreview?.totalIfLate ?? pendingValue;
  const pendingLateFee = pending?.latePreview?.lateFee ?? 0;
  // Unpaid debts first; paid-off debts are listed below active ones.
  const orderedDebts = [...debts].sort((a, b) => {
    const paidRank = Number(paidThisMonth.has(a.debtID)) - Number(paidThisMonth.has(b.debtID));
    if (paidRank !== 0) return paidRank;
    return Number(a.dueDate) - Number(b.dueDate);
  });

  return (
    <AppScreen title="Log payment">
      <View style={styles.introCard}>
        <T style={styles.intro}>One payment per debt each month.</T>
      </View>

      {debts.length === 0 ? (
        <Card>
          <T style={{ fontSize: 13, color: colors.sage }}>No active debts this month.</T>
        </Card>
      ) : (
        <>
          <SectionTitle first>This month</SectionTitle>
          {orderedDebts.map((debt) => {
            const dueDay = Number(debt.dueDate);
            const days = daysUntilDue(dueDay);
            const windowDays = Number(debt.reminderDaysBefore ?? 3);
            const canLog = days <= windowDays;
            const daysUntilOpen = days - windowDays;
            const alreadyPaid = paidThisMonth.has(debt.debtID);

            return (
              <Card key={debt.debtID} style={{ marginBottom: 12 }}>
                <View style={styles.row}>
                  <DebtIcon debtType={debt.debtType} size={40} />
                  <View style={{ flex: 1 }}>
                    <View style={styles.nameRow}>
                      <T style={styles.name}>{debt.debtName}</T>
                      <Pill tone={alreadyPaid ? 'forest' : days < 0 ? 'rust' : 'amber'}>
                        {alreadyPaid ? 'Paid' : 'Unpaid'}
                      </Pill>
                    </View>
                    <View style={styles.metaRow}>
                      <DebtTypePill debtType={debt.debtType} />
                      <T style={[styles.meta, days < 0 && { color: colors.rust }]}>
                        {dueLabel(days)} · {dueDay}
                        {ordinalSuffix(dueDay)}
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

                {!alreadyPaid && debt.latePreview && (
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
                  <>
                    <Button label="Paid" style={{ marginTop: 10 }} disabled />
                    <T style={styles.paidNote}>Available again next month.</T>
                  </>
                ) : canLog ? (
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
              ? `${pending.debtName}\nOn time: ${formatRM(
                  pendingValue
                )}\nLate: ${formatRM(pendingLateTotal)}${
                  pendingLateFee > 0 ? ` (includes ${formatRM(pendingLateFee)} fee)` : ''
                }\n\nDo you pay your debt on time?`
              : `Are you sure you have paid this debt?\n\n${pending.debtName} — ${formatRM(pendingValue)}`
            : ''
        }
        onClose={closeConfirm}
        horizontal={!pendingPastDue}
        actionRows={
          pendingPastDue
            ? [
                [
                  {
                    label: 'Late',
                    variant: 'danger',
                    onPress: () => void submitPayment(pending as Debt, false),
                  },
                  {
                    label: 'On time',
                    onPress: () => void submitPayment(pending as Debt, true),
                  },
                ],
                [{ label: 'Cancel', variant: 'ghost', onPress: closeConfirm }],
              ]
            : undefined
        }
        actions={
          pendingPastDue
            ? undefined
            : [
                { label: 'Cancel', variant: 'ghost', onPress: closeConfirm },
                {
                  label: 'Confirm',
                  onPress: () => void submitPayment(pending as Debt),
                },
              ]
        }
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
