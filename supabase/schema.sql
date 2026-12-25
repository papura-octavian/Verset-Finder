-- Verset Finder — structura bazei de date pentru conturi (Supabase / Postgres).
-- Se rulează o singură dată în Supabase → SQL Editor. Aplicația folosește doar
-- cheia PUBLICĂ; accesul la date e oprit de regulile RLS de mai jos: fiecare
-- utilizator conectat vede și modifică doar rândurile lui, iar fără cont nu se
-- vede nimic.
--
-- Partea 1 (tabelele, RLS, ștergerea contului) a fost rulată la crearea
-- proiectului. Partea 2 (updated_at pus de server) s-a adăugat apoi, pentru
-- sincronizare — vezi lib/sync.js în aplicație.
-- Partea 3 (ștergeri reale + curățenia rândurilor goale + verificarea RLS)
-- trebuie rulată după actualizarea aplicației din 2026-11-29.
-- Partea 4 (limite de spațiu pe cont) se rulează o dată; e sigur de rulat din nou.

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

-- ============================== Partea 3 ==============================
-- Ștergeri reale (2026-11-29). Aplicația nu mai lasă în urmă rânduri „moarte":
-- o predică ștearsă și un verset rămas fără semn de carte, culoare și notă se
-- ȘTERG din tabel (DELETE). Celelalte dispozitive află de ștergere comparând
-- lista lor cu ce e în cont (vezi lib/sync.js) — nu mai e nevoie de „tombstones".
-- Se rulează o dată în SQL Editor; e sigur de rulat din nou.

-- 3a. Plasă de siguranță pentru versiunile vechi ale aplicației (tab-uri rămase
--     deschise): dacă trimit încă o predică cu deleted = true sau un verset gol,
--     serverul șterge rândul în loc să-l salveze. Rulează cu drepturile celui
--     conectat (NU security definer), deci regulile RLS se aplică și aici:
--     nimeni nu poate șterge rândurile altcuiva prin acest mecanism.
create or replace function public.sermons_drop_deleted() returns trigger
  language plpgsql set search_path = ''
  as $$
  begin
    if new.deleted then
      delete from public.sermons where id = new.id and user_id = new.user_id;
      return null; -- rândul nu se mai scrie
    end if;
    return new;
  end; $$;

create or replace function public.annotations_drop_empty() returns trigger
  language plpgsql set search_path = ''
  as $$
  begin
    if new.bookmarked_at is null and new.highlight is null and new.note is null then
      delete from public.annotations where user_id = new.user_id and verse_key = new.verse_key;
      return null;
    end if;
    return new;
  end; $$;

drop trigger if exists sermons_drop_deleted on public.sermons;
create trigger sermons_drop_deleted before insert on public.sermons
  for each row execute function public.sermons_drop_deleted();
drop trigger if exists annotations_drop_empty on public.annotations;
create trigger annotations_drop_empty before insert on public.annotations
  for each row execute function public.annotations_drop_empty();

-- 3b. Curățenia rândurilor rămase de la versiunea veche (o singură dată).
delete from public.sermons where deleted;
delete from public.annotations where bookmarked_at is null and highlight is null and note is null;

-- 3c. Verificare RLS (doar citește). Trebuie să apară, pentru fiecare tabel,
--     politica „doar ale mele" cu cmd = ALL (acoperă și DELETE) și
--     qual = (( SELECT auth.uid() AS uid) = user_id).
select tablename, policyname, cmd, roles, qual, with_check
  from pg_policies
 where schemaname = 'public' and tablename in ('sermons', 'annotations', 'settings');

-- Doar dacă verificarea de mai sus NU arată politica „doar ale mele" (cmd ALL)
-- pe un tabel, adaugă regula de ștergere pentru el (scoate „--" din față):
-- create policy "sterg doar ale mele" on public.sermons     for delete to authenticated using ((select auth.uid()) = user_id);
-- create policy "sterg doar ale mele" on public.annotations for delete to authenticated using ((select auth.uid()) = user_id);
--
-- Coloana `deleted` din `sermons` rămâne deocamdată (o trimit versiunile vechi);
-- aplicația nouă n-o mai folosește. Se poate scoate mai târziu.

-- ============================== Partea 4 ==============================
-- Limite de spațiu (2026-12-25). Baza de date e una singură pentru toți: fără
-- limite, un singur cont o poate umple și nimeni nu mai poate salva.
--   setări: 256 KB · predici: 20 MB pe cont · adnotări: 10 MB pe cont
--   (cât ocupă pe disc, după compresie — adică mii de predici obișnuite)
-- Se rulează o dată în SQL Editor; e sigur de rulat din nou. Nu șterge nimic.

-- 4a. `not valid` = se aplică la scrierile de acum înainte, fără să verifice
--     rândurile vechi (deci nu poate eșua din cauza lor).
alter table public.settings drop constraint if exists settings_data_size;
alter table public.settings add constraint settings_data_size
  check (octet_length(data::text) <= 262144) not valid;

-- 4b. Suma se verifică o dată pe comandă, DUPĂ scriere: așa se poate modifica
--     o predică existentă cât timp totalul rămâne sub limită. (Un trigger
--     „before insert" cu număr maxim ar bloca și editările: aplicația salvează
--     cu upsert, care îl pornește și când rândul există deja.)
--     Rulează cu drepturile celui conectat, deci numără doar rândurile lui.
--     Lacătul face ca două cereri simultane ale aceluiași cont să se aștepte.
--     Ștergerea nu e verificată: dintr-un cont plin se poate șterge oricând.
create or replace function public.check_quota() returns trigger
  language plpgsql set search_path = ''
  as $$
  declare
    me   uuid := (select auth.uid());
    used bigint;
  begin
    if me is null then return null; end if; -- administrare, nu un utilizator
    perform pg_advisory_xact_lock(hashtextextended(me::text, 0));
    if tg_table_name = 'sermons' then
      select sum(pg_column_size(body) + 200) into used from public.sermons where user_id = me;
      if used > 20 * 1024 * 1024 then raise exception 'quota_sermons'; end if;
    else
      select sum(coalesce(pg_column_size(note), 0) + 150) into used from public.annotations where user_id = me;
      if used > 10 * 1024 * 1024 then raise exception 'quota_annotations'; end if;
    end if;
    return null;
  end; $$;

drop trigger if exists sermons_quota on public.sermons;
create trigger sermons_quota after insert or update on public.sermons
  for each statement execute function public.check_quota();
drop trigger if exists annotations_quota on public.annotations;
create trigger annotations_quota after insert or update on public.annotations
  for each statement execute function public.check_quota();
