/**
 * My Debts list.
 * Active debts are shown above paid-off debts. "Add Debt" is blocked until the
 * user has entered monthly income and expenses.
 */
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';

import {
  AppScreen,
  Button,
  Card,
  ConfirmDialog,
  DebtIcon,
  DebtTypePill,
  Pill,
  ProgressBar,
  T,
} from '../../components/mydebt-ui';
import { apiGet, Debt } from '../../constants/api';
import { colors, formatRM, Tone } from '../../constants/mydebt';
import { getUser, isProfileComplete } from '../../constants/session';

export default function DebtList() {
  const router = useRouter();
  const [debts, setDebts] = useState<Debt[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'paid'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [profilePromptVisible, setProfilePromptVisible] = useState(false);

  const listDebts = useCallback(async () => {
    const user = getUser();
    if (!user) {
      router.replace('/login');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await apiGet<{ debts: Debt[] }>(`/api/debts?debtorID=${user.debtorID}`);
      setDebts(res.debts ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useFocusEffect(
    useCallback(() => {
      listDebts();
    }, [listDebts])
  );

  const active = debts.filter((d) => d.status === 'active');
  const paid = debts.filter((d) => d.status === 'paid');
  const total = active.reduce((s, d) => s + Number(d.remainingAmount || 0), 0);
  const sortedDebts = [...debts].sort(
    (a, b) => Number(a.status === 'paid') - Number(b.status === 'paid')
  );
  const filteredDebts =
    statusFilter === 'active' ? active : statusFilter === 'paid' ? paid : sortedDebts;

  const addDebt = () => {
    if (!isProfileComplete(getUser())) {
      setProfilePromptVisible(true);
      return;
    }
    router.push('/debt-form');
  };

  return (
    <AppScreen title="My debts" back={false}>
      <View style={styles.summaryCard}>
        <View style={{ flex: 1 }}>
          <T style={styles.summaryKicker}>MY DEBTS</T>
          <T serif style={styles.summaryTotal}>{formatRM(total)}</T>
        </View>
        <View style={styles.summaryBadge}>
          <T style={styles.summaryBadgeText}>{active.length} active</T>
        </View>
      </View>

      <Button
        label="Add Debt"
        style={{ alignSelf: 'flex-end', marginBottom: 16, paddingHorizontal: 24 }}
        onPress={addDebt}
      />

      <View style={styles.filterRow}>
        {[
          { key: 'all' as const, label: `All (${debts.length})` },
          { key: 'active' as const, label: `Active (${active.length})` },
          { key: 'paid' as const, label: `Paid off (${paid.length})` },
        ].map((filter) => {
          const selected = statusFilter === filter.key;
          return (
            <Pressable
              key={filter.key}
              onPress={() => setStatusFilter(filter.key)}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              style={[styles.filterChip, selected && styles.filterChipActive]}>
              <T style={[styles.filterChipText, selected && styles.filterChipTextActive]}>
                {filter.label}
              </T>
            </Pressable>
          );
        })}
      </View>

      {error !== '' && (
        <T style={{ color: colors.rust, fontSize: 13, marginBottom: 14 }}>{error}</T>
      )}

      {loading ? (
        <T style={{ color: colors.sage, fontSize: 13 }}>Loading your debts…</T>
      ) : (
        filteredDebts.map((d) => {
          const paidPct = d.principalAmount ? Math.round(((Number(d.principalAmount) - Number(d.remainingAmount)) / Number(d.principalAmount)) * 100) : 0;
          const tone: Tone = d.status === 'paid' ? 'forest' : 'amber';
          const label = d.status === 'paid' ? 'Paid off' : 'Active';
          return (
            <Card key={d.debtID} ledger style={{ marginBottom: 12 }} onPress={() => router.push(`/debt-view?id=${d.debtID}`)}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <View style={{ flexDirection: 'row', gap: 10, flex: 1 }}>
                  <DebtIcon debtType={d.debtType} />
                  <View style={{ flex: 1 }}>
                    <T style={{ fontWeight: '600', fontSize: 14 }}>{d.debtName}</T>
                    <View style={styles.metaRow}>
                      <DebtTypePill debtType={d.debtType} />
                      <T style={styles.metaText}>
                        {d.debtType === 'BNPL' && d.bnplType ? `${d.bnplType} · ` : ''}
                        Due day {d.dueDate}
                      </T>
                    </View>
                  </View>
                </View>
                <Pill tone={tone}>{label}</Pill>
              </View>

              <View style={{ marginTop: 14 }}>
                <ProgressBar pct={paidPct} tone={tone} />
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
                  <T mono style={{ fontSize: 11, color: colors.sage }}>
                    {formatRM(Number(d.remainingAmount || 0))} left
                  </T>
                  <T mono style={{ fontSize: 11, color: colors.sage }}>
                    {formatRM(Number(d.monthlyInstallment || 0))}/mo
                  </T>
                </View>
              </View>
            </Card>
          );
        })
      )}
      {!loading && filteredDebts.length === 0 && (
        <T style={{ color: colors.sage, fontSize: 13 }}>
          {debts.length === 0
            ? 'No debts yet. Tap Add Debt to add your first one.'
            : statusFilter === 'active'
              ? 'No active debts.'
              : statusFilter === 'paid'
                ? 'No paid-off debts yet.'
                : 'No debts to show.'}
        </T>
      )}

      <ConfirmDialog
        visible={profilePromptVisible}
        title="Complete your profile first"
        message="Add your monthly income and monthly expenses before creating a debt. This lets MyDebt calculate your DTI and affordability."
        onClose={() => setProfilePromptVisible(false)}
        horizontal
        actions={[
          {
            label: 'Cancel',
            variant: 'ghost',
            onPress: () => setProfilePromptVisible(false),
          },
          {
            label: 'Update profile',
            onPress: () => {
              setProfilePromptVisible(false);
              router.push('/edit-profile?onboarding=1');
            },
          },
        ]}
      />
    </AppScreen>
  );
}

const styles = {
  summaryCard: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 10,
    backgroundColor: colors.lime,
    borderRadius: 24,
    paddingHorizontal: 18,
    paddingVertical: 16,
    marginTop: 6,
    marginBottom: 12,
  },
  summaryKicker: {
    fontSize: 9,
    fontWeight: '800' as const,
    letterSpacing: 1,
    color: colors.ink,
    textTransform: 'uppercase' as const,
  },
  summaryTotal: { fontSize: 30, fontWeight: '600' as const, color: colors.ink, marginTop: 2, letterSpacing: -0.6 },
  metaRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6, marginTop: 4 },
  metaText: { flexShrink: 1, fontSize: 10, color: colors.sage },
  filterRow: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: 8,
    marginBottom: 16,
  },
  filterChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
    paddingHorizontal: 13,
    paddingVertical: 7,
  },
  filterChipActive: { backgroundColor: colors.forest, borderColor: colors.forest },
  filterChipText: { fontSize: 11, fontWeight: '600' as const, color: colors.inkSoft },
  filterChipTextActive: { color: colors.white },
  summaryBadge: {
    backgroundColor: 'rgba(255,255,255,0.55)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  summaryBadgeText: { fontSize: 10, fontWeight: '700' as const, color: colors.ink },
};
