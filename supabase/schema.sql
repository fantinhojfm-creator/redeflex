-- =====================================================================
-- Central POS — Redeflex · banco de dados no Supabase
-- Rode este arquivo INTEIRO uma vez em: Supabase > SQL Editor > New query
-- Antes de rodar, troque o e-mail do dono do sistema na seção 3.
-- =====================================================================

-- 1. Tabelas ------------------------------------------------------------

-- Todos os registros do sistema (equipamentos, remessas, cadastros...).
-- col = coleção (equipamentos, ordens_remessa, contratantes, ...); id = chave.
create table if not exists public.docs (
  col         text        not null,
  id          text        not null,
  data        jsonb       not null default '{}'::jsonb,
  updated_at  timestamptz not null default now(),
  updated_by  uuid        default auth.uid(),
  primary key (col, id)
);
create index if not exists docs_col_idx on public.docs (col);
create index if not exists docs_mov_serial_idx on public.docs ((data->>'serial')) where col = 'movimentacoes';
create index if not exists docs_mov_at_idx on public.docs ((data->>'at')) where col = 'movimentacoes';
create index if not exists docs_serial_idx on public.docs ((data->>'serial')) where col = 'equipamentos';

-- Nome e e-mail de cada pessoa com login (usado na tela Usuários e nos nomes de quem alterou).
create table if not exists public.pessoas (
  id     uuid primary key references auth.users (id) on delete cascade,
  nome   text,
  email  text
);

-- Configurações gerais (e-mail do dono do sistema).
create table if not exists public.config (
  chave  text primary key,
  valor  text not null
);

-- 2. Gatilhos ------------------------------------------------------------

create or replace function public.docs_touch() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;

drop trigger if exists docs_touch on public.docs;
create trigger docs_touch before insert or update on public.docs
for each row execute function public.docs_touch();

-- Cada login novo vira uma linha em public.pessoas.
create or replace function public.nova_pessoa() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.pessoas (id, nome, email)
  values (new.id, coalesce(new.raw_user_meta_data->>'nome', split_part(new.email, '@', 1)), new.email)
  on conflict (id) do update set email = excluded.email;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.nova_pessoa();

-- Pessoas que já existiam antes deste script.
insert into public.pessoas (id, nome, email)
select id, coalesce(raw_user_meta_data->>'nome', split_part(email, '@', 1)), email from auth.users
on conflict (id) do nothing;

-- 3. Dono do sistema (TROQUE O E-MAIL) ------------------------------------
-- O dono é sempre Administrador e não pode ser bloqueado pelo sistema.
insert into public.config (chave, valor) values ('owner_email', 'jose.martin@redeflex.com.br')
on conflict (chave) do update set valor = excluded.valor;

-- 4. Funções de permissão --------------------------------------------------

create or replace function public.e_dono() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from auth.users u join public.config c on c.chave = 'owner_email'
    where u.id = auth.uid() and lower(u.email) = lower(c.valor)
  );
$$;

-- Perfil de quem está logado: Administrador, Supervisor, Operador, Consulta ou Desabilitado.
-- Sem cadastro na tela Usuários = Operador (mesma regra da versão do Claude).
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

grant execute on function public.e_dono() to authenticated;
grant execute on function public.meu_perfil() to authenticated;

-- 5. Regras de acesso (RLS) ---------------------------------------------------

alter table public.docs    enable row level security;
alter table public.pessoas enable row level security;
alter table public.config  enable row level security;

drop policy if exists docs_ler on public.docs;
create policy docs_ler on public.docs for select to authenticated
  using ((select public.meu_perfil()) <> 'Desabilitado');

-- Usuários e permissões: só Administrador grava.
drop policy if exists docs_usuarios on public.docs;
create policy docs_usuarios on public.docs for all to authenticated
  using (col = 'usuarios' and (select public.meu_perfil()) = 'Administrador')
  with check (col = 'usuarios' and (select public.meu_perfil()) = 'Administrador');

-- Último acesso: cada pessoa grava só o seu.
drop policy if exists docs_acessos on public.docs;
create policy docs_acessos on public.docs for all to authenticated
  using (col = 'acessos' and id = (select auth.uid())::text)
  with check (col = 'acessos' and id = (select auth.uid())::text);

-- Cadastros de contratantes e prestadores: Administrador e Supervisor.
drop policy if exists docs_cadastros on public.docs;
create policy docs_cadastros on public.docs for all to authenticated
  using (col in ('contratantes','prestadores') and (select public.meu_perfil()) in ('Administrador','Supervisor'))
  with check (col in ('contratantes','prestadores') and (select public.meu_perfil()) in ('Administrador','Supervisor'));

-- Operação (remessas, estoque, modelos, importações): Administrador, Supervisor e Operador.
drop policy if exists docs_operacao on public.docs;
create policy docs_operacao on public.docs for all to authenticated
  using (col in ('equipamentos','ordens_remessa','modelos','importacoes','movimentacoes') and (select public.meu_perfil()) in ('Administrador','Supervisor','Operador'))
  with check (col in ('equipamentos','ordens_remessa','modelos','importacoes','movimentacoes') and (select public.meu_perfil()) in ('Administrador','Supervisor','Operador'));

drop policy if exists pessoas_ler on public.pessoas;
create policy pessoas_ler on public.pessoas for select to authenticated using (true);

drop policy if exists pessoas_editar_proprio on public.pessoas;
create policy pessoas_editar_proprio on public.pessoas for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists config_ler on public.config;
create policy config_ler on public.config for select to authenticated using (true);

-- 6. Tempo real -----------------------------------------------------------------
-- Para todos verem as alterações dos outros sem recarregar a página.
do $$ begin
  alter publication supabase_realtime add table public.docs;
exception when duplicate_object then null; end $$;

-- 7. Cadastros iniciais (os mesmos do Central POS de 08/12/2026) ----------------
insert into public.docs (col, id, data) values
  ('contratantes','06.207.421_0001-74','{"nome":"REDEFLEX","apelido":"REDEFLEX","doc":"06.207.421/0001-74","cidade":"Cuiabá","uf":"MT","ativo":"Habilitado"}'),
  ('contratantes','SOLVER','{"nome":"SOLVER","apelido":"SOLVER","ativo":"Habilitado"}'),
  ('contratantes','BRINKS','{"nome":"BRINKS","apelido":"BRINKS","ativo":"Habilitado"}'),
  ('prestadores','CDM-SP','{"nome":"CDM-SP","razao":"FACILITA LOG","cidade":"Santana de Parnaíba","uf":"SP","ativo":"Habilitado"}'),
  ('prestadores','INGENICO_DO_BRASIL','{"nome":"INGENICO DO BRASIL","razao":"INGENICO DO BRASIL LTDA","cidade":"Sorocaba","uf":"SP","ativo":"Habilitado"}'),
  ('prestadores','VERIFONE','{"nome":"VERIFONE","razao":"EMPRESA BRASILEIRA INDUSTRIAL COMERCIAL E SERVICOS LTDA","cidade":"Barueri","uf":"SP","ativo":"Habilitado"}'),
  ('prestadores','SALA_SEGURA_INGENICO','{"nome":"SALA SEGURA INGENICO","razao":"SALA SEGURA INGENICO","cidade":"Santana de Parnaíba","uf":"SP","ativo":"Habilitado"}'),
  ('prestadores','LAUDO_SEM_CONDICOES_DE_REPARO','{"nome":"LAUDO SEM CONDIÇÕES DE REPARO","razao":"LAUDO SEM CONDIÇÕES DE REPARO","cidade":"Santana de Parnaíba","uf":"SP","ativo":"Habilitado"}'),
  ('prestadores','AGUARDANDO_CHAVE','{"nome":"AGUARDANDO CHAVE","cidade":"Santana de Parnaíba","uf":"SP","ativo":"Habilitado"}'),
  ('modelos','DX8000','{"nome":"DX8000","familia":"POS"}'),
  ('modelos','MOVE_5000','{"nome":"MOVE 5000","familia":"POS"}'),
  ('modelos','MOVE_5000_4G','{"nome":"MOVE 5000 4G","familia":"POS"}'),
  ('modelos','MOVE_5000_3G','{"nome":"MOVE 5000 3G","familia":"POS"}'),
  ('modelos','VX520','{"nome":"VX520","familia":"POS"}'),
  ('modelos','X990_PRO','{"nome":"X990 PRO","familia":"POS"}'),
  ('modelos','LANE3000','{"nome":"LANE3000","familia":"PIN PAD"}'),
  ('modelos','LANE3600','{"nome":"LANE3600","familia":"PIN PAD"}')
on conflict (col, id) do nothing;

-- Pronto. Confira: select col, count(*) from public.docs group by col;
