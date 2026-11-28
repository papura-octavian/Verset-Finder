-- Verset Finder — structura bazei de date pentru conturi (Supabase / Postgres).
-- Se rulează o singură dată în Supabase → SQL Editor. Aplicația folosește doar
-- cheia PUBLICĂ; accesul la date e oprit de regulile RLS de mai jos: fiecare
-- utilizator conectat vede și modifică doar rândurile lui, iar fără cont nu se
-- vede nimic.
--
-- Partea 1 (tabelele, RLS, ștergerea contului) a fost rulată la crearea
-- proiectului. Partea 2 (updated_at pus de server) s-a adăugat apoi, pentru
-- sincronizare — vezi lib/sync.js în aplicație.

-- ============================== Partea 1 ==============================

-- Predicile
create table public.sermons (
  id          uuid primary key,
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  title       text not null default '' check (length(title) <= 300),
  body        text not null default '' check (length(body) <= 1000000),
  print_note  text check (length(print_note) <= 300),
  sort_order  double precision not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted     boolean not null default false   -- ștergere sincronizabilă
);

-- Semne de carte, evidențieri și notițe: un rând per verset (ex. "jo.3.16")
create table public.annotations (
  user_id       uuid not null default auth.uid() references auth.users on delete cascade,
  verse_key     text not null check (length(verse_key) <= 20),
  bookmarked_at timestamptz,
  collection    text check (length(collection) <= 100),
  highlight     text check (length(highlight) <= 20),
  note          text check (length(note) <= 10000),
  updated_at    timestamptz not null default now(),
  primary key (user_id, verse_key)
);

-- Setările (temă, traducere, preferințe) ca un singur obiect JSON
create table public.settings (
  user_id    uuid primary key default auth.uid() references auth.users on delete cascade,
  data       jsonb not null default '{}',
  updated_at timestamptz not null default now()
);

create index on public.sermons (user_id, updated_at);
create index on public.annotations (user_id, updated_at);

-- Securitatea: fiecare vede și modifică DOAR rândurile lui
alter table public.sermons     enable row level security;
alter table public.annotations enable row level security;
alter table public.settings    enable row level security;

create policy "doar ale mele" on public.sermons     for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "doar ale mele" on public.annotations for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "doar ale mele" on public.settings    for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Acces explicit: doar utilizatorii conectați, doar pe tabelele noastre
grant select, insert, update, delete on public.sermons, public.annotations, public.settings to authenticated;
revoke all on public.sermons, public.annotations, public.settings from anon;

-- Ștergerea contului (și, prin cascadă, a tuturor datelor)
create function public.delete_my_account() returns void
  language sql security definer set search_path = ''
  as $$ delete from auth.users where id = auth.uid(); $$;
revoke execute on function public.delete_my_account() from public, anon;
grant  execute on function public.delete_my_account() to authenticated;

-- ============================== Partea 2 ==============================
-- `updated_at` îl pune MEREU serverul (la inserare și la fiecare modificare),
-- ca sincronizarea să nu depindă de ceasul telefonului / calculatorului.

create or replace function public.touch_updated_at() returns trigger
  language plpgsql set search_path = ''
  as $$ begin new.updated_at = now(); return new; end; $$;

create trigger sermons_touch     before insert or update on public.sermons     for each row execute function public.touch_updated_at();
create trigger annotations_touch before insert or update on public.annotations for each row execute function public.touch_updated_at();
create trigger settings_touch    before insert or update on public.settings    for each row execute function public.touch_updated_at();
