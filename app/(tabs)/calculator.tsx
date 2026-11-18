/**
 * Affordability calculator.
 * Estimates a new debt's monthly payment and shows the resulting DTI.
 * Verdict depends only on DTI bands (Healthy / Caution / High Risk).
 */
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, View } from 'react-native';

import { AppScreen, Button, Card, Eyebrow, Field, SectionTitle, SelectField, T } from '../../components/mydebt-ui';
import { DateField } from '../../components/date-picker';
import { apiGet } from '../../constants/api';
import { colors, dtiColor, dtiLevelFromValue, formatRM, radius } from '../../constants/mydebt';
import { getUser } from '../../constants/session';

type DebtPolicies = {
  ptptn: { annualRate: number; durationOptions: number[]; freeOptionLabel?: string };
  bnplProviders: {
    name: string;
    annualRate: number;
    durationOptions: number[];
    freeDurations?: number[];
    freeOptionLabel?: string;
  }[];
};

type CalculatorResult = {
  verdict: string;
  tone: string;
  currentDti: number;
  newDti: number;
  monthlyIncome: number;
  monthlyExpenses: number;
  paidThisMonth: number;
  incomeAfterExpenses: number;
  afterDebtPayments: number;
  disposable: number;
  currentMonthlyDebt: number;
  newMonthlyPayment: number;
  /** currentMonthlyDebt + newMonthlyPayment, supplied by the backend. */
  newTotalMonthlyDebt: number;
  available: number;
  left: number;
  suggestedWaitMonths: number | null;
  manageableWaitMonths: number | null;
  suggestedDate: string | null;
  studyEndDate?: string | null;
  waiverDeadline?: string | null;
  waiverEligible?: boolean;
  timingAdvice?: string | null;
  firstClearDebtName: string | null;
  firstClearDate: string | null;
};

const BNPL_PROVIDERS = ['SPayLater', 'Atome', 'GrabPayLater'];
const FALLBACK_BNPL_DURATIONS = Array.from({ length: 48 }, (_, index) => index + 1);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatMonth(value: string | null) {
  if (!value) return '—';
  const [year, month] = value.split('-').map(Number);
  return `${MONTHS[month - 1]} ${year}`;
}

function parseAmount(value: string) {
  return Number(value.replace(/,/g, '').trim());
}

function buildTimingText(result: CalculatorResult) {
  if (result.tone === 'ok') return '';

  const debtName = result.firstClearDebtName;
  const clearDate = result.firstClearDate ? formatMonth(result.firstClearDate) : null;
  const suggestedDate = result.suggestedDate ? formatMonth(result.suggestedDate) : null;

  if (debtName && clearDate && suggestedDate) {
    if (result.suggestedDate === result.firstClearDate) {
      return `Your ${debtName} is nearly paid off and is expected to clear by ${clearDate}. That is a good time to take on this new debt.`;
    }
    return `Your ${debtName} is nearly paid off and is expected to clear by ${clearDate}. Consider waiting until ${suggestedDate} for a healthier DTI.`;
  }
  if (debtName && clearDate) {
    return `Your ${debtName} is nearly paid off and is expected to clear by ${clearDate}. Focus on clearing it before taking on this new debt.`;
  }
  if (debtName && suggestedDate) {
    return `Your ${debtName} is nearly paid off. Consider waiting until ${suggestedDate} for a healthier DTI.`;
  }
  if (suggestedDate) {
    return `Consider waiting until ${suggestedDate} for a healthier DTI.`;
  }
  if (debtName) {
    return `Your ${debtName} is nearly paid off, but this debt would still keep your DTI too high. Focus on reducing your current debts first.`;
  }
  return 'This debt would keep your DTI too high. Focus on reducing your current debts first.';
}

export default function Calculator() {
  const router = useRouter();
  const [policies, setPolicies] = useState<DebtPolicies | null>(null);
  const [debtType, setDebtType] = useState('BNPL');
  const [bnplProvider, setBnplProvider] = useState('SPayLater');
  const [principal, setPrincipal] = useState('');
  const [duration, setDuration] = useState('12');
  const [studyEndDate, setStudyEndDate] = useState('');
  const [result, setResult] = useState<CalculatorResult | null>(null);
  const [checkedInputs, setCheckedInputs] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const resultRef = useRef<CalculatorResult | null>(null);
  const runCheckRef = useRef<() => void>(() => {});

  useEffect(() => {
    apiGet<DebtPolicies>('/api/debt-policies')
      .then(setPolicies)
      .catch(() => setError('Could not load the debt rates. Please try again.'));
  }, []);

  const inputKey = `${debtType}|${bnplProvider}|${parseAmount(principal)}|${duration}|${studyEndDate}`;

  const durationOptions = useMemo(() => {
    if (!policies) return FALLBACK_BNPL_DURATIONS;
    if (debtType === 'PTPTN') return policies.ptptn.durationOptions;
    return policies.bnplProviders.find((p) => p.name === bnplProvider)?.durationOptions ?? FALLBACK_BNPL_DURATIONS;
  }, [policies, debtType, bnplProvider]);

  const durationLabels = useMemo(
    () => durationOptions.map((months) => (debtType === 'PTPTN'
      ? `${months} months (${months / 12} ${months / 12 === 1 ? 'year' : 'years'})`
      : `${months} ${months === 1 ? 'month' : 'months'}`)),
    [durationOptions, debtType]
  );

  useEffect(() => {
    if (!durationOptions.length) return;
    if (!durationOptions.includes(Number(duration))) {
      setDuration(String(durationOptions.includes(12) ? 12 : durationOptions[0]));
    }
  }, [durationOptions, duration]);

  const autoRate = useMemo(() => {
    if (!policies) return null;
    if (debtType === 'PTPTN') return policies.ptptn.annualRate;
    const provider = policies.bnplProviders.find((p) => p.name === bnplProvider);
    if (!provider) return null;
    if (provider.freeDurations?.includes(Number(duration))) return 0;
    return provider.annualRate;
  }, [policies, debtType, bnplProvider, duration]);

  const freeOptionLabel = useMemo(() => {
    if (!policies) return '';
    if (debtType === 'PTPTN') return policies.ptptn.freeOptionLabel ?? '';
    return policies.bnplProviders.find((p) => p.name === bnplProvider)?.freeOptionLabel ?? '';
  }, [policies, debtType, bnplProvider]);

  const estimated = useMemo(() => {
    const value = parseAmount(principal);
    const months = Number(duration);
    if (!Number.isFinite(value) || value <= 0 || !Number.isFinite(months) || months < 1 || autoRate === null) {
      return null;
    }
    const total = value * (1 + (autoRate / 100) * (months / 12));
    return { principal: value, monthly: total / months, interest: total - value, total };
  }, [principal, duration, autoRate]);

  const runCheck = useCallback(async (keepResult: boolean) => {
    const user = getUser();
    if (!user) {
      router.replace('/login');
      return;
    }
    const value = parseAmount(principal);
    const months = Number(duration);
    if (!Number.isFinite(value) || value <= 0) {
      setError('Principal must be greater than 0.');
      return;
    }
    if (!Number.isInteger(months) || months < 1) {
      setError('Please choose the duration.');
      return;
    }
    if (debtType === 'PTPTN' && !studyEndDate) {
      setError('Please enter your PTPTN study end date.');
      return;
    }

    Keyboard.dismiss();
    if (!keepResult) {
      setResult(null);
      setCheckedInputs(null);
    }
    setChecking(true);
    setError('');
    try {
      const query = [
        `debtorID=${user.debtorID}`,
        `debtType=${encodeURIComponent(debtType)}`,
        `bnplType=${encodeURIComponent(debtType === 'BNPL' ? bnplProvider : '')}`,
        `principalAmount=${encodeURIComponent(String(value))}`,
        `installmentDuration=${months}`,
        ...(debtType === 'PTPTN' ? [`studyEndDate=${encodeURIComponent(studyEndDate)}`] : []),
      ].join('&');
      const res = await apiGet<CalculatorResult>(`/api/calculator?${query}`);
      setResult(res);
      setCheckedInputs(inputKey);
    } catch (e) {
      if (keepResult) {
        setResult(null);
        setCheckedInputs(null);
      }
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setChecking(false);
    }
  }, [bnplProvider, debtType, duration, inputKey, principal, router, studyEndDate]);

  useEffect(() => {
    resultRef.current = result;
  }, [result]);

  useEffect(() => {
    runCheckRef.current = () => {
      void runCheck(true);
    };
  }, [runCheck]);

  useFocusEffect(
    useCallback(() => {
      if (resultRef.current) {
        runCheckRef.current();
      }
    }, [])
  );

  const verdictColor =
    result?.tone === 'bad' ? colors.rust : result?.tone === 'warn' ? colors.amberText : colors.forest;

  const verdictIcon: keyof typeof Ionicons.glyphMap =
    result?.tone === 'bad' ? 'close' : result?.tone === 'warn' ? 'alert-circle' : 'checkmark';

  const currentDtiColor = result ? dtiColor(dtiLevelFromValue(result.currentDti)) : colors.forest;

  const resultCardStyle = {
    backgroundColor:
      result?.tone === 'bad'
        ? colors.rustPale
        : result?.tone === 'warn'
          ? colors.amberPale
          : colors.forestPale,
    borderColor: verdictColor,
  };

  const timingText = result ? buildTimingText(result) : '';

  return (
    <AppScreen title="Affordability Calculator" back={false}>
      <View style={styles.introCard}>
        <View style={styles.introIcon}>
          <Ionicons name="calculator-outline" size={20} color={colors.ink} />
        </View>
        <View style={{ flex: 1 }}>
          <T style={styles.introTitle}>Plan before you borrow</T>
          <T style={styles.intro}>
            See how a new debt would affect your debt-to-income ratio before you commit.
          </T>
        </View>
      </View>

      <SectionTitle>Plan a new debt</SectionTitle>

      <Card style={styles.formCard}>
        <View style={styles.stepHeader}>
          <View style={styles.stepBadge}>
            <T style={styles.stepNumber}>1</T>
          </View>
          <View style={{ flex: 1 }}>
            <T style={styles.stepTitle}>Choose the debt type</T>
            <T style={styles.stepHint}>This controls the rate and available durations.</T>
          </View>
        </View>

        <View style={styles.chipWrap}>
          <Pressable
            onPress={() => setDebtType('PTPTN')}
            accessibilityRole="button"
            accessibilityState={{ selected: debtType === 'PTPTN' }}
            style={[styles.chip, styles.typeChip, debtType === 'PTPTN' && styles.chipActive]}>
            <Ionicons
              name="school-outline"
              size={14}
              color={debtType === 'PTPTN' ? colors.white : colors.forest}
            />
            <T style={[styles.chipText, debtType === 'PTPTN' && styles.chipTextActive]}>PTPTN</T>
          </Pressable>

          <Pressable
            onPress={() => setDebtType('BNPL')}
            accessibilityRole="button"
            accessibilityState={{ selected: debtType === 'BNPL' }}
            style={[styles.chip, styles.typeChip, debtType === 'BNPL' && styles.chipActive]}>
            <Ionicons
              name="bag-handle-outline"
              size={14}
              color={debtType === 'BNPL' ? colors.white : colors.forest}
            />
            <T style={[styles.chipText, debtType === 'BNPL' && styles.chipTextActive]}>BNPL</T>
          </Pressable>
        </View>

        {debtType === 'BNPL' && (
          <View style={{ marginTop: 16 }}>
            <T style={styles.inputLabel}>BNPL provider</T>
            <View style={styles.chipWrap}>
              {BNPL_PROVIDERS.map((provider) => {
                const active = bnplProvider === provider;
                return (
                  <Pressable
                    key={provider}
                    onPress={() => setBnplProvider(provider)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={[styles.chip, active && styles.chipActive]}>
                    <T style={[styles.chipText, active && styles.chipTextActive]}>{provider}</T>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        <View style={styles.stepDivider} />

        <View style={styles.stepHeader}>
          <View style={styles.stepBadge}>
            <T style={styles.stepNumber}>2</T>
          </View>
          <View style={{ flex: 1 }}>
            <T style={styles.stepTitle}>Enter the loan details</T>
            <T style={styles.stepHint}>The system applies the provider's rate automatically.</T>
          </View>
        </View>

        <Field
          label="Principal amount (RM)"
          placeholder="3,000"
          value={principal}
          onChangeText={setPrincipal}
          keyboardType="decimal-pad"
        />
        <T style={styles.fieldHelp}>Enter the full amount before interest.</T>

        <SelectField
          label={debtType === 'PTPTN' ? 'Installment duration (months / years)' : 'Installment duration (months)'}
          options={durationLabels}
          value={debtType === 'PTPTN'
            ? `${Number(duration)} months (${Number(duration) / 12} ${Number(duration) / 12 === 1 ? 'year' : 'years'})`
            : `${Number(duration)} ${Number(duration) === 1 ? 'month' : 'months'}`}
          onChange={(label) => {
            const months = Number(label.split(' ')[0]);
            if (Number.isInteger(months)) setDuration(String(months));
          }}
        />
        <T style={styles.fieldHelp}>
          A longer tenure lowers the monthly payment but increases the total interest.
        </T>

        {debtType === 'PTPTN' && (
          <View style={styles.studyBox}>
            <DateField
              label="Study end date"
              value={studyEndDate}
              onChange={setStudyEndDate}
              minDate={new Date()}
            />
            <T style={styles.studyHint}>
              Choose today or a future date. MyDebt checks the 12-month ujrah waiver
              window and suggests better timing from this date.
            </T>
          </View>
        )}

        <View style={styles.rateNote}>
          <View style={styles.rateIcon}>
            <Ionicons name="lock-closed-outline" size={13} color={colors.forest} />
          </View>
          <T style={styles.rateHint}>
            Rate set by the system: {autoRate === null ? 'loading…' : `${autoRate}% p.a.`}
          </T>
        </View>
        {freeOptionLabel !== '' && (
          <View style={styles.freeOptionBox}>
            <Ionicons name="gift-outline" size={15} color={colors.forest} />
            <T style={styles.freeOptionText}>{freeOptionLabel}</T>
          </View>
        )}
      </Card>

      {estimated ? (
        <Card style={styles.estimateCard}>
          <View style={styles.estimateRow}>
            <View style={{ flex: 1 }}>
              <Eyebrow style={{ color: colors.forest }}>Estimated monthly payment</Eyebrow>
              <T serif style={styles.estimatedValue}>
                {formatRM(estimated.monthly, 2)}
              </T>
            </View>
            <View style={styles.estimateIcon}>
              <Ionicons name="wallet-outline" size={19} color={colors.ink} />
            </View>
          </View>
          <T style={styles.estimatedMeta}>
            Principal {formatRM(estimated.principal, 2)} + interest {formatRM(estimated.interest, 2)} ={' '}
            {formatRM(estimated.total, 2)}
          </T>
        </Card>
      ) : (
        <T style={styles.emptyEstimate}>
          Enter the principal amount and duration to see your estimated monthly payment.
        </T>
      )}

      <T style={styles.checkHint}>
        We compare this new payment with your saved income and current debts.
      </T>

      <Button
        label={checking ? 'Checking…' : 'Check affordability'}
        onPress={() => void runCheck(false)}
        disabled={checking || autoRate === null}
      />

      {error !== '' && <T style={styles.error}>{error}</T>}

      {error === '' && result && checkedInputs !== inputKey && (
        <T style={styles.staleHint}>Details changed. Check again to refresh your result.</T>
      )}

      {result && checkedInputs === inputKey && (
        <Card style={[styles.resultCard, resultCardStyle]}>
          <View style={styles.verdictRow}>
            <View style={[styles.verdictIcon, { backgroundColor: verdictColor }]}>
              <Ionicons name={verdictIcon} size={19} color={colors.white} />
            </View>
            <View style={{ flex: 1 }}>
              <Eyebrow style={{ color: colors.inkSoft }}>Affordability check</Eyebrow>
              <T serif style={[styles.verdict, { color: verdictColor }]}>
                {result.verdict}
              </T>
            </View>
          </View>

          <View style={styles.dtiCompare}>
            <View style={styles.dtiPair}>
              <View style={styles.dtiBlock}>
                <T style={styles.dtiLabel}>Current DTI</T>
                <T mono style={styles.dtiValue}>
                  {result.currentDti}%
                </T>
                <View style={styles.dtiBarTrack}>
                  <View
                    style={[
                      styles.dtiBarFill,
                      {
                        width: `${Math.min(100, Math.max(0, result.currentDti))}%`,
                        backgroundColor: currentDtiColor,
                      },
                    ]}
                  />
                </View>
              </View>

              <Ionicons name="arrow-forward" size={18} color={colors.sage} />

              <View style={styles.dtiBlock}>
                <T style={styles.dtiLabel}>With this debt</T>
                <T mono style={[styles.dtiValue, { color: verdictColor }]}>
                  {result.newDti}%
                </T>
                <View style={styles.dtiBarTrack}>
                  <View
                    style={[
                      styles.dtiBarFill,
                      {
                        width: `${Math.min(100, Math.max(0, result.newDti))}%`,
                        backgroundColor: verdictColor,
                      },
                    ]}
                  />
                </View>
              </View>
            </View>
            <T style={styles.dtiHint}>Healthy ≤35% · Caution 36–49% · High risk ≥50%</T>
          </View>

          <View style={styles.detailRows}>
            <View style={styles.detailRow}>
              <T style={styles.detailLabel}>Gross monthly income</T>
              <T mono style={styles.detailValue}>{formatRM(result.monthlyIncome, 2)}</T>
            </View>
            <View style={styles.detailRow}>
              <T style={styles.detailLabel}>Total monthly debt</T>
              <T mono style={styles.detailValue}>{formatRM(result.currentMonthlyDebt, 2)}</T>
            </View>
            <View style={styles.detailRow}>
              <T style={styles.detailLabel}>New monthly payment</T>
              <T mono style={styles.detailValue}>{formatRM(result.newMonthlyPayment, 2)}</T>
            </View>
            <View style={styles.detailRow}>
              <T style={styles.detailLabel}>Total monthly debt with new debt</T>
              <T mono style={[styles.detailValue, { color: colors.forest }]}>
                {formatRM(
                  result.newTotalMonthlyDebt ??
                    result.currentMonthlyDebt + result.newMonthlyPayment,
                  2
                )}
              </T>
            </View>
          </View>

          {result.tone !== 'ok' && timingText !== '' && (
            <View style={styles.timingBox}>
              <View style={styles.timingIcon}>
                <Ionicons name="calendar-outline" size={16} color={colors.forest} />
              </View>
              <View style={{ flex: 1 }}>
                <T style={styles.timingTitle}>Suggested timing</T>
                <T style={styles.timingText}>{timingText}</T>
              </View>
            </View>
          )}

          {result.timingAdvice && (
            <View style={styles.timingBox}>
              <View style={styles.timingIcon}>
                <Ionicons name="school-outline" size={16} color={colors.forest} />
              </View>
              <View style={{ flex: 1 }}>
                <T style={styles.timingTitle}>PTPTN ujrah waiver</T>
                <T style={styles.timingText}>{result.timingAdvice}</T>
              </View>
            </View>
          )}
        </Card>
      )}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  introCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.lavenderPale,
    borderRadius: 24,
    padding: 14,
    marginTop: 4,
  },
  introIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  introTitle: { fontSize: 15, fontWeight: '700', color: colors.ink },
  intro: { fontSize: 12, color: colors.inkSoft, lineHeight: 17, marginTop: 2 },
  inputLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.inkSoft,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 7,
  },
  typeChip: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  formCard: { padding: 16, marginBottom: 16 },
  stepHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  stepBadge: {
    width: 27,
    height: 27,
    borderRadius: 14,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumber: { fontSize: 12, fontWeight: '700', color: colors.ink },
  stepTitle: { fontSize: 13, fontWeight: '700', color: colors.ink },
  stepHint: { fontSize: 11, color: colors.sage, marginTop: 2, lineHeight: 16 },
  stepDivider: { height: 1, backgroundColor: colors.line, marginVertical: 18 },
  fieldHelp: { fontSize: 11, color: colors.sage, lineHeight: 16, marginTop: -8, marginBottom: 14 },
  studyBox: {
    backgroundColor: colors.lavenderPale,
    borderRadius: radius.base,
    paddingHorizontal: 12,
    paddingTop: 12,
    marginTop: 2,
  },
  studyHint: { fontSize: 11, color: colors.inkSoft, lineHeight: 16, marginTop: -6, paddingBottom: 12 },
  freeOptionBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: colors.forestPale,
    borderRadius: radius.base,
    padding: 10,
    marginTop: 10,
  },
  freeOptionText: { flex: 1, fontSize: 11, color: colors.forest, lineHeight: 16, fontWeight: '600' },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
  },
  chipActive: { backgroundColor: colors.forest, borderColor: colors.forest },
  chipText: { fontSize: 11, fontWeight: '600', color: colors.inkSoft },
  chipTextActive: { color: colors.white },
  rateNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.forestPale,
    borderRadius: radius.base,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginTop: 16,
    marginBottom: 10,
  },
  rateIcon: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rateHint: { flex: 1, fontSize: 11, fontWeight: '600', color: colors.forest },
  estimateCard: {
    backgroundColor: colors.lime,
    borderColor: colors.lime,
    marginTop: 16,
    marginBottom: 14,
  },
  estimateRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  estimateIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  estimatedValue: { fontSize: 28, fontWeight: '600', marginTop: 4, color: colors.ink },
  estimatedMeta: { fontSize: 11, color: 'rgba(48,78,33,0.72)', marginTop: 4, lineHeight: 17 },
  emptyEstimate: {
    fontSize: 12,
    color: colors.inkSoft,
    lineHeight: 18,
    textAlign: 'center',
    marginTop: 14,
    marginBottom: 4,
  },
  checkHint: {
    fontSize: 11,
    color: colors.sage,
    lineHeight: 16,
    textAlign: 'center',
    marginBottom: 10,
  },
  error: { color: colors.rust, fontSize: 13, marginTop: 12 },
  staleHint: { fontSize: 11, color: colors.inkSoft, textAlign: 'center', marginTop: 12 },
  resultCard: { marginTop: 18 },
  verdictRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  verdictIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  verdict: { fontSize: 24, fontWeight: '600', marginTop: 3 },
  dtiCompare: { backgroundColor: colors.white, borderRadius: radius.base, padding: 12, marginBottom: 16 },
  dtiPair: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dtiBlock: { flex: 1, alignItems: 'center' },
  dtiLabel: { fontSize: 10, color: colors.inkSoft, textTransform: 'uppercase', letterSpacing: 0.5 },
  dtiValue: { fontSize: 22, fontWeight: '700', color: colors.ink, marginTop: 3 },
  dtiBarTrack: {
    width: '100%',
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.paperDim,
    overflow: 'hidden',
    marginTop: 8,
  },
  dtiBarFill: { height: '100%', borderRadius: 3 },
  dtiHint: { fontSize: 10, color: colors.inkSoft, textAlign: 'center', marginTop: 10 },
  detailRows: { borderTopWidth: 1, borderTopColor: colors.inkSoft },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: colors.inkSoft,
  },
  detailLabel: { flex: 1, fontSize: 13, color: colors.inkSoft },
  detailValue: { fontSize: 13, fontWeight: '600' },
  timingBox: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: colors.forestPale,
    borderRadius: radius.base,
    padding: 12,
    marginTop: 16,
  },
  timingIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timingTitle: { fontSize: 11, fontWeight: '700', color: colors.forest, marginBottom: 3 },
  timingText: { fontSize: 12, color: colors.inkSoft, lineHeight: 18 },
});
