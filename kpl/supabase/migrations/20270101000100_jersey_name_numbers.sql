-- Jersey names may include numbers, for example "ROCKY 7" or "MSD07".
-- Still up to 15 characters: letters, numbers, spaces, dots, hyphens and
-- apostrophes, starting with a letter or number.

alter table public.players drop constraint if exists players_jersey_name_check;
alter table public.players
  add constraint players_jersey_name_check
  check (jersey_name is null or jersey_name ~ '^[A-Z0-9][A-Z0-9 .''-]{0,14}$');
