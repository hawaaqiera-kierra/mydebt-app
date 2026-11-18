/** Login screen. Sends incomplete profiles to the onboarding flow. */
import { isProfileComplete, setUser } from '../constants/session';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AuthHero, Button, CodeInput, Field, IconButton, KeyboardAwareScrollView, PasswordField, T, TabSwitch } from '../components/mydebt-ui';
import { useSuccessToast } from '../components/success-toast';
import { apiPost, User } from '../constants/api';
import { colors } from '../constants/mydebt';
import { sendCodeNotification } from '../constants/notifications';

type Mode = 'login' | 'register';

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
            ? 'Log in to keep your payoff plan on track'
            : 'Two minutes to a clearer picture of your debt'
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
            <T style={{ fontSize: 13, color: colors.sage, marginBottom: 2 }}>
              Enter the 4-digit code for {email}
            </T>
            <CodeInput value={code} onChange={setCode} autoFocus />
            {notice !== '' && error === '' && <T style={styles.notice}>{notice}</T>}
            {error !== '' && <T style={styles.error}>{error}</T>}
            <Pressable onPress={() => void handleResendRegister()} disabled={resending} style={styles.resend}>
              <T style={styles.link}>{resending ? 'Resending…' : 'Resend code'}</T>
            </Pressable>
            <Button label={loading ? 'Verifying…' : 'Verify'} onPress={handleVerify} />
          </View>
        ) : (
          <View style={{ gap: 14 }}>
            <TabSwitch
              tabs={['Log in', 'Register']}
              active={isLogin ? 0 : 1}
              onChange={(i) => switchMode(i === 0 ? 'login' : 'register')}
            />

            {!isLogin && (
              <Field
                label="Full name"
                placeholder="Nur Aisyah binti Rahman"
                value={name}
                onChangeText={setName}
              />
            )}

            <Field
              label="Email address"
              placeholder="you@email.com"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
            />
            <PasswordField
              label="Password"
              placeholder={isLogin ? '••••••••••' : 'At least 8 characters'}
              value={password}
              onChangeText={setPassword}
            />

            {!isLogin && (
              <PasswordField
                label="Confirm password"
                placeholder="Re-enter password"
                value={confirm}
                onChangeText={setConfirm}
              />
            )}

            {isLogin && (
              <Pressable onPress={() => router.push('/forgot')} style={styles.forgot}>
                <T style={styles.link}>Forgot password?</T>
              </Pressable>
            )}

            {notice !== '' && error === '' && <T style={styles.notice}>{notice}</T>}
            {error !== '' && <T style={styles.error}>{error}</T>}

            {isLogin ? (
              <Button label={loading ? 'Logging in…' : 'Log in'} onPress={handleLogin} />
            ) : (
              <Button
                label={loading ? 'Creating account…' : 'Create account'}
                style={{ marginTop: 6 }}
                onPress={handleRegister}
              />
            )}

            {isLogin && (
              <Pressable onPress={() => switchMode('register')} style={{ marginTop: 24 }}>
                <T style={styles.footer}>
                  New here? <T style={styles.link}>Create an account</T>
                </T>
              </Pressable>
            )}

            {!isLogin && (
              <T style={styles.terms}>By continuing you agree to the Terms of Service and Privacy Policy.</T>
            )}
          </View>
        )}
      </View>
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  body: { paddingHorizontal: 22, paddingTop: 26 },
  forgot: { alignSelf: 'flex-end', marginBottom: 22 },
  resend: { alignSelf: 'flex-start', marginBottom: 4 },
  link: { color: colors.forest, fontWeight: '600', fontSize: 13 },
  error: { color: colors.rust, fontSize: 13, lineHeight: 18, marginBottom: 14 },
  notice: { color: colors.forest, fontSize: 13, lineHeight: 18, marginBottom: 14 },
  footer: { textAlign: 'center', fontSize: 13, color: colors.sage },
  terms: {
    textAlign: 'center',
    fontSize: 11,
    color: colors.sage,
    marginTop: 16,
    lineHeight: 18,
  },
});