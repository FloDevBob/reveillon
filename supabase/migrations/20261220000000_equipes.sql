-- Mode jeu : les invités choisissent leur ÉQUIPE (partagée par plusieurs téléphones), pas un prénom.
-- Les envois sont signés du nom de l'équipe (author_name), que l'appli Mac reconnaît.

create table public.party_team_members (
  party_id  uuid not null references public.parties (id) on delete cascade,
  member    uuid not null,
  team      text not null check (char_length(btrim(team)) between 1 and 40),
  joined_at timestamptz not null default now(),
  primary key (party_id, member)
);
alter table public.party_team_members enable row level security;
-- Aucune politique pour les invités : ils passent par claim_team. L'organisateur lit les membres de ses soirées.
create policy "organisateur : lecture des équipes" on public.party_team_members
  for select to authenticated using (private.owns_party(party_id));

-- Équipe choisie par l'invité dans cette soirée (null s'il n'en a pas choisi).
create function private.my_team(p_party uuid, p_uid uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select t.team from public.party_team_members t where t.party_id = p_party and t.member = p_uid
$$;
revoke all on function private.my_team(uuid, uuid) from public;

-- claim_team(code, équipe) : rejoint une équipe de la soirée (ou en change). Plusieurs invités par équipe.
create function public.claim_team(p_code text, p_team text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_uid();
  v_party public.parties := private.party_by_code(p_code);
begin
  if v_party.status = 'closed' then
    raise exception 'party_closed' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from jsonb_array_elements(coalesce(v_party.settings -> 'teams', '[]'::jsonb)) t
    where t ->> 'name' = p_team
  ) then
    raise exception 'name_unknown' using errcode = 'P0001';
  end if;
  insert into public.party_team_members (party_id, member, team)
  values (v_party.id, v_uid, p_team)
  on conflict (party_id, member) do update set team = excluded.team, joined_at = now();
  return jsonb_build_object('name', p_team);
end;
$$;
revoke all on function public.claim_team(text, text) from public, anon;
grant execute on function public.claim_team(text, text) to authenticated;

create or replace function public.join_party(p_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_uid();
  v_party public.parties := private.party_by_code(p_code);
  v_my_name text;
begin
  select n.name into v_my_name
  from public.party_names n
  where n.party_id = v_party.id and n.claimed_by = v_uid;
  -- Mode jeu : l'invité a choisi une équipe (partagée), pas un nom.
  if v_my_name is null then
    v_my_name := private.my_team(v_party.id, v_uid);
  end if;

  return jsonb_build_object(
    'id', v_party.id, -- dossier des photos : <id>/<uid>/<uuid>.jpg
    'code', v_party.code,
    'name', v_party.name,
    'status', v_party.status,
    'my_name', v_my_name,
    -- Tous les noms, avec « pris » ou non (le site les grise), jamais qui les a pris.
    'names', coalesce((
      select jsonb_agg(jsonb_build_object('name', n.name, 'taken', n.claimed_by is not null) order by n.name)
      from public.party_names n
      where n.party_id = v_party.id
    ), '[]'::jsonb),
    'presets', coalesce((
      select jsonb_agg(p.text order by p.position, p.text)
      from public.party_presets p
      where p.party_id = v_party.id
    ), '[]'::jsonb),
    'min_delay_s', coalesce((v_party.settings ->> 'min_delay_s')::int, 30),
    'show_time', coalesce((v_party.settings ->> 'show_time')::boolean, true),
    -- Mode jeu : équipes (nom, couleur, prénoms) ; liste vide pour une soirée ordinaire.
    'teams', coalesce(v_party.settings -> 'teams', '[]'::jsonb),
    'next_allowed_at', private.next_allowed_at(v_party, v_uid)
  );
end;
$$;

create or replace function public.submit(p_code text, p_payload jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_uid();
  v_party public.parties := private.party_by_code(p_code);
  v_name text;
  v_next timestamptz;
  v_kind text := p_payload ->> 'kind';
  v_text text;
  v_caption text := nullif(btrim(coalesce(p_payload ->> 'caption', '')), '');
  v_path text;
  v_layout text;
  v_sticker text;
  v_id uuid;
  v_delay int := coalesce((v_party.settings ->> 'min_delay_s')::int, 30);
begin
  if v_party.status = 'closed' then
    raise exception 'party_closed' using errcode = 'P0001';
  end if;

  select n.name into v_name
  from public.party_names n
  where n.party_id = v_party.id and n.claimed_by = v_uid;
  if v_name is null then
    v_name := private.my_team(v_party.id, v_uid);
  end if;
  if v_name is null then
    raise exception 'no_name' using errcode = 'P0001';
  end if;

  -- Un envoi à la fois par invité : deux envois simultanés ne passent pas tous les deux le délai.
  perform pg_advisory_xact_lock(hashtextextended(v_party.id::text || '/' || v_uid::text, 0));

  v_next := private.next_allowed_at(v_party, v_uid);
  if v_next > now() then
    raise exception 'too_soon' using errcode = 'P0001',
      detail = ceil(extract(epoch from v_next - now()))::int::text;
  end if;

  if jsonb_typeof(p_payload) is distinct from 'object' then perform private.invalid('payload'); end if;
  if char_length(v_caption) > 80 then perform private.invalid('caption.too_long'); end if;

  if v_kind = 'text' then
    v_text := btrim(p_payload ->> 'text');
    if v_text is null or v_text = '' then perform private.invalid('text.empty'); end if;
    if char_length(v_text) > 280 then perform private.invalid('text.too_long'); end if;

    insert into public.submissions (party_id, author, author_name, kind, text, style)
    values (v_party.id, v_uid, v_name, 'text', v_text, private.check_style(p_payload -> 'style'))
    returning id into v_id;

  elsif v_kind = 'photo' then
    v_path := p_payload ->> 'photo_path';
    v_layout := coalesce(p_payload ->> 'layout', 'full');
    if v_layout = 'polaroid' then v_layout := 'full'; end if;
    if v_layout not in ('full', 'comic', 'points', 'wanted') then perform private.invalid('layout'); end if;
    -- La photo doit être dans le dossier de l'invité, pour cette soirée, et déjà déposée.
    if v_path is null or v_path !~ ('^' || v_party.id::text || '/' || v_uid::text || '/[A-Za-z0-9-]+\.jpg$') then
      perform private.invalid('photo_path');
    end if;
    if not exists (select 1 from storage.objects o where o.bucket_id = 'photos' and o.name = v_path) then
      perform private.invalid('photo_missing');
    end if;
    if exists (select 1 from public.submissions s where s.photo_path = v_path) then
      perform private.invalid('photo_reused');
    end if;

    insert into public.submissions (party_id, author, author_name, kind, photo_path, layout, caption)
    values (v_party.id, v_uid, v_name, 'photo', v_path, v_layout, v_caption)
    returning id into v_id;

  elsif v_kind = 'sticker' then
    v_sticker := p_payload ->> 'sticker';
    if v_sticker is null or not (v_sticker = any (private.sticker_ids())) then perform private.invalid('sticker'); end if;

    insert into public.submissions (party_id, author, author_name, kind, sticker, caption)
    values (v_party.id, v_uid, v_name, 'sticker', v_sticker, v_caption)
    returning id into v_id;

  elsif v_kind = 'answer' then
    -- Mode jeu : réponse à une énigme, imprimée avec le nom de l'équipe (l'appli du Mac connaît l'équipe de chaque prénom).
    v_text := btrim(p_payload ->> 'text');
    if v_text is null or v_text = '' then perform private.invalid('text.empty'); end if;
    if char_length(v_text) > 120 then perform private.invalid('text.too_long'); end if;

    insert into public.submissions (party_id, author, author_name, kind, text, style)
    values (v_party.id, v_uid, v_name, 'answer', v_text, private.check_style(jsonb_build_object('font', 'hand', 'size', 'L')))
    returning id into v_id;

  else
    perform private.invalid('kind');
  end if;

  return jsonb_build_object(
    'id', v_id,
    'next_allowed_at', now() + make_interval(secs => v_delay)
  );
end;
$$;
