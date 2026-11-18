/**
 * Reports screen.
 * Shows debt snapshots, cleared totals and an interactive payment-activity graph.
 * DTI is intentionally not shown here.
 */
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Line, Path, Stop } from 'react-native-svg';

import {
  AppScreen,
  Button,
  Card,
  DebtIcon,
  Eyebrow,
  ProgressBar,
  SectionTitle,
  T,
} from '../../components/mydebt-ui';
import { apiGet, Debt, ReportResult } from '../../constants/api';
import { colors, formatRM, radius } from '../../constants/mydebt';
import { getUser } from '../../constants/session';

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const GRAPH_HEIGHT = 132;
const GRAPH_PLOT_TOP = 16;
const GRAPH_PLOT_BOTTOM = 112;

type ChartBar = { label: string; fullLabel: string; amount: number };
type ChartMode = 'monthly' | 'yearly';

type PayoffProjection = {
  months: number;
  label: string;
  nearlyName: string | null;
  nearlyDebtType: string | null;
  nearlyLabel: string | null;
  nearlyMonths: number;
};

function dateForMonthIndex(monthIndex: number, dueDay: number) {
  const year = Math.floor(monthIndex / 12);
  const month = monthIndex % 12;
  const lastDay = new Date(year, month + 1, 0).getDate();
  return new Date(year, month, Math.min(dueDay, lastDay));
}

function parseLocalDate(value?: string | null) {
  if (!value) return null;
  const [year, month, day] = String(value).slice(0, 10).split('-').map(Number);
  if (!year || !month || !day) return null;
  return new Date(year, month - 1, day);
}

function formatMonthYear(date: Date) {
  return date.toLocaleDateString('en-MY', { month: 'short', year: 'numeric' });
}

function formatProjectedDay(date: Date) {
  return date.toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function Reports() {
  const router = useRouter();
  const [report, setReport] = useState<ReportResult | null>(null);
  const [payoff, setPayoff] = useState<PayoffProjection>({
    months: 0,
    label: '—',
    nearlyName: null,
    nearlyDebtType: null,
    nearlyLabel: null,
    nearlyMonths: 0,
  });
  const [chartMode, setChartMode] = useState<ChartMode>('monthly');
  const [chartData, setChartData] = useState<{ monthly: ChartBar[]; yearly: ChartBar[] }>({
    monthly: [],
    yearly: [],
  });
  const [selectedBar, setSelectedBar] = useState<number | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const user = getUser();
    if (!user) {
      router.replace('/login');
      return;
    }
    try {
      const res = await apiGet<ReportResult>(`/api/report?debtorID=${user.debtorID}`);
      setReport(res);

      const history = res.paymentHistory ?? [];
      const now = new Date();
      const monthly: ChartBar[] = Array.from({ length: 12 }, (_, index) => {
        const date = new Date(now.getFullYear(), now.getMonth() - (11 - index), 1);
        const year = date.getFullYear();
        const month = date.getMonth();
        const amount = history.reduce((sum, payment) => {
          if (!payment.paymentDate) return sum;
          const paid = new Date(payment.paymentDate);
          return paid.getFullYear() === year && paid.getMonth() === month
            ? sum + Number(payment.amount || 0)
            : sum;
        }, 0);
        return {
          label: MONTHS_SHORT[month],
          fullLabel: `${MONTHS_SHORT[month]} ${year}`,
          amount: Math.round(amount * 100) / 100,
        };
      });

      const yearly: ChartBar[] = Array.from({ length: 5 }, (_, index) => {
        const year = now.getFullYear() - (4 - index);
        const amount = history.reduce((sum, payment) => {
          if (!payment.paymentDate) return sum;
          const paid = new Date(payment.paymentDate);
          return paid.getFullYear() === year ? sum + Number(payment.amount || 0) : sum;
        }, 0);
        return {
          label: String(year),
          fullLabel: String(year),
          amount: Math.round(amount * 100) / 100,
        };
      });

      setChartData({ monthly, yearly });
      setSelectedBar(null);

      const activeDebts = (res.debts ?? []).filter((d) => d.status === 'active');
      const currentMonthIndex = now.getFullYear() * 12 + now.getMonth();
      const paidCurrentMonth = new Set(
        history
          .filter((payment) => {
            if (!payment.paymentDate) return false;
            const date = new Date(payment.paymentDate);
            return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
          })
          .map((payment) => payment.debtID)
      );
      const projections = activeDebts
        .map((debt) => {
          const remaining = Number(debt.remainingAmount || 0);
          const monthly = Number(debt.monthlyInstallment || 0);
          if (remaining <= 0 || monthly <= 0) return null;
          const months = Math.max(1, Math.ceil(remaining / monthly));
          const dueDay = Number(debt.dueDate || 1);
          const addedDate = parseLocalDate(debt.created_at);
          const startDate = parseLocalDate(debt.startDate);
          const effectiveStart =
            addedDate && startDate
              ? addedDate > startDate
                ? addedDate
                : startDate
              : addedDate || startDate;
          const startMonthIndex = effectiveStart
            ? effectiveStart.getFullYear() * 12 + effectiveStart.getMonth()
            : currentMonthIndex;

          let firstPaymentMonthIndex;
          if (paidCurrentMonth.has(debt.debtID)) {
            firstPaymentMonthIndex = currentMonthIndex + 1;
          } else if (startMonthIndex > currentMonthIndex) {
            const dueThisStartMonth = dateForMonthIndex(startMonthIndex, dueDay);
            firstPaymentMonthIndex =
              effectiveStart && dueThisStartMonth < effectiveStart ? startMonthIndex + 1 : startMonthIndex;
          } else if (
            effectiveStart &&
            startMonthIndex === currentMonthIndex &&
            dueDay < effectiveStart.getDate()
          ) {
            firstPaymentMonthIndex = currentMonthIndex + 1;
          } else {
            firstPaymentMonthIndex = currentMonthIndex;
          }

          const lastPaymentMonthIndex = firstPaymentMonthIndex + months - 1;
          return {
            debt,
            months,
            date: dateForMonthIndex(lastPaymentMonthIndex, dueDay),
            lastPaymentMonthIndex,
          };
        })
        .filter(
          (
            item
          ): item is {
            debt: Debt;
            months: number;
            date: Date;
            lastPaymentMonthIndex: number;
          } => item !== null
        )
        .sort(
          (a, b) =>
            a.lastPaymentMonthIndex - b.lastPaymentMonthIndex ||
            Number(a.debt.remainingAmount || 0) - Number(b.debt.remainingAmount || 0)
        );
      const nearest = projections[0];
      const lastProjection = projections[projections.length - 1];
      setPayoff({
        months: lastProjection?.months ?? 0,
        label: lastProjection ? formatMonthYear(lastProjection.date) : '—',
        nearlyName: nearest?.debt.debtName ?? null,
        nearlyDebtType: nearest?.debt.debtType ?? null,
        nearlyLabel: nearest ? formatProjectedDay(nearest.date) : null,
        nearlyMonths: nearest?.months ?? 0,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    }
  }, [router]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const debts: Debt[] = report?.debts ?? [];
  const active = debts.filter((d) => d.status === 'active');
  const total = report?.total ?? 0;
  const paid = report?.paid ?? 0;
  const paymentsCount = report?.paymentsCount ?? 0;
  const monthlyInst = report?.monthlyInst ?? 0;

  const bars = chartMode === 'monthly' ? chartData.monthly : chartData.yearly;
  const totalWindow = bars.reduce((sum, bar) => sum + bar.amount, 0);
  const activeBar = selectedBar !== null ? bars[selectedBar] : null;

  const paidPct = total + paid > 0 ? Math.round((paid / (total + paid)) * 100) : 0;

  if (error !== '') {
    return (
      <AppScreen title="Reports" back={false}>
        <Card>
          <T style={{ fontSize: 13, color: colors.rust }}>{error}</T>
        </Card>
      </AppScreen>
    );
  }

  return (
    <AppScreen title="Reports" back={false}>
      <SectionTitle first>Debt snapshot</SectionTitle>
      <Card style={{ backgroundColor: colors.lime }}>
        <View style={styles.snapshotTop}>
          <View style={{ flex: 1 }}>
            <Eyebrow style={{ color: colors.forest }}>Outstanding debt</Eyebrow>
            <T serif style={styles.snapshotAmount}>
              {formatRM(total)}
            </T>
            <T style={styles.snapshotSub}>
              {active.length} active · {report?.cleared ?? 0} cleared
            </T>
          </View>
          <View style={styles.snapshotBadge}>
            <View style={styles.snapshotBadgeIcon}>
              <Ionicons name="trending-down-outline" size={13} color={colors.forest} />
            </View>
            <T style={styles.snapshotBadgeText}>{paidPct}% paid</T>
          </View>
        </View>

        <View style={{ marginTop: 16 }}>
          <ProgressBar pct={paidPct} tone="forest" />
          <T style={styles.snapshotCaption}>{formatRM(paid)} paid to date</T>
        </View>

        <View style={styles.statGrid}>
          <MiniStat
            icon="calendar-outline"
            label="Monthly debt"
            value={formatRM(monthlyInst)}
            color={colors.amberText}
            bg={colors.amberPale}
          />
          <MiniStat
            icon="checkmark-done-outline"
            label="Payments"
            value={String(paymentsCount)}
            color={colors.forest}
            bg={colors.forestPale}
          />
          <MiniStat
            icon="checkmark-circle-outline"
            label="Cleared"
            value={String(report?.cleared ?? 0)}
            color={colors.forest}
            bg={colors.forestPale}
          />
        </View>
      </Card>

      <SectionTitle>Payment activity</SectionTitle>
      <Card>
        <View style={styles.chartHeader}>
          <View>
            <Eyebrow style={{ color: colors.forest }}>Total paid</Eyebrow>
            <T serif style={styles.chartTotal}>
              {formatRM(totalWindow, 2)}
            </T>
          </View>
          <View style={styles.segment}>
            {(['monthly', 'yearly'] as const).map((mode) => (
              <Pressable
                key={mode}
                onPress={() => {
                  setChartMode(mode);
                  setSelectedBar(null);
                }}
                style={[styles.segmentItem, chartMode === mode && styles.segmentItemActive]}>
                <T style={[styles.segmentText, chartMode === mode && styles.segmentTextActive]}>
                  {mode === 'monthly' ? 'Monthly' : 'Yearly'}
                </T>
              </Pressable>
            ))}
          </View>
        </View>

        {totalWindow === 0 ? (
          <T style={styles.emptyChart}>No payments logged in this period yet.</T>
        ) : (
          <>
            <PaymentGraph
              bars={bars}
              selected={selectedBar}
              onSelect={(index) => setSelectedBar(index)}
            />
            <T style={styles.chartHint}>
              {activeBar
                ? 'Tap another point to compare another period.'
                : 'Tap a point on the graph to see the amount paid.'}
            </T>
          </>
        )}
      </Card>

      <SectionTitle>Projected payoff</SectionTitle>
      <Card style={styles.payoffCard}>
        <View style={styles.payoffTop}>
          <View style={styles.payoffIcon}>
            <Ionicons name="flag-outline" size={21} color={colors.ink} />
          </View>
          <View style={{ flex: 1 }}>
            <Eyebrow style={{ color: colors.forest }}>Debt-free by</Eyebrow>
            <T serif style={styles.payoffDate}>{payoff.label}</T>
            <T style={styles.payoffSub}>
              About {payoff.months} month{payoff.months === 1 ? '' : 's'} at your current pace
            </T>
          </View>
        </View>
        {payoff.nearlyName && (
          <View style={styles.nearlyCard}>
            {payoff.nearlyDebtType ? (
              <DebtIcon debtType={payoff.nearlyDebtType} size={36} />
            ) : (
              <View style={styles.nearlyIcon}>
                <Ionicons name="checkmark" size={16} color={colors.forest} />
              </View>
            )}
            <View style={{ flex: 1 }}>
              <T style={styles.nearlyLabel}>Nearly paid off</T>
              <T style={styles.nearlyName}>{payoff.nearlyName}</T>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <T mono style={styles.nearlyDate}>
                {payoff.nearlyLabel}
              </T>
              <T style={styles.nearlyMonths}>
                {payoff.nearlyMonths} month{payoff.nearlyMonths === 1 ? '' : 's'} left
              </T>
            </View>
          </View>
        )}
        <Button
          label="Open calendar"
          style={{ marginTop: 16 }}
          onPress={() => router.push('/calendar')}
        />
      </Card>
    </AppScreen>
  );
}

function MiniStat({
  icon,
  label,
  value,
  color,
  bg,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
  color: string;
  bg: string;
}) {
  return (
    <View style={styles.miniStat}>
      <View style={[styles.miniIcon, { backgroundColor: bg }]}>
        <Ionicons name={icon} size={14} color={color} />
      </View>
      <T style={styles.miniLabel}>{label}</T>
      <T mono style={[styles.miniValue, { color }]}>
        {value}
      </T>
    </View>
  );
}

function smoothPath(points: { x: number; y: number }[]) {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let path = `M ${points[0].x} ${points[0].y}`;
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1];
    const current = points[index];
    const midX = (previous.x + current.x) / 2;
    path += ` C ${midX} ${previous.y}, ${midX} ${current.y}, ${current.x} ${current.y}`;
  }
  return path;
}

function PaymentGraph({
  bars,
  selected,
  onSelect,
}: {
  bars: ChartBar[];
  selected: number | null;
  onSelect: (index: number) => void;
}) {
  const [width, setWidth] = useState(0);
  const count = bars.length;
  const max = Math.max(...bars.map((bar) => bar.amount), 1);
  const plotHeight = GRAPH_PLOT_BOTTOM - GRAPH_PLOT_TOP;
  const points = bars.map((bar, index) => ({
    x: count > 0 ? ((index + 0.5) / count) * width : 0,
    y: GRAPH_PLOT_BOTTOM - (bar.amount / max) * plotHeight,
  }));
  const linePath = smoothPath(points);
  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x} ${GRAPH_PLOT_BOTTOM} L ${points[0].x} ${GRAPH_PLOT_BOTTOM} Z`
      : '';
  const activePoint = selected !== null ? points[selected] : null;
  const activeBar = selected !== null ? bars[selected] : null;
  const tooltipLeft =
    activePoint && width > 0
      ? Math.min(Math.max(activePoint.x - 48, 0), Math.max(0, width - 96))
      : 0;
  const tooltipTop =
    activePoint !== null ? (activePoint.y > 54 ? activePoint.y - 46 : activePoint.y + 14) : 0;

  return (
    <View style={styles.graphWrap} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      {width > 0 && (
        <Svg width={width} height={GRAPH_HEIGHT}>
          <Defs>
            <LinearGradient id="paymentArea" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={colors.lime} stopOpacity={0.65} />
              <Stop offset="1" stopColor={colors.lime} stopOpacity={0.04} />
            </LinearGradient>
          </Defs>
          {[0, 0.5, 1].map((fraction) => {
            const y = GRAPH_PLOT_TOP + plotHeight * fraction;
            return (
              <Line
                key={fraction}
                x1={0}
                y1={y}
                x2={width}
                y2={y}
                stroke={colors.line}
                strokeWidth={1}
                strokeDasharray="3 6"
              />
            );
          })}
          <Path d={areaPath} fill="url(#paymentArea)" />
          <Path
            d={linePath}
            fill="none"
            stroke={colors.forest}
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {activePoint && (
            <Line
              x1={activePoint.x}
              y1={activePoint.y}
              x2={activePoint.x}
              y2={GRAPH_PLOT_BOTTOM}
              stroke={colors.forest}
              strokeWidth={1}
              strokeDasharray="3 4"
              opacity={0.35}
            />
          )}
          {activePoint && (
            <Circle
              cx={activePoint.x}
              cy={activePoint.y}
              r={11}
              fill={colors.lime}
              opacity={0.45}
            />
          )}
          {points.map((point, index) => {
            const isActive = selected === index;
            return (
              <Circle
                key={`point-${index}`}
                cx={point.x}
                cy={point.y}
                r={isActive ? 6 : 3.5}
                fill={isActive ? colors.forest : colors.white}
                stroke={isActive ? colors.white : colors.forest}
                strokeWidth={isActive ? 3 : 2}
              />
            );
          })}
        </Svg>
      )}

      <View style={styles.graphTouchRow}>
        {bars.map((bar, index) => (
          <Pressable
            key={`${bar.fullLabel}-${index}`}
            style={styles.graphTouch}
            onPress={() => onSelect(index)}
            accessibilityRole="button"
            accessibilityLabel={`${bar.fullLabel}: ${formatRM(bar.amount, 2)}`}
          />
        ))}
      </View>

      {activeBar && activePoint && width > 0 && (
        <View pointerEvents="none" style={[styles.graphTooltip, { left: tooltipLeft, top: tooltipTop }]}>
          <T style={styles.graphTooltipLabel}>{activeBar.fullLabel}</T>
          <T mono style={styles.graphTooltipValue}>
            {formatRM(activeBar.amount, 2)}
          </T>
        </View>
      )}

      <View style={styles.graphLabels}>
        {bars.map((bar, index) => (
          <T
            key={`${bar.fullLabel}-label`}
            mono
            numberOfLines={1}
            style={[styles.graphLabel, selected === index && styles.graphLabelActive]}>
            {bar.label}
          </T>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  snapshotTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  snapshotAmount: { fontSize: 34, fontWeight: '600', marginTop: 4, letterSpacing: -0.4 },
  snapshotSub: { fontSize: 12, color: colors.forest, marginTop: 2 },
  snapshotBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.forestPale,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 999,
  },
  snapshotBadgeIcon: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  snapshotBadgeText: { fontSize: 11, fontWeight: '700', color: colors.forest },
  snapshotCaption: { fontSize: 11, color: colors.forest, marginTop: 6 },
  statGrid: { flexDirection: 'row', gap: 8, marginTop: 16 },
  miniStat: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
    paddingVertical: 9,
    paddingHorizontal: 4,
    borderRadius: radius.base,
    backgroundColor: colors.paper,
  },
  miniIcon: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  miniLabel: { fontSize: 10, color: colors.inkSoft, fontWeight: '600' },
  miniValue: { fontSize: 12, fontWeight: '600' },
  payoffCard: { backgroundColor: colors.lavenderPale, borderColor: colors.lavenderPale },
  payoffTop: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  payoffIcon: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  payoffDate: { fontSize: 24, fontWeight: '600', marginTop: 3, letterSpacing: -0.3 },
  payoffSub: { fontSize: 12, color: colors.inkSoft, marginTop: 3, lineHeight: 17 },
  nearlyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 16,
    padding: 12,
    borderRadius: radius.base,
    backgroundColor: colors.white,
  },
  nearlyIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.forestPale,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nearlyLabel: { fontSize: 10, fontWeight: '700', color: colors.inkSoft, textTransform: 'uppercase', letterSpacing: 0.4 },
  nearlyName: { fontSize: 13, fontWeight: '700', color: colors.ink, marginTop: 2 },
  nearlyDate: { fontSize: 13, fontWeight: '700', color: colors.forest },
  nearlyMonths: { fontSize: 11, color: colors.inkSoft, marginTop: 2 },
  chartHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 },
  chartTotal: { fontSize: 26, fontWeight: '600', marginTop: 2 },
  segment: { flexDirection: 'row', backgroundColor: colors.paperDim, borderRadius: radius.base, padding: 3 },
  segmentItem: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.base },
  segmentItemActive: { backgroundColor: colors.white },
  segmentText: { fontSize: 11, fontWeight: '600', color: colors.sage },
  segmentTextActive: { color: colors.forest },
  graphWrap: { height: GRAPH_HEIGHT + 20, marginTop: 2 },
  graphTouchRow: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: GRAPH_PLOT_BOTTOM + 8,
    flexDirection: 'row',
  },
  graphTouch: { flex: 1 },
  graphLabels: { flexDirection: 'row', marginTop: 2 },
  graphLabel: { flex: 1, textAlign: 'center', fontSize: 9, color: colors.sage },
  graphLabelActive: { color: colors.forest, fontWeight: '700' },
  graphTooltip: {
    position: 'absolute',
    minWidth: 96,
    paddingVertical: 6,
    paddingHorizontal: 9,
    borderRadius: radius.base,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    shadowColor: colors.ink,
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  graphTooltipLabel: { fontSize: 9, fontWeight: '600', color: colors.inkSoft },
  graphTooltipValue: { fontSize: 12, fontWeight: '700', color: colors.forest, marginTop: 1 },
  chartHint: { fontSize: 12, color: colors.inkSoft, marginTop: 12, textAlign: 'center' },
  emptyChart: { fontSize: 13, color: colors.inkSoft, textAlign: 'center', paddingVertical: 24 },
});
