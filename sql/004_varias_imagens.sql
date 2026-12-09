-- 004 · Até 10 fotos por dia (rodar no SQL Editor do Supabase, uma vez)

alter table public.dias add column if not exists imagens jsonb not null default '[]'::jsonb;

drop function if exists public.salvar_dia(date, text, text, jsonb, boolean, text, text);

create or replace function public.salvar_dia(
  p_data date, p_legenda text, p_recado text, p_tecnicos jsonb,
  p_sem_foto boolean default false, p_imagem_path text default null,
  p_gestor_intro text default null, p_imagens jsonb default null
) returns void language plpgsql security definer set search_path = public as $$
declare v_imgs jsonb;
begin
  if not public.e_dono() then raise exception 'Só o dono pode salvar o dia.' using errcode = '42501'; end if;
  if p_imagens is not null and jsonb_typeof(p_imagens) = 'array' and jsonb_array_length(p_imagens) > 10 then
    raise exception 'No máximo 10 fotos por dia.';
  end if;
  v_imgs := coalesce(p_imagens, case when p_imagem_path is null then '[]'::jsonb else jsonb_build_array(p_imagem_path) end);
  insert into public.dias (data, legenda, recado, tecnicos, sem_foto, imagem_path, imagens, gestor_intro, atualizado_em)
  values (p_data, coalesce(p_legenda, ''), coalesce(p_recado, ''), coalesce(p_tecnicos, '{}'::jsonb),
          coalesce(p_sem_foto, false), coalesce(p_imagem_path, v_imgs->>0), v_imgs,
          coalesce(p_gestor_intro, 'Foi enviado aos tecnicos as ordens pendentes D-1 e as ordens do dia, segue abaixo o farol diario'),
          now())
  on conflict (data) do update set
    legenda = excluded.legenda, recado = excluded.recado, tecnicos = excluded.tecnicos,
    sem_foto = excluded.sem_foto, imagem_path = excluded.imagem_path, imagens = excluded.imagens,
    gestor_intro = excluded.gestor_intro, atualizado_em = now();
end $$;

revoke execute on function public.salvar_dia(date, text, text, jsonb, boolean, text, text, jsonb) from anon, public;
grant execute on function public.salvar_dia(date, text, text, jsonb, boolean, text, text, jsonb) to authenticated;
