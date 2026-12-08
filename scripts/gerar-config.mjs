// Gera public/supabase-config.js a partir das variáveis de ambiente da Vercel.
// Na Vercel: Settings > Environment Variables > SUPABASE_URL e SUPABASE_ANON_KEY.
import { writeFileSync } from 'node:fs';

// Aceita os nomes criados pela integração Supabase ↔ Vercel e os nomes manuais.
const e = process.env;
const url = e.SUPABASE_URL || e.NEXT_PUBLIC_SUPABASE_URL || '';
const key = e.SUPABASE_ANON_KEY || e.SUPABASE_AMON_KEY || e.NEXT_PUBLIC_SUPABASE_ANON_KEY
  || e.SUPABASE_PUBLISHABLE_KEY || e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || '';

if (!url || !key) {
  console.warn('[gerar-config] SUPABASE_URL ou SUPABASE_ANON_KEY não definidas. O site vai abrir com aviso de configuração ausente.');
}
if (url && !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(url)) {
  console.warn('[gerar-config] SUPABASE_URL não parece um endereço do Supabase:', url);
}

const conteudo = `// Gerado automaticamente por scripts/gerar-config.mjs. Não edite à mão.
// A chave "anon" é pública por natureza: quem protege os dados são as regras RLS do banco.
window.CENTRAL_POS_CONFIG = ${JSON.stringify({ supabaseUrl: url.replace(/\/$/, ''), supabaseAnonKey: key }, null, 2)};
`;
writeFileSync(new URL('../public/supabase-config.js', import.meta.url), conteudo);
console.log('[gerar-config] public/supabase-config.js gerado.');
