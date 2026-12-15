-- What the Directiva General asked for when it saw the demo (9 December 2026).
--
-- 1. Nobody leaves the directory for being inactive. It is the Eta's record of every sorora, as
--    the old card file was: a sorora is activa, inactiva (she didn't pay this year's cuota; she
--    stays in her chapter or Zona) or in the Capítulo Eterno (she passed away). The only sorora
--    removed is one who resigned, and only the Directiva General removes her.
-- 2. The Archivo Histórico is kept by the Directiva General and its Encargada del Archivo
--    Histórico (`archivists`), not by each chapter's or Zona's board: they write every sorora's
--    trajectory, the recognitions and the lists to choose from. A board still runs its own
--    sororas, names its next board and keeps its page's history.
-- 3. The lists reach back to before the directory: an entry can name a sorora who isn't in it
--    (yet), the way the archive printed her name; and a sorora of the Capítulo Eterno whose chapter
--    nobody recorded can be in it without one.
-- 4. A board that corrects a sorora's email closes the way in tied to the old one, so her
--    invitation can go to the new one. A sorora in the Capítulo Eterno has no way in at all.

-- 1. Activa, inactiva, Capítulo Eterno. 'alumna' meant "in a Zona", which her Zona already says;
-- whoever still sends it (the live demo, until this ships) gets 'activa'.
-- The guard on edits (only a board changes a status) would refuse this one; it is the database's own.
alter table public.members drop constraint members_status_check;
alter table public.members disable trigger guard_member_update;
update public.members set status = 'activa' where status = 'alumna';
alter table public.members enable trigger guard_member_update;
alter table public.members add constraint members_status_check check (status in ('activa', 'inactiva', 'eterna'));

create function private.fix_legacy_status() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'alumna' then new.status := 'activa'; end if;
  return new;
end $$;
-- Named to run before guard_member_* (triggers run in name order).
create trigger fix_legacy_status before insert or update on public.members
  for each row execute function private.fix_legacy_status();

-- 3. A sorora of the Capítulo Eterno may have no chapter or Zona on record; nobody else may.
alter table public.members alter column group_id drop not null;
alter table public.members add constraint members_group_or_eterna check (group_id is not null or status = 'eterna');

-- 2. The Encargada del Archivo Histórico. The Directiva General names her.
create table public.archivists (
  member_id  uuid primary key references public.members (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.archivists enable row level security;
create policy "sisters see who keeps the archive" on public.archivists for select to authenticated
  using ((select private.my_member_id()) is not null);
create policy "the Directiva General names the archive" on public.archivists for insert to authenticated
  with check (private.is_general());
create policy "the Directiva General unnames the archive" on public.archivists for delete to authenticated
  using (private.is_general());

-- Does the caller keep the Archivo Histórico? The Directiva General or its Encargada.
create function private.keeps_archive() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_general() or exists (
    select 1 from public.archivists a join public.members m on m.id = a.member_id
    where m.user_id = (select auth.uid()))
$$;
grant execute on function private.keeps_archive() to authenticated;

-- Who runs this sorora's row: her board (the Directiva General runs every board's), and, for a
-- sorora of the Capítulo Eterno with no chapter on record, the archive too.
create function private.runs_member(g text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.admin_of(g) or (g is null and private.keeps_archive())
$$;
grant execute on function private.runs_member(text) to authenticated;

drop policy "own row or board" on public.members;
create policy "own row or board" on public.members for select to authenticated
  using (user_id = (select auth.uid()) or private.runs_member(group_id));
drop policy "edit own row or board" on public.members;
create policy "edit own row or board" on public.members for update to authenticated
  using (user_id = (select auth.uid()) or private.runs_member(group_id))
  with check (user_id = (select auth.uid()) or private.runs_member(group_id));
drop policy "boards add" on public.members;
create policy "boards add" on public.members for insert to authenticated
  with check (private.runs_member(group_id));
-- 1. Only a sorora who resigned is removed, and only by the Directiva General (or, for a record
-- of the Capítulo Eterno with no chapter, by the archive that added it).
drop policy "boards remove" on public.members;
create policy "the Directiva General removes" on public.members for delete to authenticated
  using (private.is_general() or (group_id is null and private.keeps_archive()));

-- The fields only a board changes, as before, now also kept by the archive for a record with no
-- chapter. 4. A new email, or the Capítulo Eterno, closes her old way in: the row lets go of the
-- account here, and drop_old_account (below) removes it.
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
  if not private.runs_member(old.group_id) and (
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
  if old.user_id is not null and new.user_id is not distinct from old.user_id
     and (lower(new.email) is distinct from lower(old.email) or new.status = 'eterna') then
    new.user_id := null;
  end if;
  return new;
end $$;

create function private.drop_old_account() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from auth.users where id = old.user_id;
  return null;
end $$;
create trigger drop_old_account after update on public.members
  for each row when (old.user_id is not null and new.user_id is null) execute function private.drop_old_account();

-- 4. No account, no invitation and no sign-in link for a sorora of the Capítulo Eterno.
create or replace function private.only_sisters_get_accounts() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.members
                 where lower(email) = lower(new.email) and user_id is null and status <> 'eterna') then
    raise exception 'Solo una hermana del directorio puede tener cuenta.';
  end if;
  return new;
end $$;

create or replace function private.link_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.members set user_id = new.id
  where lower(email) = lower(new.email) and user_id is null and status <> 'eterna';
  return new;
end $$;

create or replace function public.can_invite(p_member uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members m
                 where m.id = p_member and m.status <> 'eterna' and private.admin_of(m.group_id))
$$;

-- Moving a sorora to her Zona no longer changes her status: she is as activa there as before.
create or replace function public.move_member(p_member uuid, p_to text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_from text;
begin
  select group_id into v_from from public.members where id = p_member;
  if v_from is null then raise exception 'No encontramos a esa hermana.'; end if;
  if not private.admin_of(v_from) then
    raise exception 'Solo la directiva de su capítulo o Zona, o la Directiva General, puede moverla.';
  end if;
  if not exists (select 1 from public.groups where id = p_to) then
    raise exception 'Ese capítulo o Zona no existe.';
  end if;
  if v_from = p_to then return; end if;

  perform set_config('app.moving', 'on', true);
  update public.members set group_id = p_to where id = p_member;
  perform set_config('app.moving', 'off', true);

  insert into public.moves (member_id, from_group, to_group, moved_by)
  values (p_member, v_from, p_to, private.my_member_id());
end $$;

-- The directory: the archive also sees in full, and may edit, a record of the Capítulo Eterno
-- with no chapter. Same columns as before.
create or replace function public.directory() returns table (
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
  cross join lateral (select (m.user_id = (select auth.uid()) or private.runs_member(m.group_id)) as sees) v
  where (select private.my_member_id()) is not null
  order by m.last_name, m.first_name
$$;

-- 3. An entry in the Archivo Histórico names a sorora in the directory (member_id) or, until
-- she is in it, the name the archive recorded (name). Two sororas without a profile can hold the
-- same medal the same year, so the name is part of what makes an entry unique.
alter table public.service_history alter column member_id drop not null;
alter table public.service_history add column name text check (name = btrim(name) and char_length(name) between 1 and 120);
alter table public.service_history add constraint service_history_who check (member_id is not null or name is not null);
alter table public.service_history drop constraint service_history_once;
alter table public.service_history add constraint service_history_once
  unique nulls not distinct (member_id, name, group_id, kind, label, started);
alter table public.awards alter column member_id drop not null;
alter table public.awards add column name text check (name = btrim(name) and char_length(name) between 1 and 120);
alter table public.awards add constraint awards_who check (member_id is not null or name is not null);
alter table public.awards drop constraint awards_once;
alter table public.awards add constraint awards_once unique nulls not distinct (member_id, name, group_id, award, year);

-- 2. The archive, not each board, writes the Archivo Histórico.
drop policy "boards add service history" on public.service_history;
drop policy "boards edit service history" on public.service_history;
drop policy "boards remove service history" on public.service_history;
create policy "the archive adds service history" on public.service_history for insert to authenticated
  with check (private.keeps_archive());
create policy "the archive edits service history" on public.service_history for update to authenticated
  using (private.keeps_archive()) with check (private.keeps_archive());
create policy "the archive removes service history" on public.service_history for delete to authenticated
  using (private.keeps_archive());

drop policy "boards add awards" on public.awards;
drop policy "boards edit awards" on public.awards;
drop policy "boards remove awards" on public.awards;
create policy "the archive adds awards" on public.awards for insert to authenticated
  with check (private.keeps_archive());
create policy "the archive edits awards" on public.awards for update to authenticated
  using (private.keeps_archive()) with check (private.keeps_archive());
create policy "the archive removes awards" on public.awards for delete to authenticated
  using (private.keeps_archive());

drop policy "boards add titles" on public.titles;
drop policy "boards remove titles" on public.titles;
create policy "the archive adds titles" on public.titles for insert to authenticated
  with check (private.keeps_archive() and not fixed);
create policy "the archive removes titles" on public.titles for delete to authenticated
  using (private.keeps_archive() and not fixed);

-- A chapter or Zona's page history: its own board, as before, and the archive.
drop policy "boards edit own group" on public.groups;
create policy "boards and the archive edit a group" on public.groups for update to authenticated
  using (private.admin_of(id) or private.keeps_archive())
  with check (private.admin_of(id) or private.keeps_archive());

-- The Directiva General's positions, as the Eta names them, and its medals: the three of the
-- Cuadro de Honor (instituted in 1959) and the Medalla Iris Gelpí (created in 1984–1985).
-- They are spelled as the Eta spells them. "Presidenta General" and the three medals are fixed:
-- the Listados page finds the Directiva General's past presidents and the Cuadro de Honor by them.
insert into public.titles (kind, label, fixed) values
  ('position', 'Presidenta General', true),
  ('position', 'Vice-Presidenta General', false),
  ('position', 'Vice-Presidenta Isla', false),
  ('position', 'Secretaria General', false),
  ('position', 'Sub-Secretaria General', false),
  ('position', 'Secretaria de Actas y Reglamento', false),
  ('position', 'Tesorera General', false),
  ('position', 'Sub-Tesorera General', false),
  ('position', 'Editora General', false),
  ('position', 'Encargada del Archivo Histórico', false),
  ('award', 'Medalla de Excelencia', true),
  ('award', 'Medalla de Honor', true),
  ('award', 'Medalla de Servicios Distinguidos', true),
  ('award', 'Medalla Iris Gelpí', false)
on conflict do nothing;
