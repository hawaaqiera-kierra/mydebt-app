/** Update monthly income and expenses from the Profile page. */
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppScreen, Button, Card, Field, T } from '../components/mydebt-ui';
import { useSuccessToast } from '../components/success-toast';
import { apiPost, User } from '../constants/api';
import { colors } from '../constants/mydebt';
import { getUser, setUser as setSessionUser } from '../constants/session';

export default function UpdateFinances() {
  const router = useRouter();
  const showSuccess = useSuccessToast();
  const [income, setIncome] = useState('');
  const [expenses, setExpenses] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const current = getUser();
    if (!current) {
      router.replace('/login');
      return;
    }
    apiPost<{ profile: User }>('/api/profile', { debtorID: current.debtorID })
      .then(({ profile }) => {
        setIncome(profile.monthlyIncome !== null ? String(Number(profile.monthlyIncome)) : '');
        setExpenses(profile.monthlyExpenses !== null ? String(Number(profile.monthlyExpenses)) : '');
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load your finances.'))
      .finally(() => setLoading(false));
  }, [router]);

  const save = async () => {
    const current = getUser();
    if (!current) return;
    const cleanIncome = income.replace(/,/g, '').trim();
    const cleanExpenses = expenses.replace(/,/g, '').trim();

    if (cleanIncome === '' || cleanExpenses === '') {
      setError('Please enter both monthly income and monthly expenses.');
      return;
    }
    if (!Number.isFinite(Number(cleanIncome)) || Number(cleanIncome) < 0) {
      setError('Monthly income must be a valid number.');
      return;
    }
    if (!Number.isFinite(Number(cleanExpenses)) || Number(cleanExpenses) < 0) {
      setError('Monthly expenses must be a valid number.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const { profile } = await apiPost<{ profile: User }>('/api/profile/update', {
        debtorID: current.debtorID,
        monthlyIncome: cleanIncome,
        monthlyExpenses: cleanExpenses,
      });
      setIncome(profile.monthlyIncome !== null ? String(Number(profile.monthlyIncome)) : '');
      setExpenses(profile.monthlyExpenses !== null ? String(Number(profile.monthlyExpenses)) : '');
      setSessionUser({
        ...current,
        monthlyIncome: profile.monthlyIncome,
        monthlyExpenses: profile.monthlyExpenses,
        currency: profile.currency || current.currency,
      });
      showSuccess('Profile Successfully Updated');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update your finances.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppScreen title="Update finances">
      <View style={styles.introCard}>
        <T style={styles.intro}>
          These amounts are used to calculate your DTI ratio and affordability checks. Keep them up to date.
        </T>
      </View>

      {loading ? (
        <T style={styles.loading}>Loading your finances…</T>
      ) : (
        <Card>
          <Field
            label="Monthly income (RM)"
            placeholder="0"
            value={income}
            onChangeText={setIncome}
            keyboardType="decimal-pad"
          />
          <Field
            label="Monthly expenses (RM)"
            placeholder="0"
            value={expenses}
            onChangeText={setExpenses}
            keyboardType="decimal-pad"
          />

          {error !== '' && <T style={styles.error}>{error}</T>}

          <Button
            label={saving ? 'Saving…' : 'Save finances'}
            style={{ marginTop: 8 }}
            onPress={save}
            disabled={saving}
          />
        </Card>
      )}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  introCard: {
    backgroundColor: colors.lavenderPale,
    borderRadius: 24,
    padding: 16,
    marginTop: 4,
    marginBottom: 18,
  },
  intro: { fontSize: 13, color: colors.inkSoft, lineHeight: 20 },
  loading: { fontSize: 13, color: colors.sage, marginTop: 12 },
  error: { fontSize: 12, color: colors.rust, lineHeight: 17, marginBottom: 12 },
});
