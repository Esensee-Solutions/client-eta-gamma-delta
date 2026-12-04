-- An account exists only while its sister does, so a sign-in link only ever goes to a sister.
--
-- Supabase emails a link to any address that has an account, whether or not anyone in
-- `members` still answers to it. Two things let an account exist without a sister: asking
-- Supabase for one directly (the sign-in page never does, but its public key lets anyone try),
-- and removing a sister, which left her account behind. Both end here.

-- Nobody signs herself up: an account is only made for an email a board already added, and
-- only if she doesn't have one yet. link_new_user then ties it to her row.
create function private.only_sisters_get_accounts() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.members where lower(email) = lower(new.email) and user_id is null) then
    raise exception 'Solo una hermana del directorio puede tener cuenta.';
  end if;
  return new;
end $$;
create trigger only_sisters_get_accounts before insert on auth.users
  for each row execute function private.only_sisters_get_accounts();

-- Removing a sister removes her account with her: she can't ask for a link any more, and
-- nothing of her sign-in is kept.
create function private.drop_account() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from auth.users where id = old.user_id;
  return null;
end $$;
create trigger drop_account after delete on public.members
  for each row when (old.user_id is not null) execute function private.drop_account();
