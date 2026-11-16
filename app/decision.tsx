/**
 * DTI detail screen.
 * Explains the current debt-to-income ratio, band guide and practical tips.
 */
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { AppScreen, Card, Eyebrow, Note, Pill, SectionTitle, T } from '../components/mydebt-ui';
import { apiGet, DtiResult } from '../constants/api';
import { colors, Tone, toneColors } from '../constants/mydebt';
import { getUser } from '../constants/session';

const LEVEL_META: Record<string, { label: string; tone: Tone; text: string; tips: string[] }> = {
  Healthy: {
    label: 'Healthy',
    tone: 'forest',
    text: '35% and below. Your BNPL and PTPTN payments take a small share of your gross income.',
    tips: [
      'Keep every BNPL and PTPTN payment on time.',
      'Check affordability before adding new debt.',
    ],
  },
  Caution: {
    label: 'Caution',
    tone: 'amber',
    text: '36%–49%. Your BNPL and PTPTN payments are taking up a growing share of your income.',
    tips: [
      'Avoid taking on new BNPL or PTPTN debt for now.',
      'Focus on reducing your monthly debt payments.',
    ],
  },
  'High Risk': {
    label: 'High Risk',
    tone: 'rust',
    text: '50% and above. Your BNPL and PTPTN payments are taking a large share of your income.',
    tips: [
      'Avoid new BNPL or PTPTN debt.',
      'Focus on clearing your largest monthly payments first.',
      'Review your payment priority plan.',
    ],
  },
};

export default function Decision() {
  const router = useRouter();
  const [dti, setDti] = useState<DtiResult | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const user = getUser();
    if (!user) {
      router.replace('/login');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await apiGet<DtiResult>(`/api/dti?debtorID=${user.debtorID}`);
      setDti(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const dtiPct = dti?.dti ?? 0;
  const levelKey = dti?.level ?? 'Healthy';
  const level = LEVEL_META[levelKey] ?? LEVEL_META.Healthy;
  const tone = level.tone;
  const toneStyle = toneColors[tone];

  const f = Math.min(Math.max(dtiPct / 100, 0), 1);
  const endX = 110 - 90 * Math.cos(Math.PI * f);
  const endY = 110 - 90 * Math.sin(Math.PI * f);

  return (
    <AppScreen title="DTI ratio">
      {loading && !dti ? (
        <Card>
          <T style={styles.loading}>Loading your DTI…</T>
        </Card>
      ) : dti ? (
        <>
          <Card style={[styles.heroCard, { backgroundColor: toneStyle.bg, borderColor: toneStyle.fg }]}>
            <View style={styles.heroTop}>
              <View style={{ flex: 1 }}>
                <Eyebrow style={{ color: toneStyle.fg }}>Current DTI</Eyebrow>
                <T style={styles.heroSub}>Monthly debt compared with gross income</T>
              </View>
            </View>

            <View style={styles.gaugeWrap}>
              <Svg width={220} height={120} viewBox="0 0 220 120">
                <Path
                  d="M20 110 A90 90 0 0 1 200 110"
                  fill="none"
                  stroke="rgba(255,255,255,0.72)"
                  strokeWidth={16}
                  strokeLinecap="round"
                />
                <Path
                  d={`M20 110 A90 90 0 0 1 ${endX} ${endY}`}
                  fill="none"
                  stroke={toneStyle.fg}
                  strokeWidth={16}
                  strokeLinecap="round"
                />
              </Svg>
              <T serif style={[styles.gaugeNum, { color: toneStyle.fg }]}>
                {`${dtiPct}%`}
              </T>
            </View>

            <View style={styles.heroFooter}>
              <Pill tone={tone} style={{ backgroundColor: colors.white, alignSelf: 'center' }}>
                {level.label}
              </Pill>
            </View>

            <T style={styles.heroSummary}>
              You use {dtiPct}% of your gross monthly income for debt payments.
            </T>

            <View style={styles.bandGuide}>
              <View style={styles.bandRow}>
                <View style={[styles.band, { flex: 35, backgroundColor: colors.forest }]} />
                <View style={[styles.band, { flex: 15, backgroundColor: colors.amber }]} />
                <View style={[styles.band, { flex: 50, backgroundColor: colors.rust }]} />
              </View>
              <View style={styles.bandLabels}>
                <T style={styles.bandLabel}>Healthy ≤35%</T>
                <T style={styles.bandLabel}>Caution 36–49%</T>
                <T style={styles.bandLabel}>High risk ≥50%</T>
              </View>
            </View>
          </Card>

          <SectionTitle>What this means</SectionTitle>
          <Card style={styles.meaningCard}>
            <T style={styles.meaningTitle}>{level.label} DTI</T>
            <T style={styles.meaningText}>{level.text}</T>
            <View style={styles.tipList}>
              {level.tips.map((tip) => (
                <View key={tip} style={styles.tipRow}>
                  <View style={[styles.tipDot, { backgroundColor: toneStyle.fg }]} />
                  <T style={styles.tipText}>{tip}</T>
                </View>
              ))}
            </View>
          </Card>

          <View style={styles.noteWrap}>
            <Note icon="calculator-outline">
              Before taking on a new debt, check how it would change your DTI in the Affordability Calculator.
            </Note>
          </View>
        </>
      ) : null}

      {error !== '' && <T style={styles.error}>{error}</T>}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  loading: { fontSize: 13, color: colors.sage },
  error: { color: colors.rust, fontSize: 13, marginTop: 12 },
  heroCard: { paddingTop: 18 },
  heroTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  heroSub: { fontSize: 12, color: colors.inkSoft, marginTop: 4, lineHeight: 17 },
  gaugeWrap: {
    width: 220,
    height: 122,
    alignSelf: 'center',
    marginTop: 6,
  },
  gaugeNum: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 14,
    textAlign: 'center',
    fontSize: 40,
    fontWeight: '600',
    letterSpacing: -1,
  },
  heroFooter: {
    alignItems: 'flex-start',
    marginTop: 8,
  },
  heroSummary: {
    fontSize: 12,
    color: colors.inkSoft,
    lineHeight: 17,
    marginTop: 8,
  },
  bandGuide: { marginTop: 12 },
  bandRow: { flexDirection: 'row', gap: 2, height: 8 },
  band: { height: 8, borderRadius: 4 },
  bandLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 6,
    gap: 4,
  },
  bandLabel: { flexShrink: 1, fontSize: 9, fontWeight: '600', color: colors.inkSoft },
  meaningCard: { backgroundColor: colors.white },
  meaningTitle: { fontSize: 14, fontWeight: '700', color: colors.ink, marginBottom: 3 },
  meaningText: { fontSize: 12, color: colors.inkSoft, lineHeight: 18 },
  tipList: { gap: 7, marginTop: 12 },
  tipRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  tipDot: { width: 6, height: 6, borderRadius: 3, marginTop: 6 },
  tipText: { flex: 1, fontSize: 12, color: colors.inkSoft, lineHeight: 17 },
  noteWrap: { marginTop: 16 },
});
