/** Static privacy policy content. */
import React, { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppScreen, Card, SectionTitle, T } from '../components/mydebt-ui';
import { colors } from '../constants/mydebt';

function Bullet({ children }: { children: ReactNode }) {
  return (
    <View style={styles.bulletRow}>
      <T style={styles.bullet}>•</T>
      <T style={styles.body}>{children}</T>
    </View>
  );
}

function PolicySection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card style={styles.card}>
      <T style={styles.cardTitle}>{title}</T>
      {children}
    </Card>
  );
}

export default function PrivacyPolicy() {
  return (
    <AppScreen title="Privacy policy">
      <T style={styles.updated}>Last updated: November 2026</T>
      <T style={styles.intro}>
        MyDebt helps you track your debts, payments, and affordability. This policy explains what
        information we collect, why we need it, and how we keep it safe.
      </T>

      <SectionTitle first>What we collect</SectionTitle>
      <PolicySection title="Account information">
        <Bullet>Your name and email address when you create an account.</Bullet>
        <Bullet>Your password, stored only as a secure hash so it cannot be read by the app.</Bullet>
      </PolicySection>

      <PolicySection title="Financial information">
        <Bullet>Your monthly income and monthly expenses, used to calculate your DTI and affordability.</Bullet>
        <Bullet>Debt details you enter, such as the debt name, amount, due date, and payment history.</Bullet>
        <Bullet>Your reminder and payment-method preferences.</Bullet>
      </PolicySection>

      <SectionTitle>How we use it</SectionTitle>
      <PolicySection title="To run MyDebt">
        <Bullet>Calculate your debt-to-income ratio and show how a new debt may affect you.</Bullet>
        <Bullet>Track payments, remaining balances, late charges, and payment priority.</Bullet>
        <Bullet>Schedule the payment reminders you choose.</Bullet>
        <Bullet>Generate your reports and payoff guidance.</Bullet>
      </PolicySection>

      <SectionTitle>Storage and security</SectionTitle>
      <PolicySection title="Keeping your data safe">
        <Bullet>Your information is stored in the MyDebt database and used only for app features.</Bullet>
        <Bullet>Passwords are hashed and are never displayed or shared.</Bullet>
        <Bullet>Your data can only be accessed through your MyDebt account.</Bullet>
      </PolicySection>

      <SectionTitle>Sharing</SectionTitle>
      <PolicySection title="We do not sell your data">
        <Bullet>We do not sell your personal or financial information.</Bullet>
        <Bullet>We do not use your data for advertising or marketing.</Bullet>
        <Bullet>We only share information when required by law or to protect the app from misuse.</Bullet>
      </PolicySection>

      <SectionTitle>Your choices</SectionTitle>
      <PolicySection title="You stay in control">
        <Bullet>You can update your profile, income, and expenses at any time.</Bullet>
        <Bullet>You can turn payment reminders and overdue alerts on or off in Profile.</Bullet>
        <Bullet>You can cancel a debt within 3 days of its start date.</Bullet>
      </PolicySection>

      <SectionTitle>Notifications</SectionTitle>
      <PolicySection title="Reminders on your device">
        <Bullet>Payment reminders are scheduled locally on your device.</Bullet>
        <Bullet>We only send reminders for the debts and dates you choose.</Bullet>
      </PolicySection>

      <T style={styles.footer}>This policy applies to the MyDebt mobile app.</T>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  updated: { fontSize: 12, color: colors.sage, marginTop: 4, marginBottom: 10 },
  intro: { fontSize: 13, color: colors.inkSoft, lineHeight: 21, marginBottom: 8 },
  card: { marginBottom: 12 },
  cardTitle: { fontSize: 13, fontWeight: '700', color: colors.ink, marginBottom: 8 },
  bulletRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  bullet: { fontSize: 13, color: colors.forest, lineHeight: 20 },
  body: { flex: 1, fontSize: 13, color: colors.inkSoft, lineHeight: 20 },
  footer: {
    fontSize: 12,
    color: colors.sage,
    lineHeight: 19,
    marginTop: 8,
    marginBottom: 10,
    textAlign: 'center',
  },
});
