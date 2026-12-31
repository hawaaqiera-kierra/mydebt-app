// Backend base URL.
// Expo Go derives the API host from the Metro LAN address, so changing Wi-Fi
// does not require editing a hardcoded IP. Hosted builds set
// EXPO_PUBLIC_API_URL in the EAS build environment.
import Constants from "expo-constants";

const configuredApiUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
const expoHost = Constants.expoConfig?.hostUri?.split(":")[0];
const localApiUrl = expoHost ? `http://${expoHost}:3001` : "http://172.20.10.6:3001";
export const API_URL = (configuredApiUrl || localApiUrl).replace(/\/+$/, "");

// Render free services can take a while to wake up. 45 seconds avoids a false
// "can't reach server" error on the first request after the service sleeps.
const REQUEST_TIMEOUT_MS = 45_000;
const CANNOT_REACH =
  "We can't connect to MyDebt right now. Check your internet connection and try again.";
const TIMED_OUT =
  "MyDebt is taking too long to respond. Please try again in a moment.";

class ApiResponseError extends Error {}

type RequestOptions = {
  method: "GET" | "POST" | "DELETE";
  body?: unknown;
};

/**
 * Shared JSON request helper used by apiGet / apiPost / apiDelete.
 *
 * Responsibilities:
 * - adds a timeout so the UI never waits forever;
 * - turns network/timeout failures into one friendly message;
 * - throws the backend's `{ error }` message for non-2xx responses.
 */
async function apiRequest<R>(
  path: string,
  { method, body }: RequestOptions,
): Promise<R> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(`${API_URL}${path}`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiResponseError(data.error || "Something went wrong.");
    return data as R;
  } catch (e) {
    if (e instanceof ApiResponseError) throw e;
    if (e instanceof Error && e.name === "AbortError") {
      throw new Error(TIMED_OUT);
    }
    // React Native can surface network failures as a plain Error with the
    // message "fetch failed". Keep the technical detail in the console but
    // show a friendly message to the user.
    console.warn("MyDebt API request failed:", e);
    throw new Error(CANNOT_REACH);
  } finally {
    clearTimeout(timer);
  }
}

/** GET request. Example: `apiGet<Debt[]>(`/api/debts?debtorID=${id}`)`. */
export function apiGet<R>(path: string): Promise<R> {
  return apiRequest<R>(path, { method: "GET" });
}

/** POST request. `body` is serialised as JSON automatically. */
export function apiPost<R>(path: string, body: unknown): Promise<R> {
  return apiRequest<R>(path, { method: "POST", body });
}

/** DELETE request that also sends a JSON body (used for cancel/delete actions). */
export function apiDelete<R>(path: string, body: unknown): Promise<R> {
  return apiRequest<R>(path, { method: "DELETE", body });
}

export type User = {
  debtorID: number;
  debtorName: string;
  debtorEmail: string;
  monthlyIncome: string | null; // MySQL DECIMAL arrives as a string
  monthlyExpenses: string | null; // MySQL DECIMAL arrives as a string
};

export type LatePreview = {
  baseAmount: number;
  lateFee: number;
  totalIfOnTime: number;
  totalIfLate: number;
  isLate: boolean;
  overdueAmount: number;
  policy: string;
};

export type Debt = {
  debtID: number;
  debtorID: number;
  debtName: string;
  debtType: string; // 'PTPTN' | 'BNPL'
  principalAmount: string;
  remainingAmount: string;
  interestRate: string;
  monthlyInstallment: string;
  startDate: string;
  dueDate: number;
  installmentDuration: number;
  reminderDaysBefore: number;
  notes: string | null;
  status: string; // 'active' | 'paid' | 'deleted'
  bnplType: string | null; // BNPL only: SPayLater / Atome / GrabPayLater
  lateCharge?: string | number | null; // BNPL numeric late charge from backend policy
  penalty?: string | null; // Human-readable consequence from backend policy
  institutionName?: string | null; // PTPTN only
  studyLevel?: string | null; // PTPTN only
  studyEndDate?: string | null; // PTPTN only
  freeOption?: {
    eligible: boolean;
    deadline: string | null;
    label: string;
  };
  created_at?: string; // used for sorting and report projections
  currentPaymentStatus?: "completed" | "pending" | "overdue" | null;
  paymentStatusByMonth?: Record<string, "completed" | "pending" | "overdue">;
  paymentDatesByMonth?: Record<string, string | null>;
  latePreview?: LatePreview;
  /** SPayLater only: account frozen by an overdue SPayLater payment. Payments continue as usual. */
  frozen?: boolean;
  frozenReason?: string | null;
};

/**
 * SPayLater freeze, derived by the backend on every request. While frozen the
 * user cannot add SPayLater debt; it lifts once the overdue amount is paid.
 */
export type SpaylaterFreeze = {
  frozen: boolean;
  reason: string | null;
  overdueDebts: { debtID: number; debtName: string }[];
};

export type Payment = {
  paymentID: number;
  debtID: number;
  amount: string;
  paymentDate: string | null;
  paymentTime: string | null;
  scheduledDate?: string | null;
  paymentStatus: "completed" | "pending" | "overdue";
  debtName?: string;
  baseAmount?: number;
  lateFee?: number;
};

/**
 * DTI (debt-to-income) response.
 *
 * Formula used by the backend:
 *   dti = monthlyDebt / monthlyIncome * 100
 *
 * `monthlyDebt` is the total monthly commitment for active debts.
 * Payments already logged this month do NOT reduce the DTI.
 * `incomeAfterExpenses` and `afterDebtPayments` are budget helpers only.
 */
export type DtiResult = {
  dti: number;
  level: string;
  monthlyIncome: number;
  monthlyExpenses: number;
  paidThisMonth?: number;
  incomeAfterExpenses?: number;
  afterDebtPayments?: number;
  disposable: number;
  monthlyDebt: number;
  available: number;
};

export type AffordabilityResult = {
  verdict: string;
  tone: string;
  newDti: number;
  newInst: number;
  newTotalMonthlyDebt?: number;
  left: number;
  available: number;
};

export type PriorityResult = { avalanche: Debt[]; snowball: Debt[] };

/**
 * One reminder row.
 * The backend only returns this month's unpaid upcoming/overdue items;
 * `remind` says whether a device notification is also enabled for it.
 */
export type ReminderItem = Debt & {
  next_due: string;
  days: number;
  overdue: boolean;
  due_soon: boolean;
};

export type RemindersResult = {
  reminders: ReminderItem[];
};

export type CalendarEvent = {
  debtID: number;
  debtName: string;
  debtType: string;
  bnplType: string | null;
  day: number;
  date: string;
  amount: number;
  remainingAmount: number;
  reminderDaysBefore: number;
  paid: boolean;
  overdue: boolean;
};

export type CalendarResult = {
  year: number;
  month: number;
  daysInMonth: number;
  events: CalendarEvent[];
  totalDue: number;
  paidTotal: number;
};

/** Payload for the Reports screen (summary + payment history). */
export type ReportResult = {
  debts: Debt[];
  total: number;
  monthlyInst: number;
  dti: number;
  paid: number;
  paymentsCount: number;
  recent: Payment[];
  paymentHistory: Payment[];
  cleared: number;
};
