# MyDebt — Developer Guide

A quick map of the code so you can find things without searching the whole project.

## 1. Project layout

| Path | Purpose |
| --- | --- |
| `app/` | Expo Router screens. Each file is a route. |
| `app/(tabs)/` | Screens inside the floating bottom tab bar: Home, Debts, Affordability, Reports, Profile. |
| `app/_layout.tsx` | Root layout: fonts, toast provider, notification taps, old-reminder cleanup. |
| `components/mydebt-ui.tsx` | Shared UI kit: `AppScreen`, `AppBar`, `Card`, `Button`, `ConfirmDialog`, `Field`, etc. |
| `components/date-picker.tsx` | Custom date picker and day-of-month picker. |
| `components/success-toast.tsx` | Global success toast. |
| `constants/api.ts` | Backend URL, request helpers, shared API types. |
| `constants/mydebt.ts` | Colours, fonts, corner radius, DTI bands, money formatting. |
| `constants/notifications.ts` | All local notification scheduling and reminder copy. |
| `constants/session.ts` | In-memory logged-in user session. |
| `../mydebt-api/server.js` | Express + MySQL backend (routes and calculations). |

## 2. How to run

Backend:

```bash
cd C:\Users\User\mydebt-api
npm start
```

Frontend:

```bash
cd C:\Users\User\MyDebt
npx expo start -c
```

### Local vs hosted configuration

These are intentionally separate:

| Environment | API URL source | Verification code |
| --- | --- | --- |
| Local Expo Go | `.env.local` (git-ignored) | Device notification / on-screen |
| GitHub / EAS APK | `eas.json` `preview.env.EXPO_PUBLIC_API_URL` | Real email via Brevo |

`.env.local` is never committed or uploaded to EAS. The hosted APK therefore
cannot accidentally use the local PC address, and Expo Go keeps using the local
backend. If your PC's Wi-Fi IP changes, update `.env.local` and restart Expo
with `npx expo start -c`.

Backend email mode:

```env
EMAIL_MODE=local   # local: device code, no email
EMAIL_MODE=email   # hosted: send through Brevo, never return the code
```

Hosted Render also needs:

```env
EMAIL_NAME=MyDebt
EMAIL_FROM=your-verified-sender@email.com
BREVO_API_KEY=...
```

Never commit the Brevo API key. Set it in the Render dashboard.

When testing on a phone, the phone and PC must be on the same Wi-Fi.

## 3. Core business rules

- **DTI** = `total monthly debt payments / gross monthly income × 100`.
- **DTI bands**: `<= 35%` Healthy, `36–49%` Caution, `>= 50%` High Risk.
- **Payments logged this month do not reduce DTI.** They only affect budget helpers
  (`incomeAfterExpenses`, `afterDebtPayments`).
- **Affordability** is DTI-only. The verdict does not depend on leftover cash.
- A user **cannot create a debt** until monthly income and expenses are saved.
  The backend returns `PROFILE_INCOMPLETE`; the UI also gates Add Debt.
- **Debt names are unique per user.**
- Only **one payment per debt per calendar month** is allowed.
- **Paid-off debts** cannot be updated or cancelled and show their paid-off date.
- Debts can only be cancelled within **3 days of the start date**.
- Update Debt only edits reminder, notes, institution name and study level.
- Payments attached to `status = 'deleted'` debts are excluded from reports,
  calendar totals and current-month calculations.

### Database inheritance

`debts` stores only the shared debt columns. The type-specific fields live in:

- `debt_ptptn` — `institutionName`, `studyLevel`, `studyEndDate`
- `debt_bnpl` — `bnplType`, `lateCharge`

`debts.penalty` is the shared human-readable consequence for both PTPTN and
BNPL. `debt_bnpl.lateCharge` is the numeric BNPL policy value. Both are written
by the backend from `DEBT_POLICIES`:

- SPayLater → `lateCharge = 10.00`, penalty “Account will be frozen”
- PTPTN → penalty “CCRIS record will be affected”

The backend uses the stored `lateCharge` for flat-fee providers; GrabPayLater
uses its percentage rates.

Installment durations and free options are backend policy, not database flags:
PTPTN 60–240 months (5–20 years), SPayLater 1–48 months, Atome 3/6/9/12 months,
GrabPayLater 4/8/12 months. Free options are derived from the provider + chosen
duration; PTPTN also uses `studyEndDate` to show the 12-month full-ujrah-waiver
window.

`debtType` and `bnplProvider` are **not columns in `debts`**. The API reads them
from the `debt_details` view, which joins the two subtype tables. Each subtype
table uses `debtID` as its primary key (inherited from `debts`), so a debt can
have at most one subtype row and no separate subtype `id`.

Unused settings `notify_weekly`, `biometric_lock`, `currency`, `payoff_method`,
`notify_reminders` and `notify_overdue` were removed.

The auto-increment primary keys are `debtor.debtorID`, `debts.debtID` and
`payments.paymentID`. The child tables `debt_ptptn` and `debt_bnpl` do not have
their own `id`; they inherit `debtID` as both primary key and foreign key.

## 4. Main screens

| Screen | File | Notes |
| --- | --- | --- |
| Home | `app/(tabs)/home.tsx` | Dashboard, DTI card, next payments, quick actions, reminder sync. |
| My Debts | `app/(tabs)/debts.tsx` | Active first, paid below; Add Debt profile gate. |
| Affordability | `app/(tabs)/calculator.tsx` | Compact debt-type chips, DTI result, suggested timing. |
| Reports | `app/(tabs)/reports.tsx` | Snapshot, Cleared stat, interactive payment graph. No DTI. |
| Profile | `app/(tabs)/settings.tsx` | Static profile header, stats, account/privacy actions. |
| Debt detail | `app/debt-view.tsx` | Balance, next due, estimated payoff, actions. |
| Add/Edit Debt | `app/debt-form.tsx` | Add gate, policy rate, payment schedule preview. |
| Payment tracker | `app/payment-tracker.tsx` | On-time/late confirmation and payment logging. |
| Calendar | `app/calendar.tsx` | Due days, paid/overdue markers. |
| Reminders | `app/reminders.tsx` | Upcoming, due and overdue reminders. |
| DTI detail | `app/decision.tsx` | Gauge, band guide, tips. |
| Reset password | `app/forgot.tsx` | One-way: email → code → new password → done. |
| Login | `app/login.tsx` | Routes incomplete profiles to onboarding. |

## 5. Backend endpoints

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Health check. |
| POST | `/api/register`, `/api/register/verify`, `/api/register/resend` | Registration + email code. |
| POST | `/api/login` | Log in. |
| POST | `/api/forgot-password`, `/api/reset-password/verify`, `/api/reset-password` | Password reset. |
| POST | `/api/profile`, `/api/profile/update`, `/api/profile/password` | Profile read/update/password. |
| GET | `/api/debt-policies` | Backend-owned rates and late-fee policies. |
| POST/GET | `/api/debts` | Create/list debts. |
| GET/PUT/DELETE | `/api/debts/:id` | Read/update/cancel a debt. |
| POST/GET | `/api/debts/:id/payments` | Log/list payments. |
| POST | `/api/affordability` | Affordability estimate. |
| GET | `/api/dti` | Current DTI + band. |
| GET | `/api/priority` | Avalanche/snowball order. |
| GET | `/api/reminders` | Upcoming/due/overdue reminders. |
| GET | `/api/calendar` | Month calendar events. |
| GET | `/api/report` | Report totals and payment history. |
| GET | `/api/calculator` | Affordability calculator preview. |

## 6. Notifications and reminders

All debt reminders use the title **`MyDebt Payment Reminder`**.

The in-app Reminders page:

- shows only **this month's upcoming due dates and overdue repayments**;
- removes a debt immediately after a payment is logged this month;
- excludes paid, deleted and not-yet-started debts;
- never shows overdue entries from previous months.

The red dot on the Home bell is driven by `constants/reminder-seen.ts`.
Each reminder is identified by `debtID + next_due`; opening the Reminders page
marks the current keys as seen in `AsyncStorage`, so the dot disappears until a
new reminder key appears.

Flow:

1. `app/(tabs)/home.tsx` calls `syncDebtReminders(debts, enabled, payments)`.
2. `constants/notifications.ts` schedules, for the next 6 months:
   - a reminder `reminderDaysBefore` before the due date,
   - a due-today reminder,
   - overdue follow-ups 1 and 3 days after the due date.
3. Months with a logged payment are skipped.
4. The soonest 60 notifications are kept (iOS limit is 64).
5. Logging a payment calls `cancelDebtMonthReminders(debtID, dueMonth)`.
6. `REMINDER_SCHEDULE_VERSION` marks the current schedule. On app start,
   `clearOldDebtReminders()` removes schedules from older versions.
7. Notification taps open `/payment-tracker` (or the relevant auth screen for codes).

## 7. Design system

- All rectangular surfaces (cards, buttons, text boxes, dialogs, tab bar) use
  `radius.base = 24` from `constants/mydebt.ts`.
- Pills, toggles, avatars and circular icons keep their circular radius.
- Money uses `formatRM()` and displays **two decimal places** by default.
- Use `T` from `mydebt-ui.tsx` for text (`serif` for headings, `mono` for numbers).
- Use `Card`, `ListCard`, `Row`, `Button`, `Field`, `ConfirmDialog` instead of
  recreating styles on each screen.
- `AppScreen` provides the glass header and keyboard-aware scrolling.
- All confirmations should use `ConfirmDialog` (horizontal actions when appropriate).

## 8. Common changes

| Task | Where |
| --- | --- |
| Change API address | `constants/api.ts` → `API_URL` |
| Change colours/fonts/radius | `constants/mydebt.ts` |
| Change DTI bands | `constants/mydebt.ts` and backend `/api/dti` |
| Change late fees/rates | `mydebt-api/server.js` → `DEBT_POLICIES` |
| Change reminder wording | `constants/notifications.ts` |
| Change tab bar | `app/(tabs)/_layout.tsx` |
| Change shared card/button/input | `components/mydebt-ui.tsx` |

## 9. Checks before finishing

```bash
npx tsc --noEmit
npx eslint app components constants
npx expo export --platform web --output-dir <temp-folder>
```
