create extension if not exists pg_net with schema extensions;

-- Envoie seulement le type et l'identifiant : la fonction "notifier" relit tout dans la base
-- et n'envoie qu'une seule fois (colonnes bienvenue_envoyee_at / notifiee_at).
create or replace function public.appeler_notifier()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform net.http_post(
    url := 'https://sqfgdzrwuxordfypfyij.supabase.co/functions/v1/notifier',
    body := jsonb_build_object('type', tg_argv[0], 'id', new.id),
    headers := '{"Content-Type":"application/json"}'::jsonb,
    timeout_milliseconds := 5000
  );
  return new;
exception when others then
  return new; -- un e-mail raté ne doit jamais bloquer une commande
end;
$$;
revoke all on function public.appeler_notifier() from public, anon, authenticated;

create trigger boutique_bienvenue after insert on public.boutiques
  for each row execute function public.appeler_notifier('bienvenue');
create trigger commande_nouvelle after insert on public.commandes
  for each row execute function public.appeler_notifier('commande');
