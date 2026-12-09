-- 002 · Anon não executa as funções auxiliares (já aplicado no projeto)
revoke execute on function public.e_dono(), public.e_usuario() from anon, public;
grant execute on function public.e_dono(), public.e_usuario() to authenticated;
