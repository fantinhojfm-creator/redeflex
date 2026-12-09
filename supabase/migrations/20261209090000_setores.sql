-- Central POS: setores do CDM-SP (09/12/2026)
-- Perfil Gerente (só leitura), coleção movimentacoes e índices do histórico.

create or replace function public.meu_perfil() returns text
language sql stable security definer set search_path = public as $$
  select case
    when auth.uid() is null then 'Desabilitado'
    when public.e_dono() then 'Administrador'
    else coalesce((
      select case when (d.data->>'habilitado') = 'false' then 'Desabilitado'
                  when d.data->>'perfil' in ('Administrador','Supervisor','Operador','Gerente','Consulta') then d.data->>'perfil'
                  else 'Consulta' end
        from public.docs d where d.col = 'usuarios' and d.id = auth.uid()::text
    ), 'Operador')
  end;
$$;

drop policy if exists docs_operacao on public.docs;
create policy docs_operacao on public.docs for all to authenticated
  using (col in ('equipamentos','ordens_remessa','modelos','importacoes','movimentacoes') and (select public.meu_perfil()) in ('Administrador','Supervisor','Operador'))
  with check (col in ('equipamentos','ordens_remessa','modelos','importacoes','movimentacoes') and (select public.meu_perfil()) in ('Administrador','Supervisor','Operador'));

create index if not exists docs_mov_serial_idx on public.docs ((data->>'serial')) where col = 'movimentacoes';
create index if not exists docs_mov_at_idx on public.docs ((data->>'at')) where col = 'movimentacoes';
