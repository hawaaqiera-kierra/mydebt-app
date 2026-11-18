// Backend base URL.
// Local development: set EXPO_PUBLIC_API_URL in .env.local to your PC's LAN
// IPv4 address (`ipconfig` -> "IPv4 Address") and keep the phone on the same Wi-Fi.
// Hosted builds: set EXPO_PUBLIC_API_URL in the EAS build environment.
// Do not commit a machine-specific LAN IP here.
const configuredApiUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
export const API_URL = (configuredApiUrl || "http://127.0.0.1:3001").replace(
  /\/+$/,
  ""
);

// Render free services can take a while to wake up. 45 seconds avoids a false
// "can't reach server" error on the first request after the service sleeps.
const REQUEST_TIMEOUT_MS = 45_000;
const CANNOT_REACH =
  "Can't reach the server. Check that the API is running, your Wi-Fi, and the address in constants/api.ts.";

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
  { method, body }: RequestOptions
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
    if (!res.ok) throw new Error(data.error || "Something went wrong.");
    return data as R;
  } catch (e) {
    if (
      e instanceof Error &&
      (e.name === "AbortError" || e instanceof TypeError)
    ) {
      throw new Error(CANNOT_REACH);
    }
    throw e;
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
  bnplProvider: string | null; // BNPL only: SPayLater / Atome / GrabPayLater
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
  currentPaymentStatus?: 'completed' | 'pending' | 'overdue' | null;
  paymentStatusByMonth?: Record<string, 'completed' | 'pending' | 'overdue'>;
  paymentDatesByMonth?: Record<string, string | null>;
  latePreview?: LatePreview;
};

export type Payment = {
  paymentID: number;
  debtID: number;
  amount: string;
  paymentDate: string | null;
  paymentTime: string | null;
  scheduledDate?: string | null;
  paymentStatus: 'completed' | 'pending' | 'overdue';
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
  bnplProvider: string | null;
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
