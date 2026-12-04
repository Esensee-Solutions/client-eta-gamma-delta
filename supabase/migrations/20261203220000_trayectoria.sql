-- A sister's trajectory, kept from her profile: the board of a chapter or Zona now adds and removes
-- the positions, committees and Sorora del Año she earned there, and the Directiva General does it
-- for anyone, its own positions included. Who may write an entry was already decided in
-- 20261203120000_historia.sql (the board of the entry's own chapter or Zona, or the Directiva
-- General) and doesn't change here. This adds what a record needs once it's typed into a form
-- instead of loaded once by hand: no entry that ends before it starts, and no entry saved twice.
alter table public.service_history
  add constraint service_history_years check (ended is null or ended >= started),
  add constraint service_history_once unique nulls not distinct (member_id, group_id, kind, label, started);

alter table public.awards
  add constraint awards_once unique (member_id, group_id, award, year);
