/**
 * Tracks which reminder cards the user has already opened.
 *
 * The Home bell shows a red dot only when the reminder page contains a key that
 * is not in this per-user "seen" list. Opening the Reminders page marks every
 * current key as seen, which removes the dot.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_PREFIX = 'mydebt.seenReminders.';

/**
 * Stable identity for one notification stage: one debt, one due date, and
 * whether it is a before-due, due-today or overdue message. A new stage gets a
 * new key so the red dot can appear again until that message is opened.
 */
export function reminderKey(item: {
  debtID: number;
  next_due: string;
  days?: number;
  overdue?: boolean;
}): string {
  const stage = item.overdue ? 'overdue' : item.days === 0 ? 'due' : 'before';
  return `${item.debtID}:${item.next_due}:${stage}`;
}

const storageKey = (debtorID: number) => `${STORAGE_PREFIX}${debtorID}`;

async function getSeenKeys(debtorID: number): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(storageKey(debtorID));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((key): key is string => typeof key === 'string')
      : [];
  } catch {
    return [];
  }
}

/** Replaces the seen list with the keys currently shown on the Reminders page. */
export async function markNotificationRead(debtorID: number, keys: string[]): Promise<void> {
  try {
    await AsyncStorage.setItem(
      storageKey(debtorID),
      JSON.stringify([...new Set(keys)])
    );
  } catch {
    // A failed write only means the dot may reappear; never block the page.
  }
}

/** True when at least one current reminder has not been opened yet. */
export async function hasUnseenReminders(
  debtorID: number,
  keys: string[]
): Promise<boolean> {
  if (keys.length === 0) return false;
  const seen = new Set(await getSeenKeys(debtorID));
  return keys.some((key) => !seen.has(key));
}
