/**
 * Add / edit debt form.
 * Add mode is blocked until the profile has income and expenses.
 * Edit mode only changes the fields allowed by the backend (reminder, notes, etc.).
 */
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { DateField, DayOfMonthField } from '../components/date-picker';
import { useSuccessToast } from '../components/success-toast';
import {
  AppScreen,
  Button,
  ConfirmDialog,
  Field,
  ListCard,
  Row,
  SectionTitle,
  SelectField,
  T,
} from '../components/mydebt-ui';
import { apiGet, apiPost, Debt } from '../constants/api';
import { colors, formatRM, radius } from '../constants/mydebt';
import { getUser } from '../constants/session';

type DebtPolicies = {
  ptptn: {
    annualRate: number;
    durationOptions: number[];
    freeOptionLabel?: string;
  };
  bnplProviders: {
    name: string;
    annualRate: number;
    durationOptions: number[];
    freeDurations?: number[];
    freeOptionLabel?: string;
  }[];
};

const DEBT_TYPES = ['PTPTN', 'BNPL'];
const BNPL_PROVIDERS = ['SPayLater', 'Atome', 'GrabPayLater'];
const STUDY_LEVELS = ['Diploma', 'Bachelor', 'Master', 'PhD'];
const FALLBACK_BNPL_DURATIONS = Array.from({ length: 48 }, (_, index) => index + 1);
const PTPTN_DURATIONS = Array.from({ length: 16 }, (_, index) => (index + 5) * 12);
const REMINDER_OPTIONS = ['3 days before', '7 days before', 'Custom'];
const CUSTOM_REMINDER_OPTIONS = Array.from(
  { length: 14 },
  (_, index) => `${index + 1} day${index === 0 ? '' : 's'} before`
);

function formatDurationLabel(months: number, debtType: string) {
  if (debtType === 'PTPTN') {
    const years = months / 12;
    return `${months} months (${years} ${years === 1 ? 'year' : 'years'})`;
  }
  return `${months} ${months === 1 ? 'month' : 'months'}`;
}

function customReminderLabel(days: number) {
  const value = Math.min(14, Math.max(1, Math.round(days) || 14));
  return `${value} day${value === 1 ? '' : 's'} before`;
}

function todayString() {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

// MySQL DATE values arrive as ISO strings; keep the local calendar day.
function toDateInput(value?: string | null) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 10);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

function round2(value: number) {
  return Math.round(value * 100) / 100;
}

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function parseDateInput(value: string) {
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return null;
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
    ? date
    : null;
}

function dateWithDay(year: number, month: number, day: number) {
  const lastDay = new Date(year, month + 1, 0).getDate();
  return new Date(year, month, Math.min(day, lastDay));
}

function firstPaymentDate(startDate: string, dueDay: number) {
  const start = parseDateInput(startDate);
  if (!start) return null;
  let due = dateWithDay(start.getFullYear(), start.getMonth(), dueDay);
  if (due < start) due = dateWithDay(start.getFullYear(), start.getMonth() + 1, dueDay);
  return due;
}

function formatLongDate(date: Date) {
  return `${date.getDate()} ${MONTHS_SHORT[date.getMonth()]} ${date.getFullYear()}`;
}

function ordinalSuffix(n: number) {
  const v = n % 100;
  const s = ['th', 'st', 'nd', 'rd'];
  return v >= 11 && v <= 13 ? 'th' : s[Math.min(v % 10, 3)];
}

function debtNumbersError(principal: number, monthly: number, months: number, annualRate: number) {
  const totalPaid = monthly * months;
  const expectedTotal = principal * (1 + (annualRate / 100) * (months / 12));
  const expectedMonthly = expectedTotal / months;

  if (totalPaid < principal) {
    return `The total of your monthly payments (${formatRM(totalPaid, 2)}) is less than the principal (${formatRM(principal, 2)}). Increase the monthly payment or the duration.`;
  }
  if (monthly < expectedMonthly * 0.8) {
    return `Monthly payment looks too low. For ${formatRM(principal, 2)} over ${months} months at ${annualRate}% p.a., it should be around ${formatRM(round2(expectedMonthly), 2)} per month.`;
  }
  if (monthly > expectedMonthly * 1.2) {
    return `Monthly payment looks too high. For ${formatRM(principal, 2)} over ${months} months at ${annualRate}% p.a., it should be around ${formatRM(round2(expectedMonthly), 2)} per month.`;
  }
  return null;
}

export default function DebtForm() {
  const router = useRouter();
  const showSuccess = useSuccessToast();
  const params = useLocalSearchParams();
  const rawId = params?.id;
  const debtId = Array.isArray(rawId) ? String(rawId[0]) : rawId ? String(rawId) : null;

  const [name, setName] = useState('');
  const [type, setType] = useState('BNPL');
  const [bnplType, setBnplType] = useState('SPayLater');
  const [principal, setPrincipal] = useState('');
  const [monthly, setMonthly] = useState('');
  const [dueDay, setDueDay] = useState(15);
  const [duration, setDuration] = useState('12');
  const [reminderOption, setReminderOption] = useState('3 days before');
  const [customReminder, setCustomReminder] = useState('14 days before');
  const [notes, setNotes] = useState('');
  const [startDate, setStartDate] = useState(todayString());
  const [institutionName, setInstitutionName] = useState('');
  const [studyLevel, setStudyLevel] = useState('Bachelor');
  const [studyEndDate, setStudyEndDate] = useState('');
  const [policies, setPolicies] = useState<DebtPolicies | null>(null);
  const [profileReady, setProfileReady] = useState(!!debtId);
  const [profilePromptVisible, setProfilePromptVisible] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const user = getUser();
    if (!user) {
      router.replace('/login');
      return;
    }

    apiGet<DebtPolicies>('/api/debt-policies')
      .then(setPolicies)
      .catch(() => {});

    if (!debtId) {
      apiPost<{ profile: { monthlyIncome: string | null; monthlyExpenses: string | null } }>(
        '/api/profile',
        { debtorID: user.debtorID }
      )
        .then(({ profile }) => {
          const ready = profile.monthlyIncome !== null && profile.monthlyExpenses !== null;
          setProfileReady(ready);
          setProfilePromptVisible(!ready);
        })
        .catch(() => {
          setProfileReady(false);
          setProfilePromptVisible(true);
        });
    }

    if (debtId) {
      apiGet<{ debt: Debt }>(`/api/debts/${debtId}?debtorID=${user.debtorID}`)
        .then(({ debt }) => {
          setName(debt.debtName);
          setType(debt.debtType);
          setBnplType(debt.bnplType ?? 'SPayLater');
          setPrincipal(String(Number(debt.principalAmount ?? 0)));
          setMonthly(String(Number(debt.monthlyInstallment ?? 0)));
          setDueDay(Number(debt.dueDate ?? 15));
          setDuration(String(debt.installmentDuration ?? 12));
          const reminderDays = Number(debt.reminderDaysBefore ?? 3);
          setReminderOption(reminderDays === 3 ? '3 days before' : reminderDays === 7 ? '7 days before' : 'Custom');
          if (reminderDays !== 3 && reminderDays !== 7) setCustomReminder(customReminderLabel(reminderDays));
          setNotes(debt.notes ?? '');
          setStartDate(toDateInput(debt.startDate) || todayString());
          setInstitutionName(debt.institutionName ?? '');
          setStudyLevel(debt.studyLevel ?? 'Bachelor');
          setStudyEndDate(toDateInput(debt.studyEndDate) || '');
        })
        .catch((e) => setError(e instanceof Error ? e.message : 'Something went wrong.'));
    }
  }, [debtId, router]);

  /** Installment durations are determined by the backend policy. */
  const durationOptions = useMemo(() => {
    if (!policies) {
      if (type === 'PTPTN') return PTPTN_DURATIONS;
      return FALLBACK_BNPL_DURATIONS;
    }
    if (type === 'PTPTN') return policies.ptptn.durationOptions;
    const provider = policies.bnplProviders.find((item) => item.name === bnplType);
    return provider?.durationOptions ?? FALLBACK_BNPL_DURATIONS;
  }, [policies, type, bnplType]);

  const durationLabels = useMemo(
    () => durationOptions.map((months) => formatDurationLabel(months, type)),
    [durationOptions, type]
  );

  const selectedDuration = useMemo(() => {
    if (!durationOptions.length) return duration;
    return durationOptions.includes(Number(duration))
      ? String(Number(duration))
      : String(durationOptions.includes(12) ? 12 : durationOptions[0]);
  }, [duration, durationOptions]);

  /** Rate comes from the backend policy; the form never lets the user type it. */
  const autoRate = useMemo(() => {
    if (!policies) return null;
    if (type === 'PTPTN') return policies.ptptn.annualRate;
    const provider = policies.bnplProviders.find((p) => p.name === bnplType);
    if (!provider) return null;
    if (provider.freeDurations?.includes(Number(selectedDuration))) return 0;
    return provider.annualRate;
  }, [policies, type, bnplType, selectedDuration]);

  const policyFreeOption = useMemo(() => {
    if (!policies) return '';
    if (type === 'PTPTN') return policies.ptptn.freeOptionLabel ?? '';
    return policies.bnplProviders.find((p) => p.name === bnplType)?.freeOptionLabel ?? '';
  }, [policies, type, bnplType]);

  const waiverDeadline = useMemo(() => {
    if (type !== 'PTPTN' || !studyEndDate) return null;
    const end = parseDateInput(studyEndDate);
    if (!end) return null;
    return formatLongDate(new Date(end.getFullYear(), end.getMonth() + 12, end.getDate()));
  }, [type, studyEndDate]);

  /** Estimated total/monthly payment for the summary card. */
  const expectedPayment = useMemo(() => {
    const principalValue = Number(principal);
    const months = Number(selectedDuration);
    if (!Number.isFinite(principalValue) || principalValue <= 0 || !Number.isFinite(months) || months < 1 || autoRate === null) {
      return null;
    }
    const total = principalValue * (1 + (autoRate / 100) * (months / 12));
    return { monthly: total / months, total };
  }, [principal, selectedDuration, autoRate]);

  /** First/final payment preview, including the skipped-month edge case. */
  const schedule = useMemo(() => {
    const months = Number(selectedDuration);
    if (!Number.isFinite(months) || months < 1 || dueDay < 1 || dueDay > 31) return null;
    const first = firstPaymentDate(startDate, dueDay);
    if (!first) return null;
    const final = dateWithDay(first.getFullYear(), first.getMonth() + months - 1, dueDay);
    return { first, final, skippedMonth: first.getMonth() !== parseDateInput(startDate)?.getMonth() };
  }, [startDate, selectedDuration, dueDay]);

  /** SDD method: updateDebt(). Edit mode only. */
  const updateDebt = async () => {
    const user = getUser();
    if (!user) {
      router.replace('/login');
      return;
    }
    if (!debtId) return;
      const editReminderDays =
        reminderOption === '3 days before'
          ? 3
          : reminderOption === '7 days before'
            ? 7
            : Number(customReminder.split(' ')[0]);
      const editPrincipal = Number(principal);
      const editDuration = Number(selectedDuration);
      if (!Number.isFinite(editPrincipal) || editPrincipal <= 0) {
        setError('Principal must be greater than 0.');
        return;
      }
      if (!Number.isInteger(editDuration) || editDuration < 1) {
        setError('Please choose the duration.');
        return;
      }
      if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) {
        setError('Due date must be between 1 and 31.');
        return;
      }
      if (!Number.isInteger(editReminderDays) || editReminderDays < 1 || editReminderDays > 14) {
        setError('Custom reminder must be between 1 and 14 days before the due date.');
        return;
      }
      if (type === 'PTPTN' && !institutionName.trim()) {
        setError('Please enter the institution name for PTPTN.');
        return;
      }

      setSaving(true);
      setError('');
      try {
        await apiPost<{ debt: Debt }>(`/api/debts/${debtId}`, {
          debtorID: user.debtorID,
          principalAmount: editPrincipal,
          dueDate: dueDay,
          installmentDuration: editDuration,
          reminderDaysBefore: editReminderDays,
          notes: notes.trim() || null,
          ...(type === 'PTPTN'
            ? { institutionName: institutionName.trim(), studyLevel }
            : {}),
        });
        showSuccess('Debt Successfully Updated');
        router.back();
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Something went wrong.');
      } finally {
        setSaving(false);
      }
  };

  /** SDD method: addDebt(). Add mode only. */
  const addDebt = async () => {
    const user = getUser();
    if (!user) {
      router.replace('/login');
      return;
    }
    if (!profileReady) {
      setProfilePromptVisible(true);
      return;
    }
    if (!name.trim()) {
      setError('Please enter a debt name.');
      return;
    }
    const principalNum = Number(principal);
    const monthlyNum =
      monthly.trim() === '' && expectedPayment
        ? round2(expectedPayment.monthly)
        : Number(monthly);
    const durationNum = Number(selectedDuration);
    const reminderDays =
      reminderOption === '3 days before'
        ? 3
        : reminderOption === '7 days before'
          ? 7
          : Number(customReminder.split(' ')[0]);

    if (!Number.isFinite(principalNum) || principalNum <= 0) {
      setError('Principal must be greater than 0.');
      return;
    }
    if (!Number.isFinite(monthlyNum) || monthlyNum <= 0) {
      setError('Monthly payment must be greater than 0.');
      return;
    }
    if (!Number.isInteger(durationNum) || durationNum < 1) {
      setError('Please choose the duration.');
      return;
    }
    if (!Number.isInteger(reminderDays) || reminderDays < 1 || reminderDays > 14) {
      setError('Custom reminder must be between 1 and 14 days before the due date.');
      return;
    }
    if (!schedule) {
      const message = 'Please choose a valid start date, due date and duration.';
      setError(message);
      Alert.alert('Check the dates', message);
      return;
    }
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const parsedStart = parseDateInput(startDate);
    if (!parsedStart) {
      setError('Please choose a valid start date.');
      return;
    }
    if (parsedStart > today) {
      setError('Start date cannot be tomorrow or in the future.');
      return;
    }
    if (schedule.final < today) {
      setError('This debt would already be fully paid based on its start date and duration. Adjust the start date or duration.');
      return;
    }
    if (autoRate !== null) {
      const numbersError = debtNumbersError(principalNum, monthlyNum, durationNum, autoRate);
      if (numbersError) {
        setError(numbersError);
        Alert.alert('Check your debt details', numbersError);
        return;
      }
    }
    if (type === 'PTPTN' && !institutionName.trim()) {
      setError('Please enter the institution name for PTPTN.');
      return;
    }
    if (type === 'PTPTN' && !studyEndDate) {
      setError('Please enter your PTPTN study end date.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const body = {
        debtorID: user.debtorID,
        debtName: name.trim(),
        debtType: type,
        bnplType: type === 'BNPL' ? bnplType : null,
        institutionName: type === 'PTPTN' ? institutionName.trim() : null,
        studyLevel: type === 'PTPTN' ? studyLevel : null,
        studyEndDate: type === 'PTPTN' ? studyEndDate : null,
        principalAmount: principalNum,
        monthlyInstallment: monthlyNum,
        startDate: startDate || todayString(),
        dueDate: dueDay,
        installmentDuration: durationNum,
        reminderDaysBefore: reminderDays,
        notes: notes.trim() || null,
      };
      await apiPost<{ debt: Debt }>('/api/debts', body);
      showSuccess('Debt Successfully Added');
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setSaving(false);
    }
  };

  const saveDebt = () => {
    if (debtId) {
      void updateDebt();
      return;
    }
    void addDebt();
  };

  const startDateObject = parseDateInput(startDate);
  const startDisplay = startDateObject ? formatLongDate(startDateObject) : startDate || '—';

  return (
    <AppScreen title={debtId ? 'Update debt' : 'Add debt'}>
      {debtId ? (
        <>
          <T style={{ fontSize: 13, color: colors.inkSoft, marginTop: 6, marginBottom: 18, lineHeight: 20 }}>
            You can update the principal amount, duration, due date, reminder, notes and PTPTN details. The type and start date are shown for reference only.
          </T>

          <SectionTitle first>Debt details</SectionTitle>
          <ListCard>
            <Row>
              <T style={styles.readLabel}>Debt name</T>
              <T mono style={styles.readValue}>{name}</T>
            </Row>
            <Row>
              <T style={styles.readLabel}>Type</T>
              <T mono style={styles.readValue}>
                {type === 'PTPTN' ? 'PTPTN' : `BNPL · ${bnplType}`}
              </T>
            </Row>
            <Row>
              <T style={styles.readLabel}>Monthly payment</T>
              <T mono style={styles.readValue}>{formatRM(Number(monthly || 0), 2)}</T>
            </Row>
            <Row>
              <T style={styles.readLabel}>Interest rate</T>
              <T mono style={styles.readValue}>{autoRate ?? 0}% p.a.</T>
            </Row>
            <Row>
              <T style={styles.readLabel}>Start date</T>
              <T mono style={styles.readValue}>{startDisplay}</T>
            </Row>
            {type === 'PTPTN' && (
              <Row>
                <T style={styles.readLabel}>Study end date</T>
                <T mono style={styles.readValue}>{studyEndDate || '—'}</T>
              </Row>
            )}
          </ListCard>

          <SectionTitle>Update details</SectionTitle>
          <Field
            label="Principal amount"
            placeholder="RM 0.00"
            value={principal}
            onChangeText={setPrincipal}
            keyboardType="decimal-pad"
          />

          <SelectField
            label={type === 'PTPTN' ? 'Installment duration (months / years)' : 'Installment duration (months)'}
            options={durationLabels}
            value={formatDurationLabel(Number(selectedDuration), type)}
            onChange={(label) => {
              const months = Number(label.split(' ')[0]);
              if (Number.isInteger(months)) setDuration(String(months));
            }}
          />
          <T style={styles.reminderHint}>
            Changing the principal or duration recalculates the monthly payment.
          </T>

          <DayOfMonthField label="Due date (day of month)" value={dueDay} onChange={setDueDay} />

          <SelectField
            label="Reminder"
            options={REMINDER_OPTIONS}
            value={reminderOption}
            onChange={setReminderOption}
          />
          {reminderOption === 'Custom' && (
            <>
              <SelectField
                label="Custom reminder"
                options={CUSTOM_REMINDER_OPTIONS}
                value={customReminder}
                onChange={setCustomReminder}
              />
              <T style={styles.reminderHint}>Maximum 14 days before the due date.</T>
            </>
          )}

          <Field
            label="Notes (optional)"
            placeholder="Anything worth remembering"
            value={notes}
            onChangeText={setNotes}
          />

          {type === 'PTPTN' && (
            <>
              <Field
                label="Institution name"
                placeholder="e.g. Universiti Malaya"
                value={institutionName}
                onChangeText={setInstitutionName}
              />
              <SelectField label="Study level" options={STUDY_LEVELS} value={studyLevel} onChange={setStudyLevel} />
            </>
          )}

          {error !== '' && (
            <T style={{ color: colors.rust, fontSize: 13, lineHeight: 18, marginTop: 6 }}>{error}</T>
          )}

          <Button label={saving ? 'Saving…' : 'Save Changes'} style={{ marginTop: 8 }} onPress={saveDebt} />
        </>
      ) : (
        <>
      <SectionTitle first>Debt details</SectionTitle>
      <T style={{ fontSize: 13, color: colors.inkSoft, marginTop: 6, marginBottom: 16, lineHeight: 20 }}>
        Give the debt a clear name, then choose whether it is PTPTN or BNPL.
      </T>

      <Field
        label="Debt name"
        placeholder="e.g. Maybank Credit Card"
        value={name}
        onChangeText={setName}
      />
      <T style={{ fontSize: 12, color: colors.sage, marginTop: -8, marginBottom: 14 }}>
        Each debt name must be unique.
      </T>

      <SelectField label="Debt type" options={DEBT_TYPES} value={type} onChange={setType} />
      {type === 'BNPL' && (
        <SelectField label="BNPL provider" options={BNPL_PROVIDERS} value={bnplType} onChange={setBnplType} />
      )}
      {type === 'PTPTN' && (
        <>
          <Field
            label="Institution name"
            placeholder="e.g. Universiti Malaya"
            value={institutionName}
            onChangeText={setInstitutionName}
          />
          <SelectField label="Study level" options={STUDY_LEVELS} value={studyLevel} onChange={setStudyLevel} />
          <DateField
            label="Study end date"
            value={studyEndDate}
            onChange={setStudyEndDate}
            maxDate={new Date()}
          />
          <T style={styles.reminderHint}>
            Used to check the 12-month full ujrah waiver window.
          </T>
        </>
      )}

      <SectionTitle>Installment details</SectionTitle>
      <Field
        label="Principal amount"
        placeholder="RM 0.00"
        value={principal}
        onChangeText={setPrincipal}
        keyboardType="decimal-pad"
      />

      <SelectField
        label={type === 'PTPTN' ? 'Installment duration (months / years)' : 'Installment duration (months)'}
        options={durationLabels}
        value={formatDurationLabel(Number(selectedDuration), type)}
        onChange={(label) => {
          const months = Number(label.split(' ')[0]);
          if (Number.isInteger(months)) setDuration(String(months));
        }}
      />
      <T style={styles.reminderHint}>
        The available durations follow the selected debt type and provider.
      </T>

      <Field
        label="Monthly payment (optional)"
        placeholder="Leave blank to use the suggested amount"
        value={monthly}
        onChangeText={setMonthly}
        keyboardType="decimal-pad"
      />
      <T style={styles.reminderHint}>
        Leave this blank and MyDebt will use the suggested monthly payment.
      </T>

      <View style={styles.summaryCard}>
        <T style={styles.scheduleTitle}>Payment summary</T>
        <Row>
          <T style={styles.summaryLabel}>Installment duration</T>
          <T mono style={styles.summaryValue}>{formatDurationLabel(Number(selectedDuration), type)}</T>
        </Row>
        <Row>
          <T style={styles.summaryLabel}>Rate applied by system</T>
          <T mono style={styles.summaryValue}>{autoRate === null ? 'Loading…' : `${autoRate}% p.a.`}</T>
        </Row>
        <Row>
          <T style={styles.summaryLabel}>Suggested monthly payment</T>
          <T mono style={styles.summaryValue}>
            {expectedPayment ? formatRM(round2(expectedPayment.monthly), 2) : '—'}
          </T>
        </Row>
        {monthly.trim() !== '' && (
          <Row>
            <T style={styles.summaryLabel}>Your monthly payment</T>
            <T mono style={styles.summaryValue}>{formatRM(Number(monthly) || 0, 2)}</T>
          </Row>
        )}
        <Row>
          <T style={styles.summaryLabel}>Estimated total payment</T>
          <T mono style={styles.summaryValue}>
            {expectedPayment ? formatRM(round2(expectedPayment.total), 2) : '—'}
          </T>
        </Row>
        {policyFreeOption !== '' && (
          <T style={styles.freeOption}>
            Free option: {policyFreeOption}
            {type === 'PTPTN' && waiverDeadline ? ` (waiver deadline ${waiverDeadline})` : ''}
          </T>
        )}
      </View>

      <SectionTitle>Payment schedule</SectionTitle>
      <DateField label="Start date" value={startDate} onChange={setStartDate} maxDate={new Date()} />
      <T style={styles.reminderHint}>
        Start date can be today or earlier. Instalments already due are deducted from the remaining balance.
      </T>
      <DayOfMonthField label="Due date (day of month)" value={dueDay} onChange={setDueDay} />

      {schedule && (
        <View style={styles.scheduleCard}>
          <T style={styles.scheduleTitle}>Schedule preview</T>
          <T style={styles.scheduleText}>
            First payment: {formatLongDate(schedule.first)} · Final payment: {formatLongDate(schedule.final)}
          </T>
          <T style={styles.scheduleNote}>
            Due on the {dueDay}
            {ordinalSuffix(dueDay)} of each month. In shorter months it falls on the last day.
            {schedule.skippedMonth ? ' The first payment moves to next month because that day has already passed.' : ''}
          </T>
        </View>
      )}

      <SectionTitle>Reminder and notes</SectionTitle>
      <SelectField
        label="Reminder"
        options={REMINDER_OPTIONS}
        value={reminderOption}
        onChange={setReminderOption}
      />
      {reminderOption === 'Custom' && (
        <>
          <SelectField
            label="Custom reminder"
            options={CUSTOM_REMINDER_OPTIONS}
            value={customReminder}
            onChange={setCustomReminder}
          />
          <T style={styles.reminderHint}>Maximum 14 days before the due date.</T>
        </>
      )}

      <Field label="Notes (optional)" placeholder="Anything worth remembering" value={notes} onChangeText={setNotes} />

      {error !== '' && <T style={{ color: colors.rust, fontSize: 13, lineHeight: 18, marginTop: 6 }}>{error}</T>}

      <Button label={saving ? 'Saving…' : 'Save'} style={{ marginTop: 8 }} onPress={saveDebt} />
        </>
      )}

      <ConfirmDialog
        visible={profilePromptVisible}
        title="Complete your profile first"
        message="Add your monthly income and monthly expenses before creating a debt. This lets MyDebt calculate your DTI and affordability."
        onClose={() => setProfilePromptVisible(false)}
        horizontal
        dismissible={false}
        actions={[
          {
            label: 'Cancel',
            variant: 'ghost',
            onPress: () => {
              setProfilePromptVisible(false);
              if (router.canGoBack()) {
                router.back();
              } else {
                router.replace('/home');
              }
            },
          },
          {
            label: 'Update profile',
            onPress: () => {
              setProfilePromptVisible(false);
              router.replace('/edit-profile?onboarding=1');
            },
          },
        ]}
      />
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  freeOption: { fontSize: 12, color: colors.inkSoft, lineHeight: 17, marginTop: 6 },
  reminderHint: { fontSize: 11, color: colors.sage, lineHeight: 16, marginTop: -6, marginBottom: 14 },
  readLabel: { flex: 1, fontSize: 13, color: colors.inkSoft },
  readValue: { fontSize: 13, fontWeight: '600', color: colors.ink },
  summaryCard: {
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.base,
    padding: 12,
    marginTop: 4,
    marginBottom: 16,
    gap: 7,
  },
  summaryLabel: { flex: 1, fontSize: 12, color: colors.inkSoft },
  summaryValue: { fontSize: 12, fontWeight: '700', color: colors.ink, textAlign: 'right' },
  scheduleCard: {
    backgroundColor: colors.forestPale,
    borderRadius: radius.base,
    padding: 12,
    marginBottom: 16,
  },
  scheduleTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.forest,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  scheduleText: { fontSize: 12, color: colors.ink, fontWeight: '600', lineHeight: 18 },
  scheduleNote: { fontSize: 11, color: colors.sage, lineHeight: 16, marginTop: 4 },
});
