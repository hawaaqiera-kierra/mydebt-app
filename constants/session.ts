/**
 * In-memory session store.
 *
 * The app keeps the logged-in user here so screens can read the debtor ID
 * without passing props everywhere. It is intentionally not persisted:
 * closing/reloading the app returns the user to the login screen.
 */
import type { User } from './api';

let currentUser: User | null = null;

/** Stores the logged-in user. */
export const setUser = (u: User) => {
  currentUser = u;
};

export const getUser = () => currentUser;

/** True only when both monthly income and monthly expenses are filled in. */
export const isProfileComplete = (u: User | null = currentUser) =>
  !!u && u.monthlyIncome !== null && u.monthlyIncome !== undefined &&
  u.monthlyExpenses !== null && u.monthlyExpenses !== undefined;

/** Clears the session on logout. */
export const clearUser = () => {
  currentUser = null;
};
