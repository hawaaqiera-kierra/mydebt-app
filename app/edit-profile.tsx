/**
 * Update profile / complete profile.
 * Combines monthly finances and an optional password change in one save.
 * `?onboarding=1` requires monthly income and expenses before continuing and
 * hides the password section.
 */
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppScreen, Button, Card, Field, PasswordField, SectionTitle, T } from '../components/mydebt-ui';
import { useSuccessToast } from '../components/success-toast';
import { apiPost } from '../constants/api';
import { colors } from '../constants/mydebt';
import { clearUser, getUser, setUser } from '../constants/session';

type ProfileData = {
  debtorID: number;
  debtorName: string;
  debtorEmail: string;
  monthlyIncome: string | null;
  monthlyExpenses: string | null;
};

export default function EditProfile() {
  const router = useRouter();
  const showSuccess = useSuccessToast();
  const params = useLocalSearchParams();
  const onboarding = params?.onboarding === '1';

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [income, setIncome] = useState('');
  const [expenses, setExpenses] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const user = getUser();
    if (!user) {
      router.replace('/login');
      return;
    }
    apiPost<{ profile: ProfileData }>('/api/profile', { debtorID: user.debtorID })
      .then(({ profile }) => {
        setName(profile.debtorName);
        setEmail(profile.debtorEmail);
        setIncome(profile.monthlyIncome !== null ? String(Number(profile.monthlyIncome)) : '');
        setExpenses(profile.monthlyExpenses !== null ? String(Number(profile.monthlyExpenses)) : '');
        setReady(true);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Something went wrong.'));
  }, [router]);

  const saveProfile = async () => {
    const user = getUser();
    if (!user) return;
    const cleanIncome = income.replace(/,/g, '').trim();
    const cleanExpenses = expenses.replace(/,/g, '').trim();
    const changingPassword = currentPassword !== '' || newPassword !== '' || confirmPassword !== '';

    if (onboarding && cleanIncome === '') {
      setError('Please enter your monthly income to continue.');
      return;
    }
    if (onboarding && cleanExpenses === '') {
      setError('Please enter your monthly expenses to continue.');
      return;
    }
    if (cleanIncome !== '' && (isNaN(Number(cleanIncome)) || Number(cleanIncome) < 0)) {
      setError('Monthly income must be a valid number.');
      return;
    }
    if (cleanExpenses !== '' && (isNaN(Number(cleanExpenses)) || Number(cleanExpenses) < 0)) {
      setError('Monthly expenses must be a valid number.');
      return;
    }

    if (!onboarding && changingPassword) {
      if (currentPassword === '') {
        setError('Please enter your current password.');
        return;
      }
      if (newPassword.length < 8) {
        setError('New password must be at least 8 characters.');
        return;
      }
      if (newPassword !== confirmPassword) {
        setError('The new passwords do not match.');
        return;
      }
    }

    setError('');
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        debtorID: user.debtorID,
        monthlyIncome: cleanIncome,
        monthlyExpenses: cleanExpenses,
      };
      if (!onboarding && changingPassword) {
        payload.currentPassword = currentPassword;
        payload.newPassword = newPassword;
      }
      const { profile } = await apiPost<{ profile: ProfileData }>('/api/profile/update', payload);
      setUser({
        ...user,
        monthlyIncome: profile.monthlyIncome,
        monthlyExpenses: profile.monthlyExpenses,
      });
      setIncome(profile.monthlyIncome !== null ? String(Number(profile.monthlyIncome)) : '');
      setExpenses(profile.monthlyExpenses !== null ? String(Number(profile.monthlyExpenses)) : '');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showSuccess('Profile Successfully Updated');
      if (onboarding) router.replace('/home');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppScreen title={onboarding ? 'Complete your profile' : 'Update profile'}>
      {onboarding && (
        <View style={styles.stepCard}>
          <T mono style={styles.stepLabel}>
            STEP 1 OF 2
          </T>
          <T style={styles.stepTitle}>Tell us about your monthly money</T>
          <T style={styles.stepText}>
            Your income and expenses let MyDebt calculate your debt-to-income ratio and tell you whether a new debt
            is affordable. You only need to do this once.
          </T>
        </View>
      )}

      <Card style={{ marginTop: onboarding ? 0 : 8, marginBottom: 6 }}>
        <T style={styles.readLabel}>Full name</T>
        <T style={styles.readValue}>{name || '…'}</T>
        <View style={{ height: 14 }} />
        <T style={styles.readLabel}>Email address</T>
        <T style={styles.readValue}>{email || '…'}</T>
      </Card>

      <SectionTitle first={!onboarding}>Monthly finances</SectionTitle>
      <Field
        label="Monthly income (RM)"
        placeholder="5600"
        value={income}
        onChangeText={setIncome}
        keyboardType="decimal-pad"
      />
      <Field
        label="Monthly expenses (RM)"
        placeholder="3000"
        value={expenses}
        onChangeText={setExpenses}
        keyboardType="decimal-pad"
      />

      {!onboarding && (
        <>
          <SectionTitle>Change password</SectionTitle>
          <T style={styles.sectionHint}>Leave these blank to keep your current password.</T>
          <PasswordField
            label="Current password"
            placeholder="Enter current password"
            value={currentPassword}
            onChangeText={setCurrentPassword}
          />
          <PasswordField
            label="New password"
            placeholder="At least 8 characters"
            value={newPassword}
            onChangeText={setNewPassword}
          />
          <PasswordField
            label="Confirm new password"
            placeholder="Re-enter new password"
            value={confirmPassword}
            onChangeText={setConfirmPassword}
          />
          <Pressable onPress={() => router.push('/forgot?from=edit-password')} style={styles.forgotLink}>
            <T style={styles.link}>Forgot password?</T>
          </Pressable>
        </>
      )}

      {error !== '' && <T style={styles.error}>{error}</T>}

      <Button
        label={saving ? 'Saving…' : onboarding ? 'Continue' : 'Save Changes'}
        style={{ marginTop: 8 }}
        onPress={saveProfile}
        disabled={saving || !ready}
      />

      {onboarding && (
        <Button
          label="Log out"
          variant="ghost"
          style={{ marginTop: 6 }}
          onPress={() => {
            clearUser();
            router.replace('/login');
          }}
        />
      )}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  stepCard: {
    backgroundColor: colors.forestPale,
    borderRadius: 24,
    padding: 16,
    marginTop: 8,
    marginBottom: 18,
  },
  stepLabel: { fontSize: 10, fontWeight: '700', color: colors.forest, letterSpacing: 0.8, marginBottom: 6 },
  stepTitle: { fontSize: 15, fontWeight: '700', color: colors.forest, marginBottom: 6 },
  stepText: { fontSize: 13, color: colors.inkSoft, lineHeight: 19 },
  readLabel: { fontSize: 11, color: colors.sage, marginBottom: 3 },
  readValue: { fontSize: 14, fontWeight: '600', color: colors.ink },
  sectionHint: { fontSize: 12, color: colors.sage, marginTop: -6, marginBottom: 14, lineHeight: 17 },
  forgotLink: { alignSelf: 'flex-start', marginTop: -4, marginBottom: 14, paddingVertical: 4 },
  link: { color: colors.forest, fontWeight: '600', fontSize: 13 },
  error: { color: colors.rust, fontSize: 13, lineHeight: 18, marginBottom: 14 },
});
