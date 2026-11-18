/**
 * Custom date picker and day-of-month picker.
 * Uses local calendar dates so a selected day does not shift across time zones.
 */
import React, { useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { colors, fonts, radius } from '../constants/mydebt';
import { T } from './mydebt-ui';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function formatDate(d: Date) {
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

function parseDate(value: string) {
  const [y, m, d] = value.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function Sheet({ visible, onClose, children }: { visible: boolean; onClose: () => void; children: React.ReactNode }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          {children}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function PickerField({ label, text, onPress }: { label: string; text: string; onPress: () => void }) {
  return (
    <View style={styles.field}>
      <T style={styles.fieldLabel}>{label}</T>
      <Pressable style={styles.input} onPress={onPress}>
        <T mono style={{ fontSize: 15 }}>{text}</T>
        <T style={{ color: colors.sage, fontSize: 12 }}>▾</T>
      </Pressable>
    </View>
  );
}

export function DateField({
  label,
  value,
  onChange,
  maxDate,
  minDate,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  maxDate?: Date;
  minDate?: Date;
}) {
  const [open, setOpen] = useState(false);
  const rawSelected = value ? parseDate(value) : new Date();
  const selected =
    minDate && rawSelected < new Date(minDate.getFullYear(), minDate.getMonth(), minDate.getDate())
      ? new Date(minDate.getFullYear(), minDate.getMonth(), minDate.getDate())
      : rawSelected;
  const [cursor, setCursor] = useState(() => new Date(selected.getFullYear(), selected.getMonth(), 1));

  const cells = useMemo(() => {
    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const out: (number | null)[] = [];
    for (let i = 0; i < firstDay; i += 1) out.push(null);
    for (let d = 1; d <= daysInMonth; d += 1) out.push(d);
    while (out.length % 7 !== 0) out.push(null);
    return out;
  }, [cursor]);

  const today = formatDate(new Date());
  const maxKey = maxDate ? formatDate(maxDate) : null;
  const maxMonth = maxDate
    ? new Date(maxDate.getFullYear(), maxDate.getMonth(), 1)
    : null;
  const minKey = minDate ? formatDate(minDate) : null;
  const minMonth = minDate
    ? new Date(minDate.getFullYear(), minDate.getMonth(), 1)
    : null;
  const canGoPrev = !minMonth || cursor > minMonth;
  const canGoNext = !maxMonth || cursor < maxMonth;

  return (
    <>
      <PickerField label={label} text={value || 'Select date'} onPress={() => setOpen(true)} />
      <Sheet visible={open} onClose={() => setOpen(false)}>
        <View style={styles.monthRow}>
          <Pressable
            disabled={!canGoPrev}
            style={[styles.arrow, !canGoPrev && { opacity: 0.3 }]}
            onPress={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}
          >
            <T style={styles.arrowText}>‹</T>
          </Pressable>
          <T serif style={styles.monthTitle}>
            {MONTHS[cursor.getMonth()]} {cursor.getFullYear()}
          </T>
          <Pressable
            disabled={!canGoNext}
            style={[styles.arrow, !canGoNext && { opacity: 0.3 }]}
            onPress={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}
          >
            <T style={styles.arrowText}>›</T>
          </Pressable>
        </View>

        <View style={styles.week}>
          {WEEKDAYS.map((d, i) => (
            <T key={i} mono style={styles.dow}>{d}</T>
          ))}
        </View>

        <View style={styles.grid}>
          {cells.map((day, i) => {
            const dateValue = day
              ? formatDate(new Date(cursor.getFullYear(), cursor.getMonth(), day))
              : '';
            const isSelected = dateValue !== '' && dateValue === value;
            const isToday = dateValue === today;
            const isDisabled =
              dateValue !== '' &&
              ((maxKey !== null && dateValue > maxKey) || (minKey !== null && dateValue < minKey));
            return (
              <View key={i} style={styles.cell}>
                {day ? (
                  <Pressable
                    disabled={isDisabled}
                    style={[styles.day, isSelected && styles.daySelected]}
                    onPress={() => {
                      onChange(dateValue);
                      setOpen(false);
                    }}>
                    <T
                      style={[
                        styles.dayText,
                        isSelected && { color: colors.white },
                        isToday && !isSelected && { color: colors.forest, fontWeight: '700' },
                        isDisabled && { color: colors.muted },
                      ]}
                    >
                      {day}
                    </T>
                  </Pressable>
                ) : null}
              </View>
            );
          })}
        </View>

        <Pressable style={styles.closeBtn} onPress={() => setOpen(false)}>
          <T style={{ color: colors.sage, fontSize: 12, fontWeight: '600' }}>Close</T>
        </Pressable>
      </Sheet>
    </>
  );
}

export function DayOfMonthField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <PickerField label={label} text={value ? `Day ${value}` : 'Select day'} onPress={() => setOpen(true)} />
      <Sheet visible={open} onClose={() => setOpen(false)}>
        <T serif style={styles.monthTitle}>Choose a day of the month</T>
        <View style={[styles.grid, { marginTop: 14 }]}>
          {Array.from({ length: 31 }, (_, i) => i + 1).map((day) => {
            const isSelected = day === value;
            return (
              <View key={day} style={styles.cell}>
                <Pressable
                  style={[styles.day, isSelected && styles.daySelected]}
                  onPress={() => {
                    onChange(day);
                    setOpen(false);
                  }}>
                  <T style={[styles.dayText, isSelected && { color: colors.white }]}>{day}</T>
                </Pressable>
              </View>
            );
          })}
        </View>
        <Pressable style={styles.closeBtn} onPress={() => setOpen(false)}>
          <T style={{ color: colors.sage, fontSize: 12, fontWeight: '600' }}>Close</T>
        </Pressable>
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  field: { marginBottom: 16 },
  fieldLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.sage,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 6,
  },
  input: {
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    paddingBottom: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(20,33,61,0.35)',
    justifyContent: 'center',
    paddingHorizontal: 22,
  },
  sheet: {
    backgroundColor: colors.white,
    borderRadius: radius.base,
    padding: 18,
    borderWidth: 1,
    borderColor: colors.line,
  },
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  monthTitle: { fontSize: 16, fontWeight: '600', textAlign: 'center', flex: 1 },
  arrow: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: radius.base },
  arrowText: { fontSize: 22, color: colors.forest },
  week: { flexDirection: 'row', marginBottom: 4 },
  dow: { flex: 1, textAlign: 'center', fontSize: 10, color: colors.sage, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: '14.2857%', padding: 2 },
  day: { aspectRatio: 1, borderRadius: radius.base, alignItems: 'center', justifyContent: 'center' },
  daySelected: { backgroundColor: colors.forest },
  dayText: { fontSize: 13, color: colors.inkSoft, fontFamily: fonts.sansSemiBold },
  closeBtn: { marginTop: 14, alignItems: 'center', paddingVertical: 8 },
});
