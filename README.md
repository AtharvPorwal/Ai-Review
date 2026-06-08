# AI Review React App

A single-page React app for restaurant QR codes. Guests choose a star rating, receive five AI-style review suggestions, click one suggestion, copy it to their clipboard, and get redirected to the restaurant's Google review page.

## Run locally

```bash
npm install
npm run dev:full
```

On Windows PowerShell, use:

```bash
npm.cmd install
npm.cmd run dev:full
```

## Configure a restaurant

Create `.env` from `.env.example`:

```bash
VITE_RESTAURANT_NAME="Soul Crust"
VITE_GOOGLE_REVIEW_URL="https://www.google.com/maps/place/Soul+Crust/@24.0761113,75.0699827,21z/data=!4m8!3m7!1s0x39642d000489aaf9:0x849d872b5e4d4dbb!8m2!3d24.0761114!4d75.0702804!9m1!1b1!16s%2Fg%2F11y485240z?entry=ttu&g_ep=EgoyMDI2MDYwMS4wIKXMDSoASAFQAw%3D%3D"
VITE_SUPABASE_URL="https://your-project.supabase.co"
VITE_SUPABASE_ANON_KEY="your-anon-key"
OPENAI_API_KEY="your-openai-api-key"
OPENAI_MODEL="gpt-4.1-mini"
GEMINI_API_KEY="your-gemini-api-key"
GEMINI_MODEL="gemini-2.5-flash"
```

You can also pass restaurant details from a QR code:

```text
https://your-domain.com/?restaurant=Your%20Restaurant&reviewUrl=https%3A%2F%2Fg.page%2Fr%2FYOUR_GOOGLE_PLACE_ID%2Freview
```

## Supabase setup

Supabase is used for restaurant owner login and restaurant storage.

1. Create a Supabase project.
2. Go to Project Settings > API and copy the Project URL and anon public key into `.env`.
3. Go to SQL Editor and run:

```sql
create table public.restaurants (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  slug text not null unique,
  google_review_url text not null,
  created_at timestamptz not null default now()
);

alter table public.restaurants enable row level security;

create policy "Owners can read their restaurants"
on public.restaurants
for select
to authenticated
using ((select auth.uid()) = owner_id);

create policy "Anyone can read restaurant short links"
on public.restaurants
for select
to anon, authenticated
using (true);

create policy "Owners can create restaurants"
on public.restaurants
for insert
to authenticated
with check ((select auth.uid()) = owner_id);

create policy "Owners can update their restaurants"
on public.restaurants
for update
to authenticated
using ((select auth.uid()) = owner_id)
with check ((select auth.uid()) = owner_id);

create policy "Owners can delete their restaurants"
on public.restaurants
for delete
to authenticated
using ((select auth.uid()) = owner_id);

-- Migration for existing projects created before short links.
alter table public.restaurants add column if not exists slug text;

update public.restaurants
set slug = lower(regexp_replace(name, '[^a-zA-Z0-9]+', '-', 'g')) || '-' || substring(id::text from 1 for 4)
where slug is null or slug = '';

alter table public.restaurants alter column slug set not null;

create unique index if not exists restaurants_slug_key on public.restaurants(slug);

create table public.review_clicks (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  rating integer check (rating between 1 and 5),
  created_at timestamptz not null default now()
);

alter table public.review_clicks enable row level security;

create policy "Guests can create review clicks"
on public.review_clicks
for insert
to anon, authenticated
with check (true);

create policy "Owners can read review clicks for their restaurants"
on public.review_clicks
for select
to authenticated
using (
  exists (
    select 1
    from public.restaurants
    where restaurants.id = review_clicks.restaurant_id
      and restaurants.owner_id = (select auth.uid())
  )
);

create table public.review_page_visits (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.review_page_visits enable row level security;

create policy "Guests can create review page visits"
on public.review_page_visits
for insert
to anon, authenticated
with check (true);

create policy "Owners can read review page visits for their restaurants"
on public.review_page_visits
for select
to authenticated
using (
  exists (
    select 1
    from public.restaurants
    where restaurants.id = review_page_visits.restaurant_id
      and restaurants.owner_id = (select auth.uid())
  )
);
```

Restart the dev server after changing `.env`.

### Existing project short-link migration

If your Supabase project already has the `restaurants`, `review_clicks`, and `review_page_visits` tables, run only this SQL to add clean short links:

```sql
alter table public.restaurants add column if not exists slug text;

update public.restaurants
set slug = lower(regexp_replace(name, '[^a-zA-Z0-9]+', '-', 'g')) || '-' || substring(id::text from 1 for 4)
where slug is null or slug = '';

alter table public.restaurants alter column slug set not null;

create unique index if not exists restaurants_slug_key on public.restaurants(slug);

create policy "Anyone can read restaurant short links"
on public.restaurants
for select
to anon, authenticated
using (true);
```

## Admin dashboard

Open:

```text
http://127.0.0.1:5173/admin
```

The admin dashboard lets restaurant owners add restaurant names and Google review links.

The admin dashboard now requires restaurant owner login and saves restaurants to Supabase.

Each restaurant row includes a `QR` button. Use it to preview and download a PNG QR code for that restaurant's customer review page.

Customer links now use short URLs like:

```text
https://yourdomain.com/r/soul-crust-a1b2
```

Each generated customer link includes a `restaurantId`. When a guest opens the link, the app records one row in `review_page_visits`. When a guest clicks `Click, copy & open`, the app records one row in `review_clicks`.

Each restaurant row has a `Dashboard` button. The dashboard shows:

- links opened
- review clicks
- click rate
- date-wise opened/clicked counts
- PDF export through the browser print dialog

## AI review generation

The React app calls the local server endpoint:

```text
POST /api/generate-reviews
```

The server can use OpenAI or Gemini to generate five unique reviews based on:

- restaurant name
- selected star rating
- a random seed for fresh wording

Keep `OPENAI_API_KEY` and `GEMINI_API_KEY` only in `.env` on the server side. Do not add them as `VITE_` variables.

Provider order:

1. OpenAI if `OPENAI_API_KEY` is set
2. Gemini if `GEMINI_API_KEY` is set
3. Local fallback reviews

## Production

For production, deploy both parts:

- Frontend: React/Vite static app
- Backend: Node/Express API in `server/index.js`

Good hosting options include Render, Railway, Fly.io, DigitalOcean App Platform, or a VPS. Set these environment variables on the server:

```bash
OPENAI_API_KEY="your-openai-api-key"
OPENAI_MODEL="gpt-4.1-mini"
GEMINI_API_KEY="your-gemini-api-key"
GEMINI_MODEL="gemini-2.5-flash"
VITE_SUPABASE_URL="..."
VITE_SUPABASE_ANON_KEY="..."
```

Production checklist: [docs/production-checklist.md](docs/production-checklist.md)
