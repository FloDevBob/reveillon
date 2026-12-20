-- Mode jeu : un invité qui a choisi une ÉQUIPE (et non un prénom) doit pouvoir déposer ses photos.
-- La règle du bucket `photos` ne regardait que les prénoms réservés (party_names), d'où « La photo n'est pas partie ».
-- Même règle qu'avant, en acceptant aussi les membres d'une équipe (party_team_members).

create or replace function private.can_upload_photo(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
     and (storage.foldername(p_path))[2] = auth.uid()::text
     and array_length(storage.foldername(p_path), 1) = 2
     and exists (
       select 1
       from public.parties p
       where p.id::text = (storage.foldername(p_path))[1]
         and p.status <> 'closed'
         and (
           exists (select 1 from public.party_names n where n.party_id = p.id and n.claimed_by = auth.uid())
           or exists (select 1 from public.party_team_members t where t.party_id = p.id and t.member = auth.uid())
         )
     )
$$;
revoke all on function private.can_upload_photo(text) from public;
grant execute on function private.can_upload_photo(text) to authenticated;
