-- The lists a board chooses from when it adds to a sister's trajectory: the names of the
-- positions, committees and recognitions the Eta gives. The boards keep them, so a new award or
-- title never waits on a change to the site.
--
-- A name is the whole sorority's (group_id null, kept by the Directiva General) or one chapter
-- or Zona's own (kept by its board). The lists are choices, not links: an entry in the Archivo
-- Histórico keeps the name it was recorded under, so taking a name off a list changes nothing
-- already written.
create table public.titles (
  id         bigint generated always as identity primary key,  -- also the order they were added in
  kind       text not null check (kind in ('position', 'committee', 'award')),
  label      text not null check (label = btrim(label) and char_length(label) between 1 and 80),
  group_id   text references public.groups (id) on delete cascade,  -- null: the whole sorority
  fixed      boolean not null default false,  -- the directory's own pages find entries by these names
  created_at timestamptz not null default now()
);
create unique index titles_once on public.titles (kind, coalesce(group_id, ''), lower(label));
create index titles_group_idx on public.titles (group_id);

alter table public.titles enable row level security;

-- Every sister sees the lists; a board adds to and removes from its own chapter or Zona's, the
-- Directiva General from any of them and from the sorority's. Nobody removes the fixed names.
create policy "sisters see titles" on public.titles for select to authenticated
  using ((select private.my_member_id()) is not null);
create policy "boards add titles" on public.titles for insert to authenticated
  with check (private.admin_of(group_id) and not fixed);
create policy "boards remove titles" on public.titles for delete to authenticated
  using (private.admin_of(group_id) and not fixed);

-- The names every chapter and Zona starts with. A chapter's page finds its past presidents,
-- past resident members and Sorora del Año by name, so those three stay.
insert into public.titles (kind, label, fixed) values
  ('position', 'Presidenta', true),
  ('position', 'Vicepresidenta', false),
  ('position', 'Secretaria', false),
  ('position', 'Tesorera', false),
  ('position', 'Miembro Residente', true),
  ('award', 'Sorora del Año', true);
-- Whatever the archive already names is a choice too.
insert into public.titles (kind, label)
  select kind, min(label) from public.service_history group by kind, lower(label)
  on conflict do nothing;

-- A recognition is kept under its name, the way a position is, so there can be more than one
-- kind. The Directiva General can give one too (group_id null), as it can name a position.
alter table public.awards drop constraint awards_award_check;
alter table public.awards alter column award set default 'Sorora del Año';
update public.awards set award = 'Sorora del Año' where award = 'sorora_del_ano';
alter table public.awards add constraint awards_award_check
  check (award = btrim(award) and char_length(award) between 1 and 80);
alter table public.awards alter column group_id drop not null;
alter table public.awards drop constraint awards_once;
alter table public.awards add constraint awards_once unique nulls not distinct (member_id, group_id, award, year);
