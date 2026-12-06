-- ========== TABLES ==========
create table public.boutiques (
  id uuid primary key default gen_random_uuid(),
  proprietaire uuid not null unique default auth.uid() references auth.users(id) on delete cascade,
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$'),
  nom text not null check (char_length(nom) between 2 and 80),
  whatsapp text not null check (whatsapp ~ '^\+[1-9][0-9]{7,14}$'),
  devise text not null default 'CDF' check (devise in ('CDF','USD','XAF','XOF','KES','RWF','UGX','TZS','BIF','NGN','GHS')),
  description text check (char_length(description) <= 500),
  ville text check (char_length(ville) <= 80),
  logo_url text check (char_length(logo_url) <= 500),
  theme_couleur text not null default '#0B6B4F' check (theme_couleur ~ '^#[0-9a-fA-F]{6}$'),
  theme_mode text not null default 'clair' check (theme_mode in ('clair','sombre')),
  essai_jusqu_au timestamptz not null default (now() + interval '14 days'),
  paye_jusqu_au timestamptz,
  bienvenue_envoyee_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.produits (
  id uuid primary key default gen_random_uuid(),
  boutique_id uuid not null references public.boutiques(id) on delete cascade,
  nom text not null check (char_length(nom) between 1 and 120),
  description text check (char_length(description) <= 500),
  prix bigint not null check (prix >= 0 and prix <= 1000000000000),
  photo_url text check (char_length(photo_url) <= 500),
  categorie text check (char_length(categorie) <= 60),
  actif boolean not null default true,
  ordre integer not null default 0,
  created_at timestamptz not null default now()
);
create index produits_boutique_idx on public.produits (boutique_id, ordre);

create table public.commandes (
  id uuid primary key default gen_random_uuid(),
  boutique_id uuid not null references public.boutiques(id) on delete cascade,
  numero text not null,
  client_nom text not null check (char_length(client_nom) between 1 and 80),
  client_tel text not null check (char_length(client_tel) between 6 and 20),
  adresse text check (char_length(adresse) <= 300),
  note text check (char_length(note) <= 500),
  articles jsonb not null,
  total bigint not null check (total >= 0),
  statut text not null default 'nouvelle' check (statut in ('nouvelle','en_preparation','livree','annulee')),
  notifiee_at timestamptz,
  created_at timestamptz not null default now(),
  unique (boutique_id, numero)
);
create index commandes_boutique_date_idx on public.commandes (boutique_id, created_at desc);
create index commandes_tel_date_idx on public.commandes (client_tel, created_at desc);

-- ========== RLS ==========
alter table public.boutiques enable row level security;
alter table public.produits  enable row level security;
alter table public.commandes enable row level security;

create policy boutiques_lecture on public.boutiques for select to anon, authenticated using (true);
create policy boutiques_creation on public.boutiques for insert to authenticated
  with check (proprietaire = (select auth.uid()));
create policy boutiques_modif on public.boutiques for update to authenticated
  using (proprietaire = (select auth.uid())) with check (proprietaire = (select auth.uid()));

create policy produits_lecture on public.produits for select to anon, authenticated
  using (actif or boutique_id in (select b.id from public.boutiques b where b.proprietaire = (select auth.uid())));
create policy produits_creation on public.produits for insert to authenticated
  with check (boutique_id in (select b.id from public.boutiques b where b.proprietaire = (select auth.uid())));
create policy produits_modif on public.produits for update to authenticated
  using (boutique_id in (select b.id from public.boutiques b where b.proprietaire = (select auth.uid())))
  with check (boutique_id in (select b.id from public.boutiques b where b.proprietaire = (select auth.uid())));
create policy produits_suppression on public.produits for delete to authenticated
  using (boutique_id in (select b.id from public.boutiques b where b.proprietaire = (select auth.uid())));

create policy commandes_lecture on public.commandes for select to authenticated
  using (boutique_id in (select b.id from public.boutiques b where b.proprietaire = (select auth.uid())));
create policy commandes_statut on public.commandes for update to authenticated
  using (boutique_id in (select b.id from public.boutiques b where b.proprietaire = (select auth.uid())))
  with check (boutique_id in (select b.id from public.boutiques b where b.proprietaire = (select auth.uid())));

-- ========== DROITS PAR COLONNE ==========
-- Le commerçant ne peut jamais toucher à son essai, son abonnement ni au propriétaire.
revoke all on public.boutiques, public.produits, public.commandes from anon, authenticated;
grant select on public.boutiques to anon, authenticated;
grant insert (slug, nom, whatsapp, devise, description, ville, logo_url, theme_couleur, theme_mode)
  on public.boutiques to authenticated;
grant update (slug, nom, whatsapp, devise, description, ville, logo_url, theme_couleur, theme_mode)
  on public.boutiques to authenticated;

grant select on public.produits to anon, authenticated;
grant insert (boutique_id, nom, description, prix, photo_url, categorie, actif, ordre) on public.produits to authenticated;
grant update (nom, description, prix, photo_url, categorie, actif, ordre) on public.produits to authenticated;
grant delete on public.produits to authenticated;

grant select (id, boutique_id, numero, client_nom, client_tel, adresse, note, articles, total, statut, created_at)
  on public.commandes to authenticated;
grant update (statut) on public.commandes to authenticated;

-- ========== PASSER UNE COMMANDE ==========
create or replace function public.passer_commande(
  p_slug text, p_articles jsonb, p_nom text, p_tel text, p_adresse text default null, p_note text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_boutique public.boutiques%rowtype;
  v_ligne jsonb;
  v_produit public.produits%rowtype;
  v_qte int;
  v_total bigint := 0;
  v_nb int := 0;
  v_lignes jsonb := '[]'::jsonb;
  v_numero text;
  v_alphabet text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_tel text := regexp_replace(coalesce(p_tel,''), '[^0-9+]', '', 'g');
  i int;
begin
  select * into v_boutique from public.boutiques where slug = lower(p_slug);
  if not found then raise exception 'Boutique introuvable'; end if;

  if greatest(v_boutique.essai_jusqu_au, coalesce(v_boutique.paye_jusqu_au, v_boutique.essai_jusqu_au)) < now() then
    raise exception 'Cette boutique ne prend pas de commandes pour le moment';
  end if;

  if p_articles is null or jsonb_typeof(p_articles) <> 'array' or jsonb_array_length(p_articles) = 0 then
    raise exception 'Le panier est vide';
  end if;
  if jsonb_array_length(p_articles) > 50 then raise exception 'Trop d''articles (50 au maximum)'; end if;

  if char_length(trim(coalesce(p_nom,''))) = 0 then raise exception 'Le nom est obligatoire'; end if;
  if char_length(v_tel) < 6 then raise exception 'Le téléphone est obligatoire'; end if;

  if (select count(*) from public.commandes c
      where c.client_tel = v_tel and c.created_at > now() - interval '10 minutes') >= 20 then
    raise exception 'Trop de commandes avec ce numéro. Réessayez dans quelques minutes';
  end if;

  for v_ligne in select * from jsonb_array_elements(p_articles) loop
    begin
      v_qte := (v_ligne->>'qte')::int;
    exception when others then
      raise exception 'Quantité invalide';
    end;
    if v_qte is null or v_qte < 1 or v_qte > 50 then raise exception 'Quantité invalide'; end if;

    select * into v_produit from public.produits
      where id = (v_ligne->>'id')::uuid and boutique_id = v_boutique.id and actif;
    if not found then raise exception 'Un produit du panier n''est plus disponible'; end if;

    v_nb := v_nb + v_qte;
    v_total := v_total + v_produit.prix * v_qte;
    v_lignes := v_lignes || jsonb_build_object(
      'id', v_produit.id, 'nom', v_produit.nom, 'prix', v_produit.prix, 'qte', v_qte,
      'sous_total', v_produit.prix * v_qte);
  end loop;

  if v_nb > 50 then raise exception 'Trop d''articles (50 au maximum)'; end if;

  loop
    v_numero := '';
    for i in 1..4 loop
      v_numero := v_numero || substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.commandes where boutique_id = v_boutique.id and numero = v_numero);
  end loop;

  insert into public.commandes (boutique_id, numero, client_nom, client_tel, adresse, note, articles, total)
  values (v_boutique.id, v_numero, left(trim(p_nom), 80), left(v_tel, 20),
          nullif(left(trim(coalesce(p_adresse,'')), 300), ''), nullif(left(trim(coalesce(p_note,'')), 500), ''),
          v_lignes, v_total);

  return jsonb_build_object('numero', v_numero, 'total', v_total, 'devise', v_boutique.devise,
                            'whatsapp', v_boutique.whatsapp, 'articles', v_lignes);
end;
$$;

revoke all on function public.passer_commande(text, jsonb, text, text, text, text) from public;
grant execute on function public.passer_commande(text, jsonb, text, text, text, text) to anon, authenticated;

-- ========== TEMPS RÉEL ==========
alter publication supabase_realtime add table public.commandes;

-- ========== STOCKAGE ==========
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('produits', 'produits', true, 3145728, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create policy produits_fichiers_lecture_proprio on storage.objects for select to authenticated
  using (bucket_id = 'produits' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy produits_fichiers_ajout on storage.objects for insert to authenticated
  with check (bucket_id = 'produits' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy produits_fichiers_modif on storage.objects for update to authenticated
  using (bucket_id = 'produits' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'produits' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy produits_fichiers_suppression on storage.objects for delete to authenticated
  using (bucket_id = 'produits' and (storage.foldername(name))[1] = (select auth.uid())::text);
