# MyDebt

A student debt tracker built with Expo Router, React Native and an Express/MySQL API.

## Quick start

```bash
npm install
npx expo start -c
```

The backend lives in `C:\Users\User\mydebt-api`:

```bash
cd C:\Users\User\mydebt-api
npm start
```

## Documentation

- [PROJECT_GUIDE.md](./PROJECT_GUIDE.md) — project structure, business rules,
  API endpoints, notification flow and common changes.
- `app/` — screens (file-based routes).
- `components/mydebt-ui.tsx` — shared UI kit.
- `constants/` — API client, design tokens, session and notifications.
- `../mydebt-api/server.js` — backend routes and calculations.

## Before shipping

```bash
npx tsc --noEmit
npx eslint app components constants
```
