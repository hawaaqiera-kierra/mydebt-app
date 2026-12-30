/**
 * Debt detail screen.
 * Shows the remaining balance, next due date, estimated payoff, payments and
 * the actions allowed for the debt's current status.
 */
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';

import {
  AppScreen,
  Button,
  Card,
  ConfirmDialog,
  DebtIcon,
  Eyebrow,
  IconBox,
  ListCard,
  Pill,
  Row,
  SectionTitle,
  T,
} from '../components/mydebt-ui';
import { useSuccessToast } from '../components/success-toast';
import { apiDelete, apiGet, Debt, Payment } from '../constants/api';
import { colors, formatRM, radius } from '../constants/mydebt';
import { getUser } from '../constants/session';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatDate(value?: string | Date | null) {
  if (!value) return '—';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 10);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

function paymentMonthKey(payment: Payment) {
  const value =
    payment.paymentStatus === 'completed'
      ? payment.paymentDate
      : payment.scheduledDate ?? payment.paymentDate;
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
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

function dueDateInMonth(year: number, monthIndex: number, dueDay: number) {
  const lastDay = new Date(year, monthIndex + 1, 0).getDate();
  return new Date(year, monthIndex, Math.min(dueDay, lastDay));
}

function estimatedPayoffDate(debt: Debt, payments: Payment[], now = new Date()) {
  if (debt.status !== 'active') return null;
  const remaining = Number(debt.remainingAmount || 0);
  const monthly = Number(debt.monthlyInstallment || 0);
  if (remaining <= 0 || monthly <= 0) return null;

  const paymentsLeft = Math.max(1, Math.ceil(remaining / monthly));
  const dueDay = Number(debt.dueDate || 1);
  const currentMonthIndex = now.getFullYear() * 12 + now.getMonth();
  const paidCurrentMonth = payments.some((payment) => {
    const paidDate = parseDateOnly(payment.paymentDate);
    return paidDate?.getFullYear() === now.getFullYear() && paidDate?.getMonth() === now.getMonth();
  });

  const addedDate = parseDateOnly(debt.created_at);
  const startDate = parseDateOnly(debt.startDate);
  const effectiveStart =
    addedDate && startDate
      ? addedDate > startDate
        ? addedDate
        : startDate
      : addedDate || startDate;
  const startMonthIndex = effectiveStart
    ? effectiveStart.getFullYear() * 12 + effectiveStart.getMonth()
    : currentMonthIndex;

  let firstPaymentMonthIndex: number;
  if (paidCurrentMonth) {
    firstPaymentMonthIndex = currentMonthIndex + 1;
  } else if (effectiveStart && startMonthIndex > currentMonthIndex) {
    const dueThisStartMonth = dueDateInMonth(
      effectiveStart.getFullYear(),
      effectiveStart.getMonth(),
      dueDay
    );
    firstPaymentMonthIndex =
      dueThisStartMonth < effectiveStart ? startMonthIndex + 1 : startMonthIndex;
  } else if (
    effectiveStart &&
    startMonthIndex === currentMonthIndex &&
    dueDay < effectiveStart.getDate()
  ) {
    firstPaymentMonthIndex = currentMonthIndex + 1;
  } else {
    firstPaymentMonthIndex = currentMonthIndex;
  }

  const lastPaymentMonthIndex = firstPaymentMonthIndex + paymentsLeft - 1;
  const payoffYear = Math.floor(lastPaymentMonthIndex / 12);
  const payoffMonth = lastPaymentMonthIndex % 12;
  return dueDateInMonth(payoffYear, payoffMonth, dueDay);
}

function ordinalSuffix(n: number) {
  const v = n % 100;
  const s = ['th', 'st', 'nd', 'rd'];
  return v >= 11 && v <= 13 ? 'th' : s[v % 10] ?? 'th';
}

function localDateLabel(value?: string | null) {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value).slice(0, 10);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function latePolicy(debt: Debt) {
  if (debt.debtType === 'PTPTN') {
    return ['Your CCRIS record will be affected if you pay late.'];
  }
  switch (debt.bnplType) {
    case 'SPayLater':
      return ['Your SPayLater account will be frozen.', 'A RM10 late fee will be charged.'];
    case 'Atome':
      return [
        'A RM23 flat late fee applies.',
        'If the overdue amount is less than RM23, the fee is capped at the overdue amount.',
      ];
    case 'GrabPayLater':
      return [
        'A 1% late fee is charged on the overdue amount.',
        'A 1.25% monthly interest is charged on the unpaid balance.',
      ];
    default:
      return ['Late payment fees may apply.'];
  }
}

export default function DebtView() {
  const router = useRouter();
  const showSuccess = useSuccessToast();
  const params = useLocalSearchParams();
  const rawId = params?.id;
  const debtId = Array.isArray(rawId) ? String(rawId[0]) : rawId ? String(rawId) : null;

  const [debt, setDebt] = useState<Debt | null>(null);
  const [history, setHistory] = useState<Payment[]>([]);
  const [historyFilter, setHistoryFilter] = useState<'current' | 'previous' | 'all'>('all');
  const [canCancel, setCanCancel] = useState(true);
  const [canceling, setCanceling] = useState(false);
  const [cancelVisible, setCancelVisible] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const viewDebt = useCallback(async () => {
    const user = getUser();
    if (!user) {
      router.replace('/login');
      return;
    }
    if (!debtId) {
      setError('Debt not found.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [res, payments] = await Promise.all([
        apiGet<{ debt: Debt }>(`/api/debts/${debtId}?debtorID=${user.debtorID}`),
        apiGet<{ history: Payment[] }>(`/api/debts/${debtId}/payments?debtorID=${user.debtorID}`),
      ]);
      setDebt(res.debt);
      setHistory(payments.history ?? []);
      const startDate = parseDateOnly(res.debt.startDate);
      if (startDate) {
        const now = new Date();
        const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const elapsedDays = Math.floor(
          (todayStart.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)
        );
        setCanCancel(elapsedDays <= 3);
      } else {
        setCanCancel(false);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  }, [debtId, router]);

  useFocusEffect(
    useCallback(() => {
      viewDebt();
    }, [viewDebt])
  );

  const cancelDebt = async () => {
    const user = getUser();
    if (!user || !debt) return;
    setCancelVisible(false);
    setCanceling(true);
    setError('');
    try {
      await apiDelete(`/api/debts/${debt.debtID}`, { debtorID: user.debtorID });
      showSuccess('Debt Cancelled Successfully');
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setCanceling(false);
    }
  };

  const openCancelDebt = () => setCancelVisible(true);
  const isPaid = debt?.status === 'paid';
  const completedHistory = history.filter((payment) => payment.paymentStatus === 'completed');
  const now = new Date();
  const currentHistoryMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const previousDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const previousHistoryMonth = `${previousDate.getFullYear()}-${String(previousDate.getMonth() + 1).padStart(2, '0')}`;
  const filteredHistory = completedHistory.filter((payment) => {
    if (historyFilter === 'all') return true;
    const key = paymentMonthKey(payment);
    return key === (historyFilter === 'previous' ? previousHistoryMonth : currentHistoryMonth);
  });
  const paidOffDate = isPaid
    ? completedHistory.reduce<string | null>((latest, payment) => {
        if (!payment.paymentDate) return latest;
        if (!latest) return payment.paymentDate;
        return new Date(payment.paymentDate) > new Date(latest) ? payment.paymentDate : latest;
      }, null)
    : null;
  const estimatedPayoff = debt && debt.status === 'active' ? estimatedPayoffDate(debt, completedHistory) : null;

  return (
    <AppScreen title="Debt details">
      {loading && <T style={{ color: colors.sage, fontSize: 13 }}>Loading debt…</T>}
      {error !== '' && <T style={{ color: colors.rust, fontSize: 13, marginBottom: 14 }}>{error}</T>}

      {debt && (
        <>
          <View style={styles.updateRow}>
            <Button
              label="Update debt"
              style={{ paddingHorizontal: 24 }}
              onPress={() => router.push(`/debt-form?id=${debt.debtID}`)}
              disabled={isPaid}
            />
          </View>

          <Card style={{ marginBottom: 20, backgroundColor: colors.forest, borderColor: colors.forest }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <DebtIcon debtType={debt.debtType} size={44} />
              <View style={{ flex: 1 }}>
                <Eyebrow style={{ color: 'rgba(255,255,255,0.62)' }}>
                  {debt.debtType === 'PTPTN' ? 'PTPTN' : `BNPL · ${debt.bnplType ?? '—'}`}
                </Eyebrow>
                <T serif style={{ fontSize: 24, fontWeight: '600', marginTop: 4, color: colors.white }}>
                  {debt.debtName}
                </T>
              </View>
              <Pill tone={debt.status === 'paid' ? 'forest' : 'amber'}>
                {debt.status === 'paid' ? 'Paid off' : 'Active'}
              </Pill>
            </View>
            <T mono style={{ fontSize: 26, fontWeight: '600', marginTop: 14, color: colors.white }}>
              {formatRM(Number(debt.remainingAmount || 0))}
            </T>
            <T style={{ fontSize: 12, color: 'rgba(255,255,255,0.62)', marginTop: 2 }}>remaining balance</T>
          </Card>

          {debt.frozen && (
            <View style={styles.frozenCard}>
              <T style={styles.frozenTitle}>SPayLater account frozen</T>
              <T style={styles.frozenText}>{debt.frozenReason}</T>
              <T style={styles.frozenText}>You can still pay this debt month by month as usual.</T>
            </View>
          )}

          <SectionTitle first>Debt details</SectionTitle>
          <ListCard>
            <Row>
              <T style={styles.label}>Principal amount</T>
              <T mono style={styles.value}>{formatRM(Number(debt.principalAmount || 0))}</T>
            </Row>
            <Row>
              <T style={styles.label}>Monthly payment</T>
              <T mono style={styles.value}>{formatRM(Number(debt.monthlyInstallment || 0))}</T>
            </Row>
            <Row>
              <T style={styles.label}>Interest rate</T>
              <T mono style={styles.value}>{Number(debt.interestRate || 0)}% p.a.</T>
            </Row>
            <Row>
              <T style={styles.label}>Start date</T>
              <T mono style={styles.value}>{formatDate(debt.startDate)}</T>
            </Row>
            {!isPaid && (
              <Row>
                <T style={styles.label}>Estimated payoff date</T>
                <T mono style={styles.value}>{estimatedPayoff ? formatDate(estimatedPayoff) : '—'}</T>
              </Row>
            )}
            {isPaid && (
              <Row>
                <T style={styles.label}>Paid off date</T>
                <T mono style={styles.value}>{paidOffDate ? formatDate(paidOffDate) : '—'}</T>
              </Row>
            )}
            <Row>
              <T style={styles.label}>Due date</T>
              <T mono style={styles.value}>
                {debt.dueDate}
                {ordinalSuffix(Number(debt.dueDate))} of each month
              </T>
            </Row>
            <Row>
              <T style={styles.label}>Duration</T>
              <T mono style={styles.value}>
                {debt.debtType === 'PTPTN'
                  ? `${debt.installmentDuration} months (${debt.installmentDuration / 12} years)`
                  : `${debt.installmentDuration} months`}
              </T>
            </Row>
            <Row>
              <T style={styles.label}>Reminder</T>
              <T mono style={styles.value}>{debt.reminderDaysBefore} days before</T>
            </Row>
            {debt.debtType === 'PTPTN' && (
              <>
                <Row>
                  <T style={styles.label}>Institution</T>
                  <T mono style={styles.value}>{debt.institutionName || '—'}</T>
                </Row>
                <Row>
                  <T style={styles.label}>Study level</T>
                  <T mono style={styles.value}>{debt.studyLevel || '-'}</T>
                </Row>
                <Row>
                  <T style={styles.label}>Study end date</T>
                  <T mono style={styles.value}>{localDateLabel(debt.studyEndDate)}</T>
                </Row>
                {debt.freeOption?.label ? (
                  <Row>
                    <T style={styles.label}>Ujrah waiver</T>
                    <T mono style={styles.value}>{debt.freeOption.label}</T>
                  </Row>
                ) : null}
              </>
            )}
            {debt.debtType !== 'PTPTN' && debt.freeOption?.label ? (
              <Row>
                <T style={styles.label}>Free option</T>
                <T mono style={styles.value}>{debt.freeOption.label}</T>
              </Row>
            ) : null}
            <Row>
              <T style={styles.label}>Notes</T>
              <T style={[styles.value, { flexShrink: 1, textAlign: 'right' }]}>{debt.notes || '—'}</T>
            </Row>
          </ListCard>

          {!isPaid && (
            <Card style={{ marginTop: 16 }}>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={styles.warnIcon}>
                  <Ionicons name="alert-circle-outline" size={16} color={colors.rust} />
                </View>
                <View style={{ flex: 1 }}>
                  <T style={styles.warnTitle}>If you pay late</T>
                  {latePolicy(debt).map((line) => (
                    <T key={line} style={styles.warnText}>
                      • {line}
                    </T>
                  ))}
                  {debt.latePreview && (
                    <View style={styles.lateTotalRow}>
                      <View style={{ flex: 1 }}>
                        <T style={styles.lateTotalLabel}>If paid late this month</T>
                        <T style={styles.lateTotalNote}>
                          {debt.latePreview.lateFee > 0
                            ? `Includes ${formatRM(debt.latePreview.lateFee)} late fee`
                            : 'No monetary late fee'}
                        </T>
                      </View>
                      <T mono style={styles.lateTotalValue}>
                        {formatRM(debt.latePreview.totalIfLate)}
                      </T>
                    </View>
                  )}
                </View>
              </View>
            </Card>
          )}

          <SectionTitle>Payment history</SectionTitle>
          <View style={styles.historyFilters}>
            {[
              { key: 'current' as const, label: 'This month' },
              { key: 'previous' as const, label: 'Last month' },
              { key: 'all' as const, label: 'All' },
            ].map((filter) => {
              const active = historyFilter === filter.key;
              return (
                <Pressable
                  key={filter.key}
                  onPress={() => setHistoryFilter(filter.key)}
                  style={[styles.historyChip, active && styles.historyChipActive]}>
                  <T style={[styles.historyChipText, active && styles.historyChipTextActive]}>
                    {filter.label}
                  </T>
                </Pressable>
              );
            })}
          </View>
          <ListCard>
            {filteredHistory.length === 0 ? (
              <T style={styles.historyEmpty}>
                {historyFilter === 'all'
                  ? 'No completed payments logged yet.'
                  : historyFilter === 'previous'
                    ? 'No completed payments recorded last month.'
                    : 'No completed payments recorded this month.'}
              </T>
            ) : (
              filteredHistory.map((payment) => {
                const status = payment.paymentStatus === 'completed' ? 'completed' : payment.paymentStatus;
                const icon = status === 'completed' ? 'checkmark' : status === 'overdue' ? 'alert-circle' : 'time';
                const tone = status === 'completed' ? 'forest' : status === 'overdue' ? 'rust' : 'amber';
                const label = status === 'completed' ? 'Completed' : status === 'overdue' ? 'Overdue' : 'Pending';
                const dateLabel =
                  status === 'completed'
                    ? `Paid on ${formatDate(payment.paymentDate)}`
                    : `Due ${formatDate(payment.scheduledDate)}`;
                return (
                  <Row key={payment.paymentID}>
                    <IconBox name={icon} tone={tone} size={34} />
                    <View style={{ flex: 1 }}>
                      <T style={styles.historyDate}>{dateLabel}</T>
                      <T style={styles.historyMeta}>{label}</T>
                    </View>
                    <T mono style={styles.historyAmount}>
                      {formatRM(Number(payment.amount))}
                    </T>
                  </Row>
                );
              })
            )}
          </ListCard>

          {!isPaid && canCancel && (
            <View style={styles.actionRow}>
              <Button
                label={canceling ? 'Cancelling…' : 'Cancel debt'}
                variant="danger"
                style={{ flex: 1 }}
                onPress={openCancelDebt}
                disabled={canceling}
              />
            </View>
          )}
          {!isPaid && !canCancel && (
            <T style={styles.cancelNote}>
              This debt can no longer be cancelled because more than 3 days have passed since its start date.
            </T>
          )}

          {!isPaid && (
            <ConfirmDialog
              visible={cancelVisible}
              title="Cancel this debt?"
              message="Are you sure you want to cancel this debt?"
              onClose={() => setCancelVisible(false)}
              horizontal
              actions={[
                { label: 'Cancel', variant: 'danger', onPress: () => void cancelDebt() },
                { label: 'Keep', variant: 'ghost', onPress: () => setCancelVisible(false) },
              ]}
            />
          )}
        </>
      )}
    </AppScreen>
  );
}

const styles = {
  updateRow: { alignItems: 'flex-end' as const, marginBottom: 12, gap: 6 },
  updateNote: { fontSize: 11, color: colors.inkSoft, textAlign: 'right' as const },
  frozenCard: {
    backgroundColor: colors.rustPale,
    borderRadius: radius.base,
    padding: 12,
    marginTop: -8,
    marginBottom: 20,
    gap: 4,
  },
  frozenTitle: { fontSize: 13, fontWeight: '700' as const, color: colors.rust },
  frozenText: { fontSize: 12, color: colors.ink, lineHeight: 18 },
  label: { flex: 1, fontSize: 13, color: colors.inkSoft },
  value: { fontSize: 13, fontWeight: '600' as const, color: colors.ink },
  warnIcon: {
    width: 32,
    height: 32,
    borderRadius: radius.base,
    backgroundColor: colors.rustPale,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  warnTitle: { fontSize: 13, fontWeight: '700' as const, color: colors.rust, marginBottom: 4 },
  warnText: { fontSize: 12, color: colors.inkSoft, lineHeight: 17, marginTop: 2 },
  lateTotalRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: 10,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  lateTotalLabel: { fontSize: 12, fontWeight: '700' as const, color: colors.rust },
  lateTotalNote: { fontSize: 11, color: colors.sage, marginTop: 2 },
  lateTotalValue: { fontSize: 14, fontWeight: '600' as const, color: colors.rust },
  historyEmpty: { fontSize: 13, color: colors.sage },
  historyFilters: {
    flexDirection: 'row' as const,
    gap: 8,
    marginBottom: 10,
    flexWrap: 'wrap' as const,
  },
  historyChip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 100,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
  },
  historyChipActive: { backgroundColor: colors.forest, borderColor: colors.forest },
  historyChipText: { fontSize: 11, fontWeight: '600' as const, color: colors.inkSoft },
  historyChipTextActive: { color: colors.white },
  historyDate: { fontSize: 13, fontWeight: '600' as const, color: colors.ink },
  historyMeta: { fontSize: 11, color: colors.sage, marginTop: 2 },
  historyAmount: { fontSize: 13, fontWeight: '600' as const, color: colors.ink },
  actionRow: { flexDirection: 'row' as const, gap: 10, marginTop: 20 },
  cancelNote: { fontSize: 12, color: colors.rust, lineHeight: 17, marginTop: 10, textAlign: 'center' as const },
};
