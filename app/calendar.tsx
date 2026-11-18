/**
 * Due-date calendar.
 * Marks each debt's due day, paid state and overdue state for the selected month.
 */
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  AppScreen,
  Card,
  Eyebrow,
  IconButton,
  ListCard,
  Pill,
  Row,
  SectionTitle,
  T,
} from '../components/mydebt-ui';
import { apiGet, CalendarResult } from '../constants/api';
import { colors, formatRM, radius } from '../constants/mydebt';
import { getUser } from '../constants/session';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const DEBT_COLORS = [
  colors.forest,
  colors.lime,
  colors.lavender,
  colors.rust,
  colors.amber,
  '#7A9A5A',
  '#9C6BAE',
  '#D46A9F',
  '#C97B2E',
  '#5B8C5A',
];

const DEBT_SHAPES = ['ellipse', 'square', 'triangle', 'diamond', 'star', 'heart'] as const;
type DebtShape = (typeof DEBT_SHAPES)[number];
const shapeForDebt = (debtId: number): DebtShape => DEBT_SHAPES[Math.abs(debtId) % DEBT_SHAPES.length];

const pad = (value: number) => String(value).padStart(2, '0');
const initialDate = new Date();
const INITIAL_YEAR = initialDate.getFullYear();
const INITIAL_MONTH = initialDate.getMonth() + 1;

export default function CalendarScreen() {
  const router = useRouter();
  const [year, setYear] = useState(INITIAL_YEAR);
  const [month, setMonth] = useState(INITIAL_MONTH);
  const [data, setData] = useState<CalendarResult | null>(null);
  const [cells, setCells] = useState<(number | null)[]>([]);
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [todayKey, setTodayKey] = useState('');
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
      const res = await apiGet<CalendarResult>(
        `/api/calendar?debtorID=${user.debtorID}&year=${year}&month=${month}`
      );
      setData(res);
      const firstDay = new Date(year, month - 1, 1).getDay();
      const nextCells: (number | null)[] = Array.from({ length: firstDay }, () => null);
      for (let day = 1; day <= res.daysInMonth; day += 1) nextCells.push(day);
      while (nextCells.length % 7 !== 0) nextCells.push(null);
      setCells(nextCells);
      const today = new Date();
      setTodayKey(`${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  }, [month, router, year]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const changeMonth = (delta: number) => {
    const next = new Date(year, month - 1 + delta, 1);
    setYear(next.getFullYear());
    setMonth(next.getMonth() + 1);
    setSelectedDay(null);
  };

  const goToday = () => {
    const now = new Date();
    setYear(now.getFullYear());
    setMonth(now.getMonth() + 1);
    setSelectedDay(now.getDate());
  };

  const events = data?.events ?? [];
  const visibleEvents = (selectedDay === null ? events : events.filter((event) => event.day === selectedDay))
    .map((event, index) => ({ event, index }))
    .sort((a, b) => Number(a.event.paid) - Number(b.event.paid) || a.index - b.index)
    .map(({ event }) => event);
  const weeks = Array.from({ length: Math.ceil(cells.length / 7) }, (_, index) =>
    cells.slice(index * 7, index * 7 + 7)
  );
  const dateKey = (day: number) => `${year}-${pad(month)}-${pad(day)}`;

  const eventsForDay = (day: number) => events.filter((event) => event.day === day);
  const unpaidCount = events.filter((event) => !event.paid).length;
  const paidCount = events.length - unpaidCount;
  const legend = Array.from(new Map(events.map((event) => [event.debtID, event])).values());
  const shortDate = (value: string) => {
    const date = new Date(`${value}T00:00:00`);
    return `${date.getDate()} ${MONTHS[date.getMonth()].slice(0, 3)}`;
  };

  const colorForDebt = (debtId: number) => DEBT_COLORS[Math.abs(debtId) % DEBT_COLORS.length];

  return (
    <AppScreen title="Due dates">
      <Card>
        <View style={styles.monthRow}>
          <IconButton name="chevron-back" onPress={() => changeMonth(-1)} />
          <View style={styles.monthCenter}>
            <T serif style={styles.monthTitle}>
              {MONTHS[month - 1]} {year}
            </T>
            <Pressable onPress={goToday} style={styles.todayChip}>
              <T style={styles.todayChipText}>Today</T>
            </Pressable>
          </View>
          <IconButton name="chevron-forward" onPress={() => changeMonth(1)} />
        </View>

        <View style={styles.week}>
          {WEEKDAYS.map((label, index) => (
            <T key={`${label}-${index}`} mono style={styles.dow}>
              {label}
            </T>
          ))}
        </View>

        {weeks.map((week, weekIndex) => (
          <View key={weekIndex} style={styles.week}>
            {week.map((day, dayIndex) => {
              if (day === null) return <View key={dayIndex} style={styles.day} />;
              const key = dateKey(day);
              const isToday = key === todayKey;
              const isSelected = selectedDay === day;
              const list = eventsForDay(day);
              return (
                <Pressable
                  key={dayIndex}
                  style={styles.dayWrap}
                  onPress={() => setSelectedDay(isSelected ? null : day)}>
                  <View
                    style={[
                      styles.day,
                      isSelected && styles.daySelected,
                      isToday && styles.dayToday,
                    ]}>
                    <T
                      style={[
                        styles.dayText,
                        isToday && { color: colors.white, fontWeight: '700' },
                      ]}>
                      {day}
                    </T>
                    {list.length > 0 && (
                      <View style={styles.dotRow}>
                        {list.slice(0, 3).map((event) => (
                          <Ionicons
                            key={event.debtID}
                            name={shapeForDebt(event.debtID)}
                            size={9}
                            color={isToday ? colors.white : colorForDebt(event.debtID)}
                          />
                        ))}
                        {list.length > 3 && (
                          <T style={[styles.dotMore, isToday && { color: colors.white }]}>
                            +{list.length - 3}
                          </T>
                        )}
                      </View>
                    )}
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))}
        <T style={styles.calendarHint}>Tap a date to see payments for that day.</T>
        {legend.length > 0 && (
          <View style={styles.legendWrap}>
            {legend.map((item) => (
              <View key={item.debtID} style={styles.legendItem}>
                <Ionicons
                  name={shapeForDebt(item.debtID)}
                  size={10}
                  color={colorForDebt(item.debtID)}
                />
                <T style={styles.legendText} numberOfLines={1}>
                  {item.debtName}
                </T>
              </View>
            ))}
          </View>
        )}
      </Card>

      <Card style={styles.summaryCard}>
        <View style={{ flex: 1 }}>
          <Eyebrow>Due this month</Eyebrow>
          <T serif style={styles.summaryValue}>
            {formatRM(Number(data?.totalDue ?? 0))}
          </T>
          <T style={styles.summaryMeta}>{unpaidCount} pending/overdue</T>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Eyebrow>Completed</Eyebrow>
          <T mono style={styles.paidValue}>{formatRM(Number(data?.paidTotal ?? 0))}</T>
          <T style={styles.summaryMeta}>{paidCount} completed</T>
        </View>
      </Card>

      <SectionTitle>
        {selectedDay === null ? 'This month' : `${selectedDay} ${MONTHS[month - 1]}`}
      </SectionTitle>
      {selectedDay !== null && (
        <Pressable onPress={() => setSelectedDay(null)} style={styles.showAllChip}>
          <Ionicons name="close" size={11} color={colors.forest} />
          <T style={styles.showAllText}>Show all dates</T>
        </Pressable>
      )}
      <ListCard>
        {loading && <T style={styles.empty}>Loading due dates…</T>}
        {!loading && error !== '' && <T style={styles.error}>{error}</T>}
        {!loading && error === '' && visibleEvents.length === 0 && (
          <T style={styles.empty}>
            {selectedDay === null ? 'No payments are due this month.' : 'No payments due on this day.'}
          </T>
        )}
        {visibleEvents.map((event) => (
          <Row key={event.debtID} onPress={() => router.push('/payment-tracker')}>
            <Ionicons
              name={shapeForDebt(event.debtID)}
              size={13}
              color={colorForDebt(event.debtID)}
              style={{ marginTop: 1 }}
            />
            <View style={{ flex: 1 }}>
              <T style={styles.eventName}>{event.debtName}</T>
              <T style={styles.eventMeta}>
                {shortDate(event.date)} ·{' '}
                {event.paid ? 'Completed' : event.overdue ? 'Overdue' : 'Pending'} ·{' '}
                {formatRM(event.amount)}
              </T>
            </View>
            <Pill tone={event.paid ? 'forest' : event.overdue ? 'rust' : 'amber'}>
              {event.paid ? 'Completed' : event.overdue ? 'Overdue' : 'Pending'}
            </Pill>
          </Row>
        ))}
      </ListCard>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  monthRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  monthCenter: { flex: 1, alignItems: 'center' },
  monthTitle: { fontSize: 16, fontWeight: '600' },
  todayChip: {
    marginTop: 4,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: colors.forestPale,
  },
  todayChipText: { fontSize: 10, fontWeight: '700', color: colors.forest },
  week: { flexDirection: 'row', gap: 6, marginTop: 6 },
  dow: { flex: 1, textAlign: 'center', fontSize: 10, color: colors.sage, fontWeight: '600', marginTop: 8 },
  dayWrap: { flex: 1, aspectRatio: 1, position: 'relative' },
  day: {
    flex: 1,
    borderRadius: radius.base,
    alignItems: 'center',
    justifyContent: 'center',
  },
  daySelected: { borderWidth: 1.5, borderColor: colors.forest, backgroundColor: colors.forestPale },
  dayToday: { backgroundColor: colors.forest },
  dayText: { fontSize: 13, color: colors.inkSoft },
  dotRow: {
    position: 'absolute',
    bottom: 2,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 2,
  },
  dotMore: { fontSize: 7, fontWeight: '700', color: colors.sage },
  calendarHint: { fontSize: 11, color: colors.sage, textAlign: 'center', marginTop: 14 },
  legendWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: 145 },
  legendText: { flexShrink: 1, fontSize: 10, color: colors.inkSoft },
  summaryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 16,
    backgroundColor: colors.lime,
  },
  summaryValue: { fontSize: 24, fontWeight: '600', marginTop: 3 },
  paidValue: { fontSize: 13, fontWeight: '600', color: colors.forest, marginTop: 4 },
  summaryMeta: { fontSize: 11, color: colors.sage, marginTop: 2 },
  showAllChip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: -6,
    marginBottom: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: colors.forestPale,
  },
  showAllText: { fontSize: 11, fontWeight: '600', color: colors.forest },
  empty: { fontSize: 13, color: colors.sage, paddingVertical: 6 },
  error: { fontSize: 13, color: colors.rust, paddingVertical: 6 },
  eventName: { fontWeight: '600', fontSize: 13 },
  eventMeta: { fontSize: 12, color: colors.sage, marginTop: 2 },
});
