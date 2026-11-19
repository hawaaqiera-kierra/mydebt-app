/** Priority screen: avalanche vs snowball payoff order. */
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  AppScreen,
  Card,
  DebtIcon,
  DebtTypePill,
  Note,
  Pill,
  SectionTitle,
  TabSwitch,
  T,
} from '../components/mydebt-ui';
import { apiGet, Debt, PriorityResult } from '../constants/api';
import { colors, formatRM, radius } from '../constants/mydebt';
import { getUser } from '../constants/session';

const DESCRIPTIONS = [
  'Highest interest rate first. This method minimises the total interest you pay.',
  'Smallest balance first. Quick wins help you build momentum.',
];

export default function Priority() {
  const router = useRouter();
  const [mode, setMode] = useState(0);
  const [priority, setPriority] = useState<PriorityResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const calculatePaymentPriority = useCallback(async () => {
    const user = getUser();
    if (!user) {
      router.replace('/login');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await apiGet<PriorityResult>(`/api/priority?debtorID=${user.debtorID}`);
      setPriority(res);
      setMode(0);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useFocusEffect(
    useCallback(() => {
      calculatePaymentPriority();
    }, [calculatePaymentPriority])
  );

  const selectMode = (next: number) => {
    setMode(next);
  };

  const ordered: Debt[] = mode === 0 ? priority?.avalanche ?? [] : priority?.snowball ?? [];
  const first = ordered[0] ?? null;
  const totalRemaining = ordered.reduce(
    (sum, debt) => sum + Number(debt.remainingAmount || 0),
    0
  );

  return (
    <AppScreen title="Payment priority">
      <TabSwitch tabs={['Avalanche', 'Snowball']} active={mode} onChange={(next) => void selectMode(next)} />
      <T style={styles.description}>{DESCRIPTIONS[mode]}</T>

      {loading ? (
        <Card>
          <T style={styles.loading}>Loading your payoff order…</T>
        </Card>
      ) : error !== '' ? (
        <Card style={styles.errorCard}>
          <T style={styles.error}>{error}</T>
          <Pressable onPress={() => void calculatePaymentPriority()} accessibilityRole="button">
            <T style={styles.retry}>Retry</T>
          </Pressable>
        </Card>
      ) : ordered.length === 0 ? (
        <Card style={styles.emptyCard}>
          <View style={styles.emptyIcon}>
            <Ionicons name="list-outline" size={22} color={colors.forest} />
          </View>
          <T style={styles.emptyTitle}>Nothing to rank yet</T>
          <T style={styles.emptyText}>
            Add an active debt from the Debts tab to see which one you should pay first.
          </T>
        </Card>
      ) : (
        <>
          {first && (
            <Card style={[styles.focusCard, mode === 1 && styles.focusCardSnowball]}>
              <View style={styles.focusRow}>
                <View style={styles.focusIcon}>
                  <Ionicons
                    name={mode === 0 ? 'trending-up' : 'flag-outline'}
                    size={20}
                    color={colors.ink}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <T style={styles.focusKicker}>Start here</T>
                  <T serif style={styles.focusName}>{first.debtName}</T>
                  <T style={styles.focusText}>
                    {mode === 0
                      ? 'Pay extra here first. It has the highest interest rate, so it saves the most money.'
                      : 'Pay extra here first. It has the smallest balance, so you can clear it sooner.'}
                  </T>
                </View>
              </View>
              <View style={styles.focusStats}>
                <View style={styles.focusStat}>
                  <T style={styles.focusStatLabel}>Remaining</T>
                  <T mono style={styles.focusStatValue}>
                    {formatRM(Number(first.remainingAmount || 0))}
                  </T>
                </View>
                <View style={styles.focusStat}>
                  <T style={styles.focusStatLabel}>Interest</T>
                  <T mono style={styles.focusStatValue}>{first.interestRate}% p.a.</T>
                </View>
                <View style={styles.focusStat}>
                  <T style={styles.focusStatLabel}>Monthly</T>
                  <T mono style={styles.focusStatValue}>
                    {formatRM(Number(first.monthlyInstallment || 0))}
                  </T>
                </View>
              </View>
              <Pressable
                onPress={() => router.push(`/debt-view?id=${first.debtID}`)}
                style={styles.focusLink}
                accessibilityRole="button">
                <T style={styles.focusLinkText}>View this debt</T>
                <Ionicons name="arrow-forward" size={14} color={colors.forest} />
              </Pressable>
            </Card>
          )}

          <View style={styles.orderHeader}>
            <View>
              <SectionTitle first>Your payoff order</SectionTitle>
              <T style={styles.orderHint}>
                {ordered.length} active debt{ordered.length === 1 ? '' : 's'} ·{' '}
                {formatRM(totalRemaining)} remaining
              </T>
            </View>
          </View>

          {ordered.map((debt, index) => {
            const firstItem = index === 0;
            const principal = Number(debt.principalAmount || 0);
            const remaining = Number(debt.remainingAmount || 0);
            const progress = principal > 0 ? Math.min(100, Math.max(0, ((principal - remaining) / principal) * 100)) : 0;
            return (
              <Pressable
                key={debt.debtID}
                onPress={() => router.push(`/debt-view?id=${debt.debtID}`)}>
                <Card style={[styles.debtCard, firstItem && styles.firstCard]}>
                  <View style={[styles.rank, firstItem && styles.rankFirst]}>
                    <T mono style={[styles.rankText, firstItem && styles.rankTextFirst]}>
                      {index + 1}
                    </T>
                  </View>
                  <DebtIcon debtType={debt.debtType} size={40} />
                  <View style={{ flex: 1 }}>
                    <View style={styles.nameRow}>
                      <T style={styles.debtName}>{debt.debtName}</T>
                      {firstItem && <Pill tone="amber">Start here</Pill>}
                    </View>
                    <View style={styles.metaRow}>
                      <DebtTypePill debtType={debt.debtType} />
                      <T style={styles.debtMeta}>
                        {debt.interestRate}% p.a. · {formatRM(remaining)} left
                      </T>
                    </View>
                    <View style={styles.progressTrack}>
                      <View style={[styles.progressFill, { width: `${progress}%` }]} />
                    </View>
                    <T style={styles.progressText}>
                      {formatRM(Number(debt.monthlyInstallment || 0))} monthly · {Math.round(progress)}% paid
                    </T>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={firstItem ? colors.ink : colors.sage} />
                </Card>
              </Pressable>
            );
          })}

          <View style={styles.noteWrap}>
            <Note>
              {mode === 0
                ? `Focus extra payments on ${ordered[0].debtName} first — it has the highest interest rate.`
                : `Focus extra payments on ${ordered[0].debtName} first — it has the smallest balance.`}
            </Note>
          </View>

          <Card style={styles.compareCard}>
            <T style={styles.compareTitle}>Which method should I use?</T>
            <T style={styles.compareText}>
              Avalanche usually saves the most interest. Snowball gives quicker wins by clearing the
              smallest balance first. Both work best with consistent extra payments.
            </T>
          </Card>
        </>
      )}

      {!loading && error === '' && ordered.length > 0 && (
        <T style={styles.hint}>Tap any debt to view details and log a payment.</T>
      )}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  description: { fontSize: 13, color: colors.inkSoft, marginTop: -12, marginBottom: 18, lineHeight: 20 },
  loading: { fontSize: 13, color: colors.sage, paddingVertical: 6 },
  errorCard: { backgroundColor: colors.rustPale, borderColor: colors.rustPale },
  error: { color: colors.rust, fontSize: 12, lineHeight: 17, marginBottom: 8 },
  retry: { color: colors.rust, fontSize: 12, fontWeight: '700' },
  emptyCard: { alignItems: 'center', paddingVertical: 24 },
  emptyIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.forestPale,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 9,
  },
  emptyTitle: { fontSize: 15, fontWeight: '700', color: colors.ink },
  emptyText: {
    fontSize: 11,
    color: colors.sage,
    lineHeight: 16,
    textAlign: 'center',
    marginTop: 4,
    paddingHorizontal: 20,
  },
  focusCard: {
    backgroundColor: colors.lime,
    borderColor: colors.lime,
    marginBottom: 18,
  },
  focusCardSnowball: { backgroundColor: colors.lavender, borderColor: colors.lavender },
  focusRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  focusIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(255,255,255,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  focusKicker: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.inkSoft,
    letterSpacing: 0.9,
    textTransform: 'uppercase',
  },
  focusName: { fontSize: 22, fontWeight: '600', color: colors.ink, marginTop: 2 },
  focusText: { fontSize: 11, color: colors.inkSoft, lineHeight: 16, marginTop: 4 },
  focusStats: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(48,78,33,0.18)',
  },
  focusStat: { flex: 1 },
  focusStatLabel: {
    fontSize: 9,
    fontWeight: '700',
    color: colors.inkSoft,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  focusStatValue: { fontSize: 13, fontWeight: '700', color: colors.ink, marginTop: 3 },
  focusLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 5,
    marginTop: 12,
  },
  focusLinkText: { fontSize: 11, fontWeight: '700', color: colors.forest },
  orderHeader: { marginBottom: 10 },
  orderHint: { fontSize: 11, color: colors.sage, marginTop: 4 },
  debtCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    marginBottom: 10,
  },
  firstCard: { backgroundColor: colors.lavenderPale, borderColor: colors.lavender },
  rank: {
    width: 34,
    height: 34,
    borderRadius: radius.base,
    backgroundColor: colors.paper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankFirst: { backgroundColor: colors.lime },
  rankText: { fontSize: 13, fontWeight: '700', color: colors.sage },
  rankTextFirst: { color: colors.ink },
  nameRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  debtName: { fontSize: 14, fontWeight: '700', color: colors.ink },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  debtMeta: { flexShrink: 1, fontSize: 11, color: colors.inkSoft },
  progressTrack: {
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.paperDim,
    overflow: 'hidden',
    marginTop: 9,
  },
  progressFill: { height: 5, borderRadius: 3, backgroundColor: colors.forest },
  progressText: { fontSize: 10, color: colors.sage, marginTop: 4 },
  noteWrap: { marginTop: 8 },
  compareCard: { marginTop: 16, backgroundColor: colors.paperDim, borderColor: colors.paperDim },
  compareTitle: { fontSize: 13, fontWeight: '700', color: colors.ink, marginBottom: 4 },
  compareText: { fontSize: 11, color: colors.inkSoft, lineHeight: 16 },
  hint: { fontSize: 10, color: colors.sage, textAlign: 'center', marginTop: 14 },
});
