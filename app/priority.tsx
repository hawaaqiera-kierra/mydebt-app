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
  SectionTitle,
  TabSwitch,
  T,
} from '../components/mydebt-ui';
import { apiGet, apiPost, Debt, PriorityResult } from '../constants/api';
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
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const user = getUser();
    if (!user) {
      router.replace('/login');
      return;
    }
    try {
      const res = await apiGet<PriorityResult>(`/api/priority?debtorID=${user.debtorID}`);
      setPriority(res);
      setMode(res.method === 'snowball' ? 1 : 0);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    }
  }, [router]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const selectMode = async (next: number) => {
    setMode(next);
    const user = getUser();
    if (!user) return;
    try {
      await apiPost('/api/settings/update', {
        debtorID: user.debtorID,
        payoff_method: next === 1 ? 'snowball' : 'avalanche',
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save your payoff method.');
    }
  };

  const ordered: Debt[] = mode === 0 ? priority?.avalanche ?? [] : priority?.snowball ?? [];

  return (
    <AppScreen title="Payment priority">
      <TabSwitch tabs={['Avalanche', 'Snowball']} active={mode} onChange={(next) => void selectMode(next)} />
      <T style={styles.description}>{DESCRIPTIONS[mode]}</T>

      {ordered.length === 0 ? (
        <Card>
          <T style={styles.empty}>No active debts to rank.</T>
        </Card>
      ) : (
        <>
          <SectionTitle first>Your payoff order</SectionTitle>
          {ordered.map((debt, index) => {
            const first = index === 0;
            return (
              <Pressable
                key={debt.debtID}
                onPress={() => router.push(`/debt-view?id=${debt.debtID}`)}>
                <Card style={[styles.debtCard, first && styles.firstCard]}>
                  <View style={[styles.rank, first && styles.rankFirst]}>
                    <T mono style={[styles.rankText, first && styles.rankTextFirst]}>
                      {index + 1}
                    </T>
                  </View>
                  <DebtIcon debtType={debt.debtType} size={40} />
                  <View style={{ flex: 1 }}>
                    <T style={styles.debtName}>{debt.debtName}</T>
                    <View style={styles.metaRow}>
                      <DebtTypePill debtType={debt.debtType} />
                      <T style={styles.debtMeta}>
                        {debt.interestRate}% interest · {formatRM(Number(debt.remainingAmount || 0))} left
                      </T>
                    </View>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={first ? colors.ink : colors.sage} />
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
        </>
      )}

      {error !== '' && <T style={styles.error}>{error}</T>}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  description: { fontSize: 13, color: colors.inkSoft, marginTop: -12, marginBottom: 18, lineHeight: 20 },
  debtCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    marginBottom: 10,
  },
  firstCard: { backgroundColor: colors.lavender, borderColor: colors.lavender },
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
  debtName: { fontSize: 14, fontWeight: '700', color: colors.ink },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  debtMeta: { flexShrink: 1, fontSize: 11, color: colors.inkSoft },
  noteWrap: { marginTop: 8 },
  empty: { fontSize: 13, color: colors.sage },
  error: { color: colors.rust, fontSize: 13, marginTop: 12 },
});
