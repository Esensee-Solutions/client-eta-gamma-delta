-- Archivo Histórico: a sister's whole trajectory in the Eta — the positions and committees she
-- has served, in any chapter, Zona or the Directiva General — and the Sorora del Año award. Kept
-- once, by hand, by the board of whichever chapter/Zona/Directiva General the entry belongs to:
-- it reaches back to 1928, long before this database existed, the same way the sisters already
-- keep it in their own archive. A past president's name links to her one profile; nothing here is
-- ever copied into a chapter's own list.

-- Where she pledged: fixed at initiation, unlike group_id (her current chapter or Zona), so her
-- trajectory still says so after she moves, and so a chapter's "Wall of Sisters" can find her.
alter table public.members add column pledge_chapter text references public.groups (id);
create index members_pledge_chapter_idx on public.members (pledge_chapter);

create table public.service_history (
  id         uuid primary key default gen_random_uuid(),
  member_id  uuid not null references public.members (id) on delete cascade,
  group_id   text references public.groups (id),              -- null: the Directiva General
  kind       text not null check (kind in ('position', 'committee')),
  label      text not null check (char_length(label) between 1 and 120),  -- 'Presidenta', 'Comité Custodia'
  started    int not null check (started between 1928 and 2100),
  ended      int check (ended between 1928 and 2100),
  created_at timestamptz not null default now()
);
create index service_history_member_idx on public.service_history (member_id);
create index service_history_group_idx  on public.service_history (group_id);

create table public.awards (
  id         uuid primary key default gen_random_uuid(),
  member_id  uuid not null references public.members (id) on delete cascade,
  group_id   text not null references public.groups (id),
  award      text not null default 'sorora_del_ano' check (award in ('sorora_del_ano')),
  year       int not null check (year between 1928 and 2100),
  created_at timestamptz not null default now()
);
create index awards_member_idx on public.awards (member_id);
create index awards_group_idx  on public.awards (group_id);

alter table public.service_history enable row level security;
alter table public.awards          enable row level security;

-- Every sister sees the whole Archivo Histórico; only the board of the entry's own chapter/Zona
-- (or the Directiva General, whose entries carry group_id null) keeps it.
create policy "sisters see service history" on public.service_history for select to authenticated
  using ((select private.my_member_id()) is not null);
create policy "boards add service history" on public.service_history for insert to authenticated
  with check (private.admin_of(group_id));
create policy "boards edit service history" on public.service_history for update to authenticated
  using (private.admin_of(group_id)) with check (private.admin_of(group_id));
create policy "boards remove service history" on public.service_history for delete to authenticated
  using (private.admin_of(group_id));

create policy "sisters see awards" on public.awards for select to authenticated
  using ((select private.my_member_id()) is not null);
create policy "boards add awards" on public.awards for insert to authenticated
  with check (private.admin_of(group_id));
create policy "boards edit awards" on public.awards for update to authenticated
  using (private.admin_of(group_id)) with check (private.admin_of(group_id));
create policy "boards remove awards" on public.awards for delete to authenticated
  using (private.admin_of(group_id));

-- A chapter or Zona's own history text and founding year, kept by its own board (groups already
-- lets every sister read every column; this adds who may change them).
alter table public.groups add column founded_year int check (founded_year between 1900 and 2100);
alter table public.groups add column history text check (char_length(history) <= 4000);
create policy "boards edit own group" on public.groups for update to authenticated
  using (private.admin_of(id)) with check (private.admin_of(id));

-- pledge_chapter joins the fields only a board changes; the trigger (private.guard_member_update,
-- defined in 20261124140000_directorio.sql) is replaced here to guard it too.
create or replace function private.guard_member_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  if new.user_id is distinct from old.user_id and current_user = 'authenticated' then
    raise exception 'El acceso de una hermana no se cambia a mano.';
  end if;
  if new.group_id is distinct from old.group_id
     and coalesce(current_setting('app.moving', true), '') <> 'on'
     and not private.is_general() then
    raise exception 'Para cambiar a una hermana de capítulo o Zona, usa "Mover".';
  end if;
  if not private.admin_of(old.group_id) and (
       new.email           is distinct from old.email or
       new.status          is distinct from old.status or
       new.pledge_class    is distinct from old.pledge_class or
       new.pledge_chapter  is distinct from old.pledge_chapter or
       new.position        is distinct from old.position or
       new.group_id        is distinct from old.group_id or
       new.first_name      is distinct from old.first_name or
       new.last_name       is distinct from old.last_name) then
    raise exception 'Ese dato solo lo cambia la directiva.';
  end if;
  return new;
end $$;

-- directory() gains pledge_chapter (it already carries photo_at, added in 20261124160000_fotos.sql).
-- Adding a column changes the function's row type, which Postgres won't let create-or-replace do,
-- so it's dropped and recreated.
drop function public.directory();
create function public.directory() returns table (
  id uuid, first_name text, last_name text, group_id text, status text,
  pledge_class text, pledge_chapter text, "position" text, major text, grad_year int, bio text,
  phone text, email text, city text, birthday date, instagram text, employer text,
  is_me boolean, can_edit boolean, has_login boolean, photo_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select m.id, m.first_name, m.last_name, m.group_id, m.status,
         m.pledge_class, m.pledge_chapter, m.position, m.major, m.grad_year, m.bio,
         case when v.sees or not ('phone'     = any (m.hidden)) then m.phone     end,
         case when v.sees or not ('email'     = any (m.hidden)) then m.email     end,
         case when v.sees or not ('city'      = any (m.hidden)) then m.city      end,
         case when v.sees or not ('birthday'  = any (m.hidden)) then m.birthday  end,
         case when v.sees or not ('instagram' = any (m.hidden)) then m.instagram end,
         case when v.sees or not ('employer'  = any (m.hidden)) then m.employer  end,
         m.user_id = (select auth.uid()),
         v.sees,
         m.user_id is not null,
         m.photo_at
  from public.members m
  cross join lateral (select (m.user_id = (select auth.uid()) or private.admin_of(m.group_id)) as sees) v
  where (select private.my_member_id()) is not null
  order by m.last_name, m.first_name
$$;
revoke execute on function public.directory() from public, anon;
grant execute on function public.directory() to authenticated;
