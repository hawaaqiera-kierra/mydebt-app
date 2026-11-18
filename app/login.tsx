/** Login screen. Sends incomplete profiles to the onboarding flow. */
import { Ionicons } from '@expo/vector-icons';
import { isProfileComplete, setUser } from '../constants/session';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AuthHero, Button, Card, CodeInput, Field, IconButton, KeyboardAwareScrollView, PasswordField, T, TabSwitch } from '../components/mydebt-ui';
import { useSuccessToast } from '../components/success-toast';
import { apiPost, User } from '../constants/api';
import { colors } from '../constants/mydebt';
import { sendCodeNotification } from '../constants/notifications';

type Mode = 'login' | 'register';
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function Login() {
  const router = useRouter();
  const showSuccess = useSuccessToast();
  const [mode, setMode] = useState<Mode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [step, setStep] = useState<'form' | 'verify'>('form');
  const [code, setCode] = useState('');

  const switchMode = (next: Mode) => {
    if (next === mode) return;
    setMode(next);
    setError('');
    setNotice('');
    setPassword('');
    setConfirm('');
  };

  const handleLogin = async () => {
    if (loading) return;
    if (!email.trim() || !password) {
      setError('Please enter your email and password.');
      return;
    }
    if (!EMAIL_PATTERN.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const { user } = await apiPost<{ user: User }>('/api/login', { debtorEmail: email, debtorPassword: password });
      setUser(user);
      router.replace(isProfileComplete(user) ? '/home' : '/edit-profile?onboarding=1');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async () => {
    if (loading) return;
    if (!name.trim() || !email.trim() || !password) {
      setError('Please fill in all the fields.');
      return;
    }
    if (!EMAIL_PATTERN.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await apiPost<{
        ok: boolean;
        delivery?: 'email' | 'device';
        devCode?: string;
      }>('/api/register', {
        debtorName: name,
        debtorEmail: email,
        debtorPassword: password,
      });
      if (res.delivery === 'email') {
        setNotice(
          `We sent a 4-digit verification code to ${email}. Check your inbox and spam folder. It expires in 10 minutes.`
        );
      } else if (res.devCode) {
        const sent = await sendCodeNotification(res.devCode, 'verification', 10);
        setNotice(
          sent
            ? 'A 4-digit verification code was sent to this device. It expires in 10 minutes.'
            : `Notifications are off. Enable them for Expo Go, or use this code: ${res.devCode}`
        );
      }
      setStep('verify');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendRegister = async () => {
    if (resending) return;
    setError('');
    setResending(true);
    try {
      const res = await apiPost<{
        ok: boolean;
        delivery?: 'email' | 'device';
        devCode?: string;
      }>('/api/register/resend', { debtorEmail: email });
      if (res.delivery === 'email') {
        setNotice(`We sent a new verification code to ${email}. It expires in 10 minutes.`);
      } else if (res.devCode) {
        const sent = await sendCodeNotification(res.devCode, 'verification', 10);
        setNotice(
          sent
            ? 'A new verification code was sent to this device. It expires in 10 minutes.'
            : `Notifications are off. Enable them for Expo Go, or use this code: ${res.devCode}`
        );
      } else {
        setNotice('A new verification code was sent.');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not resend the code.');
    } finally {
      setResending(false);
    }
  };

  const handleVerify = async () => {
    if (loading) return;
    if (!/^\d{4}$/.test(code)) {
      setError('Enter the 4-digit code.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const { user } = await apiPost<{ user: User }>('/api/register/verify', { debtorEmail: email, code });
      setUser(user);
      showSuccess('Account Successfully Verified and Registered');
      router.replace('/edit-profile?onboarding=1');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  };

  const isLogin = mode === 'login';

  return (
    <KeyboardAwareScrollView
      style={styles.screen}
      contentContainerStyle={{ paddingBottom: 40 }}
      keyboardShouldPersistTaps="handled"
      bounces={false}>
      <AuthHero
        title={isLogin ? 'Welcome back' : 'Start your plan'}
        subtitle={
          isLogin
            ? 'Log in to MyDebt to keep your payoff plan on track'
            : 'Create your MyDebt account in about two minutes'
        }
      />

      <View style={styles.body}>
        {step === 'verify' ? (
          <View style={{ gap: 14 }}>
            <View style={{ alignItems: 'flex-start' }}>
              <IconButton
                name="chevron-back"
                onPress={() => {
                  setStep('form');
                  setCode('');
                  setNotice('');
                  setError('');
                }}
              />
            </View>
            <Card style={styles.formCard}>
              <T style={styles.formKicker}>Verify your email</T>
              <T style={styles.formTitle}>Check your inbox</T>
              <T style={styles.formHint}>Enter the 4-digit code for {email}</T>
              <CodeInput value={code} onChange={setCode} autoFocus />
              {notice !== '' && error === '' && (
                <View style={styles.noticeBox}>
                  <Ionicons name="checkmark-circle-outline" size={16} color={colors.forest} />
                  <T style={styles.notice}>{notice}</T>
                </View>
              )}
              {error !== '' && (
                <View style={styles.errorBox}>
                  <Ionicons name="alert-circle-outline" size={16} color={colors.rust} />
                  <T style={styles.error}>{error}</T>
                </View>
              )}
              <Pressable
                onPress={() => void handleResendRegister()}
                disabled={resending}
                style={styles.resend}
                hitSlop={10}
                accessibilityRole="link">
                <T style={styles.link}>{resending ? 'Resending…' : 'Resend code'}</T>
              </Pressable>
              <Button
                label={loading ? 'Verifying…' : 'Verify'}
                onPress={handleVerify}
                disabled={loading}
              />
            </Card>
          </View>
        ) : (
          <View style={{ gap: 14 }}>
            <TabSwitch
              tabs={['Log in', 'Register']}
              active={isLogin ? 0 : 1}
              onChange={(i) => switchMode(i === 0 ? 'login' : 'register')}
            />

            <Card style={styles.formCard}>
              {!isLogin && (
                <Field
                  label="Full name"
                  placeholder="Nur Aisyah binti Rahman"
                  value={name}
                  onChangeText={setName}
                  autoCapitalize="words"
                  autoComplete="name"
                  textContentType="name"
                />
              )}

              <Field
                label="Email address"
                placeholder="you@email.com"
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                textContentType="emailAddress"
                keyboardType="email-address"
              />
              <PasswordField
                label="Password"
                placeholder={isLogin ? 'Enter your password' : 'At least 8 characters'}
                value={password}
                onChangeText={setPassword}
                autoComplete={isLogin ? 'current-password' : 'new-password'}
                textContentType={isLogin ? 'password' : 'newPassword'}
                returnKeyType={isLogin ? 'go' : 'next'}
                onSubmitEditing={isLogin ? () => void handleLogin() : undefined}
              />

              {!isLogin && (
                <>
                  <PasswordField
                    label="Confirm password"
                    placeholder="Re-enter password"
                    value={confirm}
                    onChangeText={setConfirm}
                    autoComplete="new-password"
                    textContentType="newPassword"
                    returnKeyType="go"
                    onSubmitEditing={() => void handleRegister()}
                  />
                  <T style={styles.passwordHint}>Use at least 8 characters.</T>
                </>
              )}

              {isLogin && (
                <Pressable
                  onPress={() => router.push('/forgot')}
                  style={styles.forgot}
                  hitSlop={10}
                  accessibilityRole="link">
                  <T style={styles.link}>Forgot password?</T>
                </Pressable>
              )}

              {notice !== '' && error === '' && (
                <View style={styles.noticeBox}>
                  <Ionicons name="checkmark-circle-outline" size={16} color={colors.forest} />
                  <T style={styles.notice}>{notice}</T>
                </View>
              )}
              {error !== '' && (
                <View style={styles.errorBox}>
                  <Ionicons name="alert-circle-outline" size={16} color={colors.rust} />
                  <T style={styles.error}>{error}</T>
                </View>
              )}

              {isLogin ? (
                <Button
                  label={loading ? 'Logging in…' : 'Log in'}
                  onPress={handleLogin}
                  disabled={loading}
                />
              ) : (
                <Button
                  label={loading ? 'Creating account…' : 'Create account'}
                  style={{ marginTop: 6 }}
                  onPress={handleRegister}
                  disabled={loading}
                />
              )}
            </Card>

            {isLogin ? (
              <Pressable
                onPress={() => switchMode('register')}
                style={{ marginTop: 4 }}
                hitSlop={10}
                accessibilityRole="link">
                <T style={styles.footer}>
                  New here? <T style={styles.link}>Create an account</T>
                </T>
              </Pressable>
            ) : (
              <T style={styles.terms}>
                By continuing you agree to the Terms of Service and{' '}
                <T
                  style={styles.termsLink}
                  onPress={() => router.push('/privacy-policy')}
                  accessibilityRole="link">
                  Privacy Policy
                </T>
                .
              </T>
            )}
          </View>
        )}
      </View>
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  body: { paddingHorizontal: 18, paddingTop: 22 },
  formCard: { padding: 18 },
  formKicker: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.sage,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 4,
  },
  formTitle: { fontSize: 20, fontWeight: '700', color: colors.ink },
  formHint: { fontSize: 12, color: colors.sage, lineHeight: 17, marginTop: 4, marginBottom: 4 },
  passwordHint: { fontSize: 10, color: colors.sage, lineHeight: 15, marginTop: -8, marginBottom: 10 },
  forgot: { alignSelf: 'flex-end', marginBottom: 18 },
  resend: { alignSelf: 'flex-start', marginBottom: 12 },
  link: { color: colors.forest, fontWeight: '700', fontSize: 13 },
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
    backgroundColor: colors.forestPale,
    borderRadius: 12,
    padding: 10,
    marginBottom: 14,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
    backgroundColor: colors.rustPale,
    borderRadius: 12,
    padding: 10,
    marginBottom: 14,
  },
  error: { flex: 1, color: colors.rust, fontSize: 12, lineHeight: 17 },
  notice: { flex: 1, color: colors.forest, fontSize: 12, lineHeight: 17 },
  footer: { textAlign: 'center', fontSize: 13, color: colors.sage },
  terms: {
    textAlign: 'center',
    fontSize: 11,
    color: colors.sage,
    marginTop: 2,
    lineHeight: 18,
  },
  termsLink: { color: colors.forest, fontWeight: '700' },
});