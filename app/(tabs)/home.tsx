/**
 * Home dashboard.
 * Loads debts, DTI, reports and reminders; shows the next payments and quick actions.
 * Also syncs local notification schedules after data changes.
 */
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ConfirmDialog, DebtIcon, DebtTypePill, Pill, Stamp, T, useLightStatusBar } from '../../components/mydebt-ui';
import { apiGet, CalendarResult, DtiResult, Debt, PriorityResult, RemindersResult, ReportResult, User } from '../../constants/api';
import { colors, dtiLevelFromValue, formatRM, radius } from '../../constants/mydebt';
import { scheduleReminder, monthKey } from '../../constants/notifications';
import { hasUnseenReminders, reminderKey } from '../../constants/reminder-seen';
import { getUser, isProfileComplete } from '../../constants/session';

const HOME = {
  lime: colors.lime,
  limeDeep: colors.limeDeep,
  lavender: colors.lavender,
  lavenderPale: colors.lavenderPale,
  red: colors.rust,
  ink: colors.ink,
};

/** Greeting based on the device's local time. */
function timeGreeting(date = new Date()) {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

/** Splits "RM 1,234" into a small currency symbol and a large amount. */
function currencyParts(value: number) {
  const text = formatRM(value);
  const space = text.indexOf(' ');
  return space === -1
    ? { symbol: '', amount: text }
    : { symbol: text.slice(0, space), amount: text.slice(space + 1) };
}

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function dueDateThisMonth(dueDay: number, now = new Date()) {
  const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  return new Date(now.getFullYear(), now.getMonth(), Math.min(dueDay, lastDay));
}

function shortDate(date: Date) {
  return `${date.getDate()} ${MONTHS_SHORT[date.getMonth()]}`;
}

export default function Dashboard() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  useLightStatusBar();

  const [user, setUserState] = useState<User | null>(getUser());
  const [greeting, setGreeting] = useState('Good morning');
  const [hasNewReminders, setHasNewReminders] = useState(false);
  const [financePromptVisible, setFinancePromptVisible] = useState(false);
  const financePromptMonth = useRef<string | null>(null);
  const [debts, setDebts] = useState<Debt[]>([]);
  const [paidThisMonth, setPaidThisMonth] = useState<Set<number>>(new Set());
  const [priority, setPriority] = useState<PriorityResult | null>(null);
  const [dti, setDti] = useState<DtiResult | null>(null);
  const [report, setReport] = useState<ReportResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  /**
   * Loads every dashboard data source in parallel, then refreshes the local
   * notification schedule. Runs on focus and when the app returns to foreground.
   */
  const load = useCallback(async (showLoading = true) => {
    const current = getUser();
    if (!current) {
      router.replace('/login');
      return;
    }
    setUserState(current);
    setGreeting(timeGreeting());
    if (showLoading) setLoading(true);
    setError('');
    try {
      const now = new Date();
      const [debtsRes, dtiRes, reportRes, remindersRes, calendarRes, priorityRes] = await Promise.all([
        apiGet<{ debts: Debt[] }>(`/api/debts?debtorID=${current.debtorID}`),
        apiGet<DtiResult>(`/api/dti?debtorID=${current.debtorID}`),
        apiGet<ReportResult>(`/api/report?debtorID=${current.debtorID}`),
        apiGet<RemindersResult>(`/api/reminders?debtorID=${current.debtorID}`).catch(() => ({
          reminders: [],
        })),
        apiGet<CalendarResult>(
          `/api/calendar?debtorID=${current.debtorID}&year=${now.getFullYear()}&month=${now.getMonth() + 1}`
        ).catch(() => ({
          year: now.getFullYear(),
          month: now.getMonth() + 1,
          daysInMonth: 0,
          events: [],
          totalDue: 0,
          paidTotal: 0,
        })),
        apiGet<PriorityResult>(`/api/priority?debtorID=${current.debtorID}`).catch(() => ({
          avalanche: [],
          snowball: [],
        })),
      ]);
      setDebts(debtsRes.debts ?? []);
      setPaidThisMonth(
        new Set((calendarRes.events ?? []).filter((event) => event.paid).map((event) => event.debtID))
      );
      setPriority(priorityRes);
      setDti(dtiRes);
      setReport(reportRes);
      const reminderKeys = (remindersRes.reminders ?? []).map(reminderKey);
      setHasNewReminders(await hasUnseenReminders(current.debtorID, reminderKeys));
      void scheduleReminder(
        debtsRes.debts ?? [],
        reportRes.paymentHistory ?? []
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await load(false);
    } finally {
      setRefreshing(false);
    }
  }, [load]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') load();
    });
    return () => subscription.remove();
  }, [load]);

  const active = debts.filter((d) => d.status === 'active');
  // Prefer the backend's scheduled payment status. Fall back to the calendar
  // for older API responses that do not return currentPaymentStatus yet.
  const hasScheduledStatus = active.some((d) => d.currentPaymentStatus !== undefined);
  const unpaidThisMonth = hasScheduledStatus
    ? active.filter(
        (d) => d.currentPaymentStatus === 'pending' || d.currentPaymentStatus === 'overdue'
      )
    : active.filter((d) => !paidThisMonth.has(d.debtID));
  const totalRemaining = active.reduce((s, d) => s + Number(d.remainingAmount || 0), 0);
  const monthlyDebt = unpaidThisMonth.reduce((s, d) => s + Number(d.monthlyInstallment || 0), 0);
  const monthlyIncome = user?.monthlyIncome === null || user?.monthlyIncome === undefined ? null : Number(user.monthlyIncome);
  const monthlyExpenses =
    user?.monthlyExpenses === null || user?.monthlyExpenses === undefined ? null : Number(user.monthlyExpenses);
  const incomeAfterExpenses =
    dti?.incomeAfterExpenses !== undefined && dti?.incomeAfterExpenses !== null
      ? Number(dti.incomeAfterExpenses)
      : monthlyIncome === null || monthlyExpenses === null
        ? null
        : Math.max(0, monthlyIncome - monthlyExpenses);
  const dtiPct = dti?.dti ?? Number(report?.dti ?? 0);
  const dtiStatus = dti?.level ?? dtiLevelFromValue(dtiPct);
  const hasCompletedPayments = (report?.paymentsCount ?? 0) > 0;

  useEffect(() => {
    if (loading || incomeAfterExpenses !== 0) return;
    const current = getUser();
    if (!current || current.monthlyIncome === null || current.monthlyExpenses === null) return;
    const key = monthKey(new Date());
    if (financePromptMonth.current === key) return;
    financePromptMonth.current = key;
    setFinancePromptVisible(true);
  }, [incomeAfterExpenses, loading]);

  const upcoming = [...unpaidThisMonth]
    .sort((a, b) => {
      const aOverdue = a.currentPaymentStatus === 'overdue' ? 0 : 1;
      const bOverdue = b.currentPaymentStatus === 'overdue' ? 0 : 1;
      return aOverdue - bOverdue || Number(a.dueDate) - Number(b.dueDate);
    })
    .slice(0, 3);
  const overdueDebts = unpaidThisMonth.filter((debt) => debt.currentPaymentStatus === 'overdue');
  const overdueTotal = overdueDebts.reduce(
    (sum, debt) => sum + Number(debt.monthlyInstallment || 0),
    0
  );
  const recommended = priority?.avalanche?.[0];
  const profileReady = isProfileComplete(user);

  const actions = [
    { label: 'Log payment', icon: 'checkmark' as const, go: () => router.push('/payment-tracker') },
    { label: 'View DTI', icon: 'time-outline' as const, go: () => router.push('/decision') },
  ];

  const totalParts = currencyParts(totalRemaining);
  const dtiBg =
    dtiStatus === 'High Risk' ? HOME.red : dtiStatus === 'Caution' ? colors.amber : HOME.lime;
  const dtiFg = dtiStatus === 'High Risk' ? colors.white : HOME.ink;
  const dtiPillBg = dtiStatus === 'High Risk' ? colors.white : HOME.ink;
  const dtiPillFg = dtiStatus === 'High Risk' ? HOME.red : colors.white;

  return (
    <View style={styles.screen}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        bounces={false}
        decelerationRate="normal"
        overScrollMode="never"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void onRefresh()}
            tintColor={colors.forest}
            colors={[colors.forest]}
          />
        }>
        <View style={[styles.hero, { paddingTop: insets.top + 18 }]}>
          <View pointerEvents="none" style={styles.heroCircleLarge} />
          <View pointerEvents="none" style={styles.heroCircleMedium} />
          <View pointerEvents="none" style={styles.heroCircleSmall} />

          <View style={styles.heroTop}>
            <View style={{ flex: 1 }}>
              <T style={styles.heroKicker}>{greeting}</T>
              <T serif style={styles.heroTitle}>
                Welcome back, {user?.debtorName?.trim().split(/\s+/)[0] ?? 'there'}
              </T>
            </View>
            <Pressable
              style={styles.bell}
              onPress={() => {
                setHasNewReminders(false);
                router.push('/reminders');
              }}
              accessibilityRole="button"
              accessibilityLabel="Notifications">
              <Ionicons name="notifications-outline" size={18} color={colors.ink} />
              {hasNewReminders && <View style={styles.bellDot} />}
            </Pressable>
          </View>

          <T style={styles.totalLabel}>Total debt remaining</T>
          <View style={styles.heroAmountRow}>
            <T serif style={styles.heroCurrency}>{totalParts.symbol}</T>
            <T serif style={styles.heroAmount}>{totalParts.amount}</T>
          </View>

          <View style={styles.dueBar}>
            <T style={styles.dueLabel}>Due this month</T>
            <T serif style={styles.dueAmount}>{formatRM(monthlyDebt)}</T>
          </View>
        </View>

        <View style={styles.body}>
          {error !== '' && (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle-outline" size={16} color={colors.rust} />
              <T style={styles.errorText}>{error}</T>
              <Pressable onPress={() => void load()} accessibilityRole="button">
                <T style={styles.retryText}>Retry</T>
              </Pressable>
            </View>
          )}

          {!loading && overdueDebts.length > 0 && (
            <Pressable
              style={styles.overdueBanner}
              onPress={() => router.push('/payment-tracker')}
              accessibilityRole="button"
              accessibilityLabel="Review overdue payments">
              <View style={styles.overdueIcon}>
                <Ionicons name="alert-circle" size={20} color={colors.white} />
              </View>
              <View style={{ flex: 1 }}>
                <T style={styles.overdueTitle}>
                  {overdueDebts.length} overdue payment{overdueDebts.length === 1 ? '' : 's'}
                </T>
                <T style={styles.overdueText}>
                  {formatRM(overdueTotal)} total. Pay now to avoid extra charges.
                </T>
              </View>
              <Ionicons name="chevron-forward" size={17} color={colors.rust} />
            </Pressable>
          )}

          <View style={styles.statRow}>
            <View style={[styles.dtiCard, { backgroundColor: dtiBg }]}>
              <View style={styles.dtiHeader}>
                <T style={[styles.cardLabel, { color: dtiFg }]}>DTI ratio</T>
                <View style={[styles.dtiPill, { backgroundColor: dtiPillBg }]}>
                  <T style={[styles.dtiPillText, { color: dtiPillFg }]}>{dtiStatus}</T>
                </View>
              </View>
              <T serif style={[styles.dtiValue, { color: dtiFg }]}>{dtiPct}%</T>
              <View style={styles.dtiTrack}>
                <View style={[styles.dtiSegment, { flex: 1.2, backgroundColor: dtiFg }]} />
                <View
                  style={[
                    styles.dtiSegment,
                    { flex: 1, backgroundColor: dtiStatus === 'High Risk' ? colors.amber : dtiFg },
                  ]}
                />
                <View style={[styles.dtiSegment, { flex: 0.8, backgroundColor: dtiFg, opacity: 0.45 }]} />
              </View>
            </View>

            <View style={styles.incomeCard}>
              <T style={styles.cardLabel}>Income after expenses</T>
              <T serif style={styles.incomeValue}>
                {incomeAfterExpenses === null ? '—' : formatRM(incomeAfterExpenses)}
              </T>
              <View style={styles.incomeFooter}>
                <View style={styles.incomeIcon}>
                  <Ionicons name="wallet-outline" size={20} color={HOME.ink} />
                </View>
              </View>
            </View>
          </View>

          <View style={styles.quickActions}>
            {actions.map((action, index) => (
              <Pressable key={action.label} style={styles.quickAction} onPress={action.go}>
                <View style={[styles.quickIcon, index === 0 && styles.quickIconPrimary]}>
                  <Ionicons name={action.icon} size={20} color={HOME.ink} />
                </View>
                <T style={styles.quickLabel}>{action.label}</T>
              </Pressable>
            ))}
          </View>

          {user && !profileReady && (
            <Pressable style={styles.profileBanner} onPress={() => router.push('/edit-profile')}>
              <View style={styles.profileIcon}>
                <Ionicons name="person-circle-outline" size={20} color={HOME.ink} />
              </View>
              <View style={{ flex: 1 }}>
                <T style={styles.profileTitle}>Finish setting up your profile</T>
                <T style={styles.profileText}>
                  Add your income and expenses to unlock DTI and affordability checks.
                </T>
              </View>
              <Ionicons name="chevron-forward" size={16} color={HOME.ink} />
            </Pressable>
          )}

          {loading ? (
            <T style={styles.loading}>Loading your debt plan…</T>
          ) : (
            <>
              <View style={styles.sectionHeader}>
                <T serif style={styles.sectionTitle}>Upcoming payments</T>
                <Pressable
                  onPress={() => router.push('/payment-tracker')}
                  accessibilityRole="button"
                  accessibilityLabel="View all payments">
                  <T style={styles.sectionLink}>View all</T>
                </Pressable>
              </View>
              <View style={styles.upcomingCard}>
                {upcoming.length === 0 ? (
                  <View style={styles.emptyState}>
                    <View style={styles.emptyIcon}>
                      <Ionicons
                        name={
                          active.length === 0
                            ? 'wallet-outline'
                            : hasCompletedPayments
                              ? 'checkmark'
                              : 'time-outline'
                        }
                        size={20}
                        color={colors.forest}
                      />
                    </View>
                    <T style={styles.emptyTitle}>
                      {active.length === 0
                        ? 'No active debts yet'
                        : hasCompletedPayments
                          ? 'All caught up'
                          : 'No payments yet'}
                    </T>
                    <T style={styles.emptyText}>
                      {active.length === 0
                        ? 'Add your first debt from the Debts tab to start tracking payments.'
                        : hasCompletedPayments
                          ? 'All payments are up to date this month.'
                          : 'Your first payment will appear here when one is due.'}
                    </T>
                  </View>
                ) : (
                  upcoming.map((debt, index) => {
                    return (
                      <Pressable
                        key={debt.debtID}
                        onPress={() => router.push('/payment-tracker')}
                        style={[styles.upcomingRow, index < upcoming.length - 1 && styles.rowBorder]}>
                        <DebtIcon debtType={debt.debtType} />
                        <View style={{ flex: 1 }}>
                          <T style={styles.rowName}>{debt.debtName}</T>
                          <View style={styles.rowMeta}>
                            <DebtTypePill debtType={debt.debtType} />
                            <T style={styles.rowDue}>
                              {shortDate(dueDateThisMonth(Number(debt.dueDate)))}
                            </T>
                            {debt.currentPaymentStatus === 'pending' && (
                              <Pill tone="amber" style={styles.statusPill}>
                                Pending
                              </Pill>
                            )}
                            {debt.currentPaymentStatus === 'overdue' && (
                              <Pill tone="rust" style={styles.statusPill}>
                                Overdue
                              </Pill>
                            )}
                          </View>
                        </View>
                        <T style={styles.rowAmount}>
                          {formatRM(Number(debt.monthlyInstallment || 0))}
                        </T>
                      </Pressable>
                    );
                  })
                )}
              </View>

              {recommended && (
                <>
                  <View style={styles.sectionHeader}>
                    <T serif style={styles.sectionTitle}>Payment priority</T>
                  </View>

                  <Pressable
                    style={({ pressed }) => [
                      styles.priorityCard,
                      pressed && styles.priorityCardPressed,
                    ]}
                    onPress={() => router.push('/priority')}
                    accessibilityRole="button"
                    accessibilityHint="Opens the payment priority page"
                    accessibilityLabel={`View payment priority for ${recommended.debtName}`}>
                    <View style={styles.priorityRow}>
                      <Stamp label="1st" caption="PRIORITY" />
                      <View style={{ flex: 1 }}>
                        <T serif style={styles.priorityName}>{recommended.debtName}</T>
                        <T style={styles.priorityText}>
                          {`Avalanche · Highest interest at ${recommended.interestRate}% p.a. - clearing this first saves the most`}
                        </T>
                      </View>
                      <View style={styles.priorityViewButton}>
                        <T style={styles.priorityViewText}>View</T>
                      </View>
                    </View>
                  </Pressable>
                </>
              )}
            </>
          )}
        </View>
      </ScrollView>

      <ConfirmDialog
        visible={financePromptVisible}
        title="Monthly check-in"
        message="Your income after expenses has reached RM 0. Will your monthly income and expenses stay the same next month?"
        onClose={() => setFinancePromptVisible(false)}
        actions={[
          {
            label: 'Yes, keep same',
            onPress: () => setFinancePromptVisible(false),
          },
          {
            label: 'Update finances',
            variant: 'outline',
            onPress: () => {
              setFinancePromptVisible(false);
              router.push('/update-finances');
            },
          },
          {
            label: 'Later',
            variant: 'ghost',
            onPress: () => setFinancePromptVisible(false),
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  scroll: { flex: 1 },
  scrollContent: { paddingBottom: 120 },
  hero: {
    backgroundColor: colors.forest,
    paddingHorizontal: 24,
    paddingBottom: 18,
    borderBottomLeftRadius: 36,
    borderBottomRightRadius: 36,
    overflow: 'hidden',
  },
  heroCircleLarge: {
    position: 'absolute',
    width: 260,
    height: 260,
    borderRadius: 130,
    borderWidth: 1,
    borderColor: 'rgba(200,241,105,0.12)',
    right: -70,
    top: -40,
  },
  heroCircleMedium: {
    position: 'absolute',
    width: 190,
    height: 190,
    borderRadius: 95,
    borderWidth: 1,
    borderColor: 'rgba(200,241,105,0.12)',
    right: -40,
    top: 0,
  },
  heroCircleSmall: {
    position: 'absolute',
    width: 120,
    height: 120,
    borderRadius: 60,
    borderWidth: 1,
    borderColor: 'rgba(200,241,105,0.12)',
    right: -10,
    top: 35,
  },
  heroTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  heroKicker: {
    color: 'rgba(255,255,255,0.62)',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  heroTitle: {
    color: colors.white,
    fontSize: 30,
    lineHeight: 34,
    fontWeight: '600',
    letterSpacing: -0.5,
    marginTop: 5,
  },
  bell: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.ink,
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  bellDot: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: colors.rust,
    borderWidth: 1.5,
    borderColor: colors.white,
  },
  totalLabel: {
    color: 'rgba(255,255,255,0.62)',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    marginTop: 24,
  },
  heroAmountRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 7, marginTop: 2 },
  heroCurrency: { color: HOME.lime, fontSize: 22, fontWeight: '600', paddingBottom: 8 },
  heroAmount: {
    color: colors.white,
    fontSize: 52,
    lineHeight: 56,
    fontWeight: '600',
    letterSpacing: -1.5,
  },
  dueBar: {
    backgroundColor: HOME.lime,
    borderRadius: radius.base,
    paddingHorizontal: 18,
    paddingVertical: 13,
    marginTop: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  dueLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
    color: HOME.ink,
    textTransform: 'uppercase',
    flexShrink: 1,
  },
  dueAmount: { fontSize: 24, fontWeight: '600', color: HOME.ink, letterSpacing: -0.4 },
  body: { paddingHorizontal: 16, paddingTop: 16 },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.rustPale,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
  },
  errorText: { flex: 1, color: colors.rust, fontSize: 12, lineHeight: 17 },
  retryText: { color: colors.rust, fontSize: 12, fontWeight: '700' },
  overdueBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.rustPale,
    borderWidth: 1,
    borderColor: 'rgba(153,58,32,0.25)',
    borderRadius: 20,
    padding: 12,
    marginBottom: 14,
  },
  overdueIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.rust,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overdueTitle: { fontSize: 13, fontWeight: '700', color: colors.rust },
  overdueText: { fontSize: 11, color: colors.inkSoft, lineHeight: 16, marginTop: 2 },
  statRow: { flexDirection: 'row', gap: 10 },
  dtiCard: { flex: 1.12, borderRadius: 24, padding: 16, minHeight: 132 },
  dtiHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  cardLabel: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: HOME.ink,
    flexShrink: 1,
  },
  dtiPill: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  dtiPillText: { fontSize: 8, fontWeight: '800' },
  dtiValue: { fontSize: 30, fontWeight: '600', marginTop: 12, letterSpacing: -0.8 },
  dtiTrack: { flexDirection: 'row', gap: 2, height: 6, marginTop: 12, borderRadius: 999, overflow: 'hidden' },
  dtiSegment: { height: 6, borderRadius: 999 },
  incomeCard: {
    flex: 1,
    backgroundColor: HOME.lime,
    borderRadius: 24,
    padding: 16,
    minHeight: 132,
  },
  incomeValue: { fontSize: 30, fontWeight: '600', color: HOME.ink, marginTop: 14, letterSpacing: -0.6 },
  incomeFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 8,
  },
  incomeIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickActions: { flexDirection: 'row', marginTop: 18, paddingHorizontal: 2 },
  quickAction: { flex: 1, alignItems: 'center', gap: 6 },
  quickIcon: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.ink,
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  quickIconPrimary: { backgroundColor: HOME.lime, borderColor: HOME.lime },
  quickLabel: { fontSize: 10, fontWeight: '600', color: colors.inkSoft, textAlign: 'center' },
  profileBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 24,
    padding: 12,
    marginTop: 18,
  },
  profileIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: HOME.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileTitle: { fontSize: 13, fontWeight: '700', color: colors.ink, marginBottom: 2 },
  profileText: { fontSize: 11, color: colors.inkSoft, lineHeight: 15 },
  loading: { color: colors.sage, fontSize: 13, marginTop: 24 },
  sectionHeader: {
    marginTop: 24,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  sectionLink: { fontSize: 11, fontWeight: '700', color: colors.forest },
  sectionTitle: {
    fontSize: 22,
    fontWeight: '600',
    color: colors.forest,
    letterSpacing: -0.3,
  },
  upcomingCard: {
    backgroundColor: colors.white,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 14,
    shadowColor: colors.ink,
    shadowOpacity: 0.04,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 2,
  },
  upcomingRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: colors.paperDim },
  rowName: { fontSize: 13, fontWeight: '700', color: colors.ink },
  rowMeta: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 7, marginTop: 4 },
  rowDue: { fontSize: 10, color: colors.sage },
  statusPill: { paddingHorizontal: 7, paddingVertical: 2 },
  rowAmount: { fontSize: 13, fontWeight: '700', color: colors.ink },
  emptyState: { alignItems: 'center', paddingVertical: 18, gap: 5 },
  emptyIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.forestPale,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 3,
  },
  emptyTitle: { fontSize: 13, fontWeight: '700', color: colors.ink },
  emptyText: {
    fontSize: 11,
    color: colors.sage,
    lineHeight: 16,
    textAlign: 'center',
    paddingHorizontal: 20,
  },
  priorityCard: {
    backgroundColor: HOME.lavender,
    borderRadius: 24,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(48,78,33,0.14)',
    shadowColor: colors.ink,
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  priorityCardPressed: { opacity: 0.86 },
  priorityRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  priorityName: { fontSize: 16, fontWeight: '600', color: colors.ink, marginBottom: 3 },
  priorityText: { fontSize: 11, color: colors.inkSoft, lineHeight: 16 },
  priorityViewButton: {
    borderRadius: 999,
    backgroundColor: colors.lime,
    paddingHorizontal: 13,
    paddingVertical: 7,
  },
  priorityViewText: { fontSize: 11, fontWeight: '700', color: colors.ink },
});
