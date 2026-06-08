# Production Checklist

Use this checklist before sending the app to a client.

## Environment

Use `.env.production.example` as the hosting environment template.

Browser-safe variables:

```bash
VITE_SUPABASE_URL
VITE_SUPABASE_ANON_KEY
VITE_RESTAURANT_NAME
VITE_GOOGLE_REVIEW_URL
```

Server-only variables:

```bash
GEMINI_API_KEY
GEMINI_MODEL
OPENAI_API_KEY
OPENAI_MODEL
```

Never expose AI keys as `VITE_` variables.

## Build And Start

Production build:

```bash
npm.cmd run build
```

Production start:

```bash
npm.cmd start
```

Health check:

```text
/api/health
```

## Supabase

Confirm these exist:

- `restaurants.slug`
- `review_clicks`
- `review_page_visits`
- RLS enabled on all tables
- owners can only read their own restaurant analytics
- public users can read restaurant short-link details
- public users can insert visit/click events

## Mobile QA

Test on phone-sized screens:

- `/r/:slug` opens correctly
- star buttons are easy to tap
- Gemini generates reviews
- `Click, copy & open` redirects to Google
- QR code opens the same short link
- analytics counts update after refresh

## Deployment

For the current Express setup, easiest hosts are:

- Render
- Railway
- Fly.io
- DigitalOcean App Platform

Use:

```bash
npm install
npm run build
npm start
```

The Express server serves both `/api/*` and the built React app from `dist`.
