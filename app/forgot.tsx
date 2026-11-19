/**
 * Password reset flow: email -> verify 4-digit code -> new password -> done.
 * This is intentionally one-way; the user cannot go back to a previous step.
 */
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";

import { Pressable, StyleSheet } from 'react-native';
import { AppScreen, Button, CodeInput, Eyebrow, Field, PasswordField, T } from "../components/mydebt-ui";
import { apiPost } from "../constants/api";
import { colors } from "../constants/mydebt";
import { sendCodeNotification } from "../constants/notifications";

type Step = "request" | "code" | "password" | "done";

export default function Forgot() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const fromProfile = params?.from === "edit-password";
  const [step, setStep] = useState<Step>("request");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);

  const handleRequest = async () => {
    if (loading) return;
    if (!email.trim()) {
      setError("Please enter your email address.");
      return;
    }
    setError("");
    setNotice("");
    setLoading(true);
    try {
      const res = await apiPost<{
        ok: boolean;
        delivery?: "email" | "device";
        devCode?: string;
      }>("/api/forgot-password", { debtorEmail: email });
      if (res.delivery === "email") {
        setNotice(
          `If an account exists for ${email}, we sent a 4-digit reset code. Check your inbox and spam folder. It expires in 30 minutes.`,
        );
      } else if (res.devCode) {
        const sent = await sendCodeNotification(res.devCode, "reset", 30);
        setNotice(
          sent
            ? "A 4-digit reset code was sent to this device. It expires in 30 minutes."
            : `Notifications are off. Enable them for Expo Go, or use this code: ${res.devCode}`,
        );
      } else {
        setNotice(
          "If an account exists for this email, a 4-digit reset code has been sent.",
        );
      }
      setStep("code");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyCode = async () => {
    if (loading) return;
    if (!/^\d{4}$/.test(code)) {
      setError("Enter the 4-digit reset code.");
      return;
    }
    setError("");
    setLoading(true);
    try {
      await apiPost("/api/reset-password/verify", {
        debtorEmail: email,
        code: code.trim(),
      });
      setStep("password");
      setNotice("Code verified. Choose a new password.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  };

  const resetPassword = async () => {
    if (loading) return;
    if (!/^\d{4}$/.test(code)) {
      setError("Enter the 4-digit reset code.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setError("");
    setNotice("");
    setLoading(true);
    try {
      await apiPost("/api/reset-password", {
        debtorEmail: email,
        code: code.trim(),
        debtorPassword: password,
      });
      setStep("done");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AppScreen title="Reset password">
      {step === "request" && (
        <>
          <T style={styles.intro}>
            Enter the email on your account to receive a 4-digit code for
            setting a new password.
          </T>
          <Field
            label="Email address"
            placeholder="you@email.com"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
          />
          {error !== "" && <T style={styles.error}>{error}</T>}
          <Button
            label={loading ? "Sending…" : "Send reset code"}
            style={{ marginTop: 10 }}
            onPress={handleRequest}
          />
        </>
      )}

      {step === "code" && (
        <>
          <Eyebrow style={styles.stepLabel}>Step 1 of 2 · Verify code</Eyebrow>
          {notice !== "" && <T style={styles.notice}>{notice}</T>}
          <Pressable onPress={() => void handleRequest()} disabled={loading} style={styles.resend}>
            <T style={styles.link}>{loading ? "Sending…" : "Resend code"}</T>
          </Pressable>
          <T style={styles.codeHint}>Enter the 4-digit reset code for {email}</T>
          <CodeInput value={code} onChange={setCode} autoFocus />
          {error !== "" && <T style={styles.error}>{error}</T>}
          <Button
            label={loading ? "Checking…" : "Continue"}
            style={{ marginTop: 10 }}
            onPress={handleVerifyCode}
          />
        </>
      )}

      {step === "password" && (
        <>
          <Eyebrow style={styles.stepLabel}>Step 2 of 2 · New password</Eyebrow>
          {notice !== "" && <T style={styles.notice}>{notice}</T>}
          <PasswordField
            label="New password"
            placeholder="At least 8 characters"
            value={password}
            onChangeText={setPassword}
          />
          <PasswordField
            label="Confirm new password"
            placeholder="Re-enter password"
            value={confirm}
            onChangeText={setConfirm}
          />
          {error !== "" && <T style={styles.error}>{error}</T>}
          <Button
            label={loading ? "Saving…" : "Set new password"}
            style={{ marginTop: 10 }}
            onPress={resetPassword}
          />
        </>
      )}

      {step === "done" && (
        <>
          <T style={styles.notice}>
            {fromProfile
              ? "Password updated successfully."
              : "Password updated. You can now log in with your new password."}
          </T>
          {!fromProfile && (
            <Button
              label="Back to log in"
              style={{ marginTop: 10 }}
              onPress={() => router.back()}
            />
          )}
        </>
      )}

      {step !== "done" && !fromProfile && (
        <Button
          label="Back to log in"
          variant="ghost"
          style={{ marginTop: 6 }}
          onPress={() => router.back()}
        />
      )}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  stepLabel: { color: colors.forest, marginTop: 6, marginBottom: 10 },
  resend: { alignSelf: 'flex-start', marginBottom: 8 },
  link: { color: colors.forest, fontWeight: '600', fontSize: 13 },
  codeHint: { fontSize: 13, color: colors.sage, marginBottom: 2 },
  intro: {
    fontSize: 13,
    color: colors.inkSoft,
    lineHeight: 21,
    marginTop: 6,
    marginBottom: 26,
  },
  error: {
    color: colors.rust,
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 14,
  },
  notice: {
    color: colors.forest,
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 14,
  },
});
