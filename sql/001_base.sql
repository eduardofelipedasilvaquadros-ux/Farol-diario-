-- 001 · Base do Farol diário (rodar no SQL Editor do Supabase, uma vez)

create table if not exists public.perfis (
  user_id uuid primary key references auth.users(id) on delete cascade,
  papel text not null check (papel in ('dono', 'colaborador')),
  nome text not null default '',
  criado_em timestamptz not null default now()
);

create table if not exists public.contatos (
  id uuid primary key default gen_random_uuid(),
  nome_farol text not null,
  nome_whatsapp text not null default '',
  telefone text not null default '',
  papel text not null check (papel in ('tecnico', 'grupo', 'gestor')),
  enviar boolean not null default true,
  msg_propria boolean not null default false,
  criado_em timestamptz not null default now(),
  constraint contatos_telefone_ok check (papel = 'grupo' or telefone ~ '^[0-9]{10,13}$')
);

create table if not exists public.dias (
  data date primary key,
  legenda text not null default '',
  gestor_intro text not null default 'Foi enviado aos tecnicos as ordens pendentes D-1 e as ordens do dia, segue abaixo o farol diario',
  recado text not null default '',
  tecnicos jsonb not null default '{}'::jsonb,
  sem_foto boolean not null default false,
  imagem_path text,
  atualizado_em timestamptz not null default now()
);

create table if not exists public.envios (
  id bigint generated always as identity primary key,
  data date not null,
  contato_id uuid references public.contatos(id) on delete set null,
  nome_contato text not null,
  modo text not null check (modo in ('envio', 'teste')),
  status text not null check (status in ('enviado', 'pulado')),
  detalhe text not null default '',
  criado_em timestamptz not null default now()
);

-- ─── funções auxiliares (checam o perfil de quem chama) ───
create or replace function public.e_usuario() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis where user_id = auth.uid());
$$;

create or replace function public.e_dono() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis where user_id = auth.uid() and papel = 'dono');
$$;

-- ─── RLS em todas as tabelas ───
alter table public.perfis enable row level security;
alter table public.contatos enable row level security;
alter table public.dias enable row level security;
alter table public.envios enable row level security;

create policy perfis_ler on public.perfis for select to authenticated
  using (user_id = auth.uid() or public.e_dono());

create policy contatos_ler on public.contatos for select to authenticated using (public.e_usuario());
create policy contatos_escrever on public.contatos for all to authenticated
  using (public.e_dono()) with check (public.e_dono());

create policy dias_ler on public.dias for select to authenticated using (public.e_usuario());
create policy dias_escrever on public.dias for all to authenticated
  using (public.e_dono()) with check (public.e_dono());

create policy envios_ler on public.envios for select to authenticated using (public.e_usuario());

-- nenhuma escrita direta em perfis e envios: só pelas funções abaixo
revoke all on public.perfis from anon, authenticated;
grant select on public.perfis to authenticated;
revoke all on public.envios from anon, authenticated;
grant select on public.envios to authenticated;
revoke all on public.contatos from anon;
revoke all on public.dias from anon;

-- ─── funções (RPC) ───
-- salva o pacote do dia (só o dono)
create or replace function public.salvar_dia(
  p_data date, p_legenda text, p_recado text, p_tecnicos jsonb,
  p_sem_foto boolean default false, p_imagem_path text default null,
  p_gestor_intro text default null
) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.e_dono() then raise exception 'Só o dono pode salvar o dia.' using errcode = '42501'; end if;
  insert into public.dias (data, legenda, recado, tecnicos, sem_foto, imagem_path, gestor_intro, atualizado_em)
  values (p_data, coalesce(p_legenda, ''), coalesce(p_recado, ''), coalesce(p_tecnicos, '{}'::jsonb),
          coalesce(p_sem_foto, false), p_imagem_path,
          coalesce(p_gestor_intro, 'Foi enviado aos tecnicos as ordens pendentes D-1 e as ordens do dia, segue abaixo o farol diario'),
          now())
  on conflict (data) do update set
    legenda = excluded.legenda, recado = excluded.recado, tecnicos = excluded.tecnicos,
    sem_foto = excluded.sem_foto, imagem_path = excluded.imagem_path,
    gestor_intro = excluded.gestor_intro, atualizado_em = now();
end $$;

-- registra o que foi marcado como enviado (o aviso sai pelo wa.me, o app não envia sozinho)
create or replace function public.registrar_envio(
  p_contato uuid, p_data date, p_modo text, p_status text, p_detalhe text default ''
) returns void language plpgsql security definer set search_path = public as $$
declare v_nome text;
begin
  if not public.e_usuario() then raise exception 'Acesso negado.' using errcode = '42501'; end if;
  if p_modo not in ('envio', 'teste') or p_status not in ('enviado', 'pulado') then
    raise exception 'Modo ou situação inválidos.';
  end if;
  select nome_farol into v_nome from public.contatos where id = p_contato;
  if v_nome is null then raise exception 'Contato não encontrado.'; end if;
  insert into public.envios (data, contato_id, nome_contato, modo, status, detalhe)
  values (p_data, p_contato, v_nome, p_modo, p_status, left(coalesce(p_detalhe, ''), 300));
end $$;

-- o dono define o papel de outra conta (a conta é criada pelo convite no painel do Supabase)
create or replace function public.definir_perfil(p_user uuid, p_papel text, p_nome text default '')
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.e_dono() then raise exception 'Só o dono pode definir perfis.' using errcode = '42501'; end if;
  if p_papel not in ('dono', 'colaborador') then raise exception 'Papel inválido.'; end if;
  insert into public.perfis (user_id, papel, nome) values (p_user, p_papel, p_nome)
  on conflict (user_id) do update set papel = excluded.papel, nome = excluded.nome;
end $$;

revoke execute on function public.salvar_dia, public.registrar_envio, public.definir_perfil from anon, public;
grant execute on function public.salvar_dia, public.registrar_envio, public.definir_perfil to authenticated;

-- ─── Storage: foto do Farol do dia (bucket privado) ───
insert into storage.buckets (id, name, public) values ('farol-imagens', 'farol-imagens', false)
on conflict (id) do nothing;

create policy farol_imagens_ler on storage.objects for select to authenticated
  using (bucket_id = 'farol-imagens' and public.e_usuario());
create policy farol_imagens_escrever on storage.objects for all to authenticated
  using (bucket_id = 'farol-imagens' and public.e_dono())
  with check (bucket_id = 'farol-imagens' and public.e_dono());

-- ─── pg_cron: limpeza do histórico com mais de 180 dias ───
create extension if not exists pg_cron;
select cron.schedule('farol-limpar-envios', '0 6 * * *',
  $$delete from public.envios where criado_em < now() - interval '180 days'$$);

-- ─── o primeiro dono (depois de criar a conta pelo convite, troque o e-mail) ───
-- insert into public.perfis (user_id, papel, nome)
-- select id, 'dono', 'Eduardo' from auth.users where email = 'SEU-EMAIL-AQUI';
