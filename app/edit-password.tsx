/** Change the logged-in user's password. */
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { AppScreen, Button, PasswordField, T } from '../components/mydebt-ui';
import { useSuccessToast } from '../components/success-toast';
import { apiPost } from '../constants/api';
import { colors } from '../constants/mydebt';
import { getUser } from '../constants/session';

export default function EditPassword() {
  const router = useRouter();
  const showSuccess = useSuccessToast();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!getUser()) router.replace('/login');
  }, [router]);

  const save = async () => {
    const user = getUser();
    if (!user) return;
    if (!currentPassword) {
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

    setError('');
    setSaving(true);
    try {
      await apiPost('/api/profile/password', {
        debtorID: user.debtorID,
        currentPassword,
        newPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showSuccess('Profile Successfully Updated');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppScreen title="Update password">
      <T style={styles.intro}>
        Enter your current password first. If you cannot remember it, use Forgot password and reset it with a 4-digit
        code.
      </T>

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

      {error !== '' && <T style={styles.error}>{error}</T>}

      <Button label={saving ? 'Updating…' : 'Save Changes'} style={{ marginTop: 8 }} onPress={save} disabled={saving} />

      <Pressable onPress={() => router.push('/forgot?from=edit-password')} style={styles.forgotLink}>
        <T style={styles.link}>Forgot password?</T>
      </Pressable>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  intro: { fontSize: 13, color: colors.inkSoft, lineHeight: 20, marginTop: 6, marginBottom: 22 },
  error: { color: colors.rust, fontSize: 13, lineHeight: 18, marginBottom: 14 },
  forgotLink: { alignSelf: 'center', marginTop: 14, paddingVertical: 6 },
  link: { color: colors.forest, fontWeight: '600', fontSize: 13 },
});
