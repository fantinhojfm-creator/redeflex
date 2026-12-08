# Central POS — Redeflex (Vercel + Supabase)

Logística e controle de estoque de POS: Dashboard, Ordem de Remessa, Nova Ordem de Remessa, Controle de Estoque, Processo de Importação, Cadastros e Usuários e permissões. Login com e-mail e senha.

O passo a passo completo está no documento **"Central POS na Vercel — guia completo de implantação"**. Resumo:

1. **Supabase:** crie um projeto, troque o e-mail do dono na seção 3 de `supabase/schema.sql` e rode o arquivo inteiro no SQL Editor.
2. **Supabase Auth:** crie os usuários (e-mail + senha) em Authentication > Users. Em URL Configuration, coloque o endereço da Vercel.
3. **GitHub:** suba esta pasta para um repositório privado.
4. **Vercel:** importe o repositório e cadastre `SUPABASE_URL` e `SUPABASE_ANON_KEY` em Environment Variables. Faça o deploy.
5. **Dados:** no Central POS antigo, use Controle de Estoque > Exportar; no novo, use Processo de Importação > Equipamento.

## Estrutura

| Caminho | O que é |
| --- | --- |
| `public/index.html` | O sistema (mesmas telas da versão 2.1) |
| `public/claude-shim.js` | Adaptador: banco, login e downloads via Supabase |
| `public/supabase-config.js` | Gerado no deploy a partir das variáveis de ambiente (não vai para o Git) |
| `scripts/gerar-config.mjs` | Gera o arquivo acima |
| `supabase/schema.sql` | Tabelas, regras de acesso (RLS), tempo real e cadastros iniciais |
| `vercel.json` | Build, pasta publicada e cabeçalhos de segurança |
| `package.json` | Comandos `build` e `dev` |

## Rodar no computador (opcional)

```
copy .env.example .env   (edite com a URL e a chave do Supabase)
set SUPABASE_URL=...  &&  set SUPABASE_ANON_KEY=...
npm run dev
```
Abra http://localhost:3000 e inclua esse endereço em Supabase > Authentication > URL Configuration > Redirect URLs.
