-- 003 · Marca o seu próprio número (botão "Enviar teste para mim"), como o "eu" do Farol antigo
alter table public.contatos add column if not exists eu boolean not null default false;
update public.contatos set eu = true where nome_farol = 'Eduardo Quadros';
