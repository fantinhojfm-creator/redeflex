/*
 * Central POS — adaptador para rodar fora do Claude (Vercel + Supabase).
 *
 * O sistema foi escrito para o ambiente de artefatos do Claude, que oferece
 * `claude.use('db' | 'user' | 'downloads')`. Este arquivo recria essas três
 * funções em cima do Supabase:
 *   - db        → tabela public.docs (coleção + id + dados JSON), com tempo real
 *   - user      → Supabase Auth (login com e-mail e senha) + tabela public.pessoas
 *   - downloads → download direto no navegador
 * Também desenha a tela de login, a troca de senha e o botão Sair.
 *
 * Depende de: supabase-js v2 (window.supabase) e window.CENTRAL_POS_CONFIG
 * (gerado em public/supabase-config.js pelo script scripts/gerar-config.mjs).
 */
(function () {
  'use strict';
  const CFG = window.CENTRAL_POS_CONFIG || {};
  if (!window.supabase || !CFG.supabaseUrl || !CFG.supabaseAnonKey) {
    document.addEventListener('DOMContentLoaded', () => {
      document.body.insertAdjacentHTML('afterbegin', '<div style="padding:16px;background:#F9EDEE;color:#AE1921;font:15px Inter,sans-serif">Configuração do Supabase ausente. Defina SUPABASE_URL e SUPABASE_ANON_KEY na Vercel e faça um novo deploy.</div>');
    });
    window.claude = { use: async () => null };
    return;
  }
  const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
  window.__sb = sb;

  /* ---------------- login ---------------- */
  const css = `
  #cp-auth{position:fixed;inset:0;z-index:100;background:#F6F6F6;display:flex;align-items:center;justify-content:center;padding:16px;font:15px/1.5 Inter,system-ui,sans-serif;color:#1B1C1E}
  #cp-auth form{background:#FEFEFE;border:1px solid #D4D5D5;border-top:4px solid #AE1921;border-radius:14px;padding:28px;width:min(400px,100%);display:grid;gap:14px;box-shadow:0 10px 40px rgb(0 0 0/.08)}
  #cp-auth h1{font-size:22px;margin:0}#cp-auth p{margin:0;color:#545556;font-size:14px}
  #cp-auth label{display:grid;gap:4px;font-size:13px;color:#545556;font-weight:500}
  #cp-auth input{font:inherit;font-size:16px;border:1px solid #D4D5D5;border-radius:8px;padding:10px 12px;min-height:44px}
  #cp-auth button{font:inherit;font-weight:600;min-height:44px;border-radius:8px;border:1px solid #AE1921;background:#AE1921;color:#FEFEFE;cursor:pointer}
  #cp-auth button.lk{background:none;border:0;color:#AE1921;min-height:32px;padding:0;justify-self:start}
  #cp-auth .err{color:#AE1921;font-size:13.5px;min-height:18px}
  #cp-out{margin-left:8px}`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  let resolveSession;
  const sessionReady = new Promise(r => (resolveSession = r));

  function authScreen(mode, msg) {
    let el = document.getElementById('cp-auth');
    if (!el) { el = document.createElement('div'); el.id = 'cp-auth'; document.body.appendChild(el); }
    const logo = document.querySelector('header .logo');
    const logoHtml = logo ? logo.outerHTML : '<b>Redeflex</b>';
    if (mode === 'login') {
      el.innerHTML = `<form id="cp-f">${logoHtml}<h1>Central POS</h1><p>Entre com seu e-mail e senha.</p>
        <label>E-mail<input id="cp-e" type="email" autocomplete="username" required></label>
        <label>Senha<input id="cp-p" type="password" autocomplete="current-password" required></label>
        <div class="err" id="cp-m"></div><button>Entrar</button><button type="button" class="lk" id="cp-fg">Esqueci minha senha</button></form>`;
      el.querySelector('#cp-f').onsubmit = async ev => {
        ev.preventDefault();
        const m = el.querySelector('#cp-m'); m.textContent = 'Entrando…';
        const { error } = await sb.auth.signInWithPassword({ email: el.querySelector('#cp-e').value.trim(), password: el.querySelector('#cp-p').value });
        m.textContent = error ? 'E-mail ou senha incorretos.' : '';
      };
      el.querySelector('#cp-fg').onclick = () => authScreen('forgot');
    } else if (mode === 'forgot') {
      el.innerHTML = `<form id="cp-f">${logoHtml}<h1>Recuperar senha</h1><p>Enviaremos um link para criar uma nova senha.</p>
        <label>E-mail<input id="cp-e" type="email" required></label><div class="err" id="cp-m"></div>
        <button>Enviar link</button><button type="button" class="lk" id="cp-bk">Voltar</button></form>`;
      el.querySelector('#cp-f').onsubmit = async ev => {
        ev.preventDefault();
        const { error } = await sb.auth.resetPasswordForEmail(el.querySelector('#cp-e').value.trim(), { redirectTo: location.origin + location.pathname });
        el.querySelector('#cp-m').textContent = error ? 'Não foi possível enviar. Tente de novo.' : 'Se o e-mail estiver cadastrado, o link chegará em alguns minutos.';
      };
      el.querySelector('#cp-bk').onclick = () => authScreen('login');
    } else if (mode === 'newpass') {
      el.innerHTML = `<form id="cp-f">${logoHtml}<h1>Criar nova senha</h1><p>${msg || 'Escolha uma senha com pelo menos 8 caracteres.'}</p>
        <label>Nova senha<input id="cp-p" type="password" autocomplete="new-password" minlength="8" required></label>
        <label>Repita a nova senha<input id="cp-p2" type="password" autocomplete="new-password" minlength="8" required></label>
        <div class="err" id="cp-m"></div><button>Salvar senha</button></form>`;
      el.querySelector('#cp-f').onsubmit = async ev => {
        ev.preventDefault();
        const p = el.querySelector('#cp-p').value, p2 = el.querySelector('#cp-p2').value, m = el.querySelector('#cp-m');
        if (p !== p2) { m.textContent = 'As senhas não conferem.'; return; }
        const { error } = await sb.auth.updateUser({ password: p, data: { trocar_senha: false } });
        if (error) { m.textContent = 'Não foi possível salvar: ' + error.message; return; }
        el.remove(); location.hash = location.hash.replace(/[#&]?(access_token|type)=[^&]*/g, '') || '#painel';
        location.reload();
      };
    }
  }

  async function startAuth() {
    let recovery = /type=recovery/.test(location.hash);
    sb.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') { recovery = true; authScreen('newpass'); return; }
      if (event === 'SIGNED_IN' && session && !recovery) {
        if (session.user?.user_metadata?.trocar_senha) { authScreen('newpass', 'Primeiro acesso: troque a senha provisória.'); return; }
        document.getElementById('cp-auth')?.remove(); resolveSession(session);
      }
      if (event === 'SIGNED_OUT') location.reload();
    });
    const { data } = await sb.auth.getSession();
    if (data.session && !recovery) {
      if (data.session.user?.user_metadata?.trocar_senha) authScreen('newpass', 'Primeiro acesso: troque a senha provisória.');
      else resolveSession(data.session);
    } else if (!recovery) authScreen('login');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startAuth); else startAuth();

  function addLogout() {
    const who = document.getElementById('who');
    if (!who || document.getElementById('cp-out')) return;
    const b = document.createElement('button'); b.id = 'cp-out'; b.className = 'ib'; b.textContent = 'Sair'; b.title = 'Sair do Central POS';
    b.onclick = () => sb.auth.signOut();
    who.after(b);
  }

  /* ---------------- db (estilo Firestore, sobre public.docs) ---------------- */
  const cache = new Map();      // col -> Map(id -> data)
  const loading = new Map();    // col -> Promise
  const listeners = new Map();  // col -> Set(fn)
  let channel = null;
  const err = (code, message) => Object.assign(new Error(message || code), { code, message: message || code });
  const mapErr = e => {
    const m = String(e?.message || e || '');
    if (/row-level security|permission denied|violates row-level/i.test(m)) return err('invalid_argument', 'Sem permissão para gravar');
    if (/fetch|network|timeout/i.test(m)) return err('unavailable', m);
    return err('unavailable', m);
  };
  const notify = col => { const s = listeners.get(col); if (s) for (const fn of s) { try { fn(); } catch (e) { console.error(e); } } };
  const colMap = col => { if (!cache.has(col)) cache.set(col, new Map()); return cache.get(col); };

  function ensureChannel() {
    if (channel) return;
    channel = sb.channel('docs-all')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'docs' }, p => {
        const row = p.eventType === 'DELETE' ? p.old : p.new;
        if (!row || !row.col) return;
        const m = colMap(row.col);
        if (p.eventType === 'DELETE') m.delete(row.id); else m.set(row.id, row.data || {});
        notify(row.col);
      })
      .subscribe(status => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') setTimeout(() => { for (const c of cache.keys()) { loading.delete(c); load(c); } }, 3000);
      });
  }

  function load(col) {
    if (loading.has(col)) return loading.get(col);
    const pr = (async () => {
      const m = new Map(); const page = 1000; let from = 0;
      for (;;) {
        const { data, error } = await sb.from('docs').select('id,data').eq('col', col).order('id').range(from, from + page - 1);
        if (error) throw mapErr(error);
        for (const r of data) m.set(r.id, r.data || {});
        if (data.length < page) break;
        from += page;
      }
      cache.set(col, m); notify(col);
    })();
    loading.set(col, pr);
    pr.catch(() => loading.delete(col));
    return pr;
  }

  const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  function runQuery(col, st) {
    let docs = [...colMap(col).entries()].map(([id, data]) => ({ id, data }));
    for (const [f, op, v] of st.w) {
      docs = docs.filter(({ data }) => {
        const a = data[f];
        switch (op) {
          case '==': return a === v; case '!=': return a !== v;
          case '>': return a != null && a > v; case '>=': return a != null && a >= v;
          case '<': return a != null && a < v; case '<=': return a != null && a <= v;
          case 'in': return Array.isArray(v) && v.includes(a); case 'not-in': return Array.isArray(v) && !v.includes(a);
          case 'array-contains': return Array.isArray(a) && a.includes(v);
          default: return true;
        }
      });
    }
    if (st.o) { const [f, dir] = st.o; docs.sort((x, y) => { const a = x.data[f], b = y.data[f]; if (a == null && b == null) return cmp(x.id, y.id); if (a == null) return 1; if (b == null) return -1; return (dir === 'desc' ? -1 : 1) * cmp(a, b) || cmp(x.id, y.id); }); }
    else docs.sort((x, y) => cmp(x.id, y.id));
    if (st.l) docs = docs.slice(0, st.l);
    const snaps = docs.map(({ id, data }) => ({ id, exists: true, data: () => data, metadata: { fromCache: false, hasPendingWrites: false } }));
    return { docs: snaps, size: snaps.length, empty: !snaps.length, docChanges: () => snaps.map((d, i) => ({ type: 'added', doc: d, oldIndex: -1, newIndex: i })), metadata: { fromCache: false, hasPendingWrites: false } };
  }

  function query(col, st) {
    st = st || { w: [], o: null, l: null };
    return {
      where: (f, op, v) => query(col, { ...st, w: [...st.w, [f, op, v]] }),
      orderBy: (f, dir) => query(col, { ...st, o: [f, dir || 'asc'] }),
      limit: n => query(col, { ...st, l: n }),
      get: async () => { await load(col); return runQuery(col, st); },
      onSnapshot: (next, onErr) => {
        ensureChannel();
        let alive = true, t = 0;
        const fire = () => { if (!alive) return; clearTimeout(t); t = setTimeout(() => alive && next(runQuery(col, st)), 30); };
        if (!listeners.has(col)) listeners.set(col, new Set());
        listeners.get(col).add(fire);
        load(col).then(fire).catch(e => { if (alive && onErr) onErr(e); });
        return () => { alive = false; listeners.get(col)?.delete(fire); };
      },
      doc: id => docRef(col, id ?? (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2))),
      add: async data => { const r = docRef(col, crypto.randomUUID()); await r.set(data); return r; },
      path: col
    };
  }

  function docRef(col, id) {
    id = String(id);
    return {
      id, path: col + '/' + id,
      get: async () => { await load(col); const d = colMap(col).get(id); return { id, exists: !!d, data: () => d, metadata: { fromCache: false, hasPendingWrites: false } }; },
      set: async data => {
        const clean = JSON.parse(JSON.stringify(data));
        const prev = colMap(col).get(id);
        colMap(col).set(id, clean); notify(col);
        const { error } = await sb.from('docs').upsert({ col, id, data: clean }, { onConflict: 'col,id' });
        if (error) { if (prev === undefined) colMap(col).delete(id); else colMap(col).set(id, prev); notify(col); throw mapErr(error); }
      },
      update: async data => {
        const prev = colMap(col).get(id);
        if (!prev) throw err('invalid_argument', 'Documento não existe');
        await docRef(col, id).set({ ...prev, ...data });
      },
      delete: async () => {
        const prev = colMap(col).get(id);
        colMap(col).delete(id); notify(col);
        const { error } = await sb.from('docs').delete().eq('col', col).eq('id', id);
        if (error) { if (prev !== undefined) colMap(col).set(id, prev); notify(col); throw mapErr(error); }
      },
      onSnapshot: (next, onErr) => query(col).onSnapshot(s => { const d = s.docs.find(x => x.id === id); next(d || { id, exists: false, data: () => undefined, metadata: { fromCache: false, hasPendingWrites: false } }); }, onErr),
      collection: () => { throw err('invalid_argument', 'Subcoleções não são usadas pelo Central POS'); }
    };
  }

  const splitPath = p => { const s = String(p).split('/'); if (s.length !== 2) throw new TypeError('Caminho não suportado: ' + p); return s; };
  const db = {
    collection: p => { if (String(p).includes('/')) throw new TypeError('Caminho não suportado: ' + p); return query(p); },
    doc: p => { const [c, i] = splitPath(p); return docRef(c, i); },
    /* Consulta filtrada no servidor, sem carregar a coleção inteira (usada no histórico de movimentações). */
    fetch: async (col, eq = {}, gte = {}, max = 5000) => {
      const out = []; const page = 1000;
      for (let from = 0; from < max; from += page) {
        let q = sb.from('docs').select('id,data').eq('col', col);
        for (const [k, v] of Object.entries(eq)) q = q.eq('data->>' + k, String(v));
        for (const [k, v] of Object.entries(gte)) q = q.gte('data->>' + k, String(v));
        const { data, error } = await q.order('id').range(from, from + page - 1);
        if (error) throw mapErr(error);
        for (const r of data) out.push({ ...(r.data || {}), id: r.id });
        if (data.length < page) break;
      }
      return out;
    }
  };

  /* ---------------- user ---------------- */
  let meCache = null;
  async function meInfo() {
    if (meCache) return meCache;
    const session = await sessionReady;
    const u = session.user;
    const { data: perfil } = await sb.rpc('meu_perfil');
    const { data: dono } = await sb.rpc('e_dono');
    meCache = { id: u.id, email: u.email, name: u.user_metadata?.nome || u.email, perfil: perfil || 'Operador', owner: !!dono };
    addLogout(); setTimeout(addLogout, 1500);
    return meCache;
  }
  const pessoas = new Map();
  const profileOf = (id, r) => ({ id, name: r?.nome || r?.email || '', email: r?.email || null, avatarUrl: '', color: '#AE1921', isMe: id === meCache?.id, guest: false, roles: null });
  const user = {
    isOwner: async () => (await meInfo()).owner,
    canEdit: async () => { const m = await meInfo(); return m.owner || m.perfil === 'Administrador'; },
    can: async name => { const m = await meInfo(); if (name === 'data.write') return !['Consulta', 'Gerente', 'Desabilitado'].includes(m.perfil); return false; },
    id: async () => (await meInfo()).id,
    me: async () => { const m = await meInfo(); return { id: m.id, name: m.name, email: m.email, avatarUrl: '', color: '#AE1921', isOwner: m.owner, canEdit: m.owner || m.perfil === 'Administrador' }; },
    name: async () => (await meInfo()).name,
    email: async () => (await meInfo()).email,
    avatarUrl: async () => null,
    profiles: async ids => {
      ids = [].concat(ids).filter(Boolean);
      const miss = ids.filter(i => !pessoas.has(i));
      if (miss.length) {
        const { data } = await sb.from('pessoas').select('id,nome,email').in('id', miss);
        for (const r of data || []) pessoas.set(r.id, r);
        for (const i of miss) if (!pessoas.has(i)) pessoas.set(i, null);
      }
      return Object.fromEntries(ids.map(i => [i, profileOf(i, pessoas.get(i))]));
    },
    search: async q => {
      q = String(q || '').trim();
      let rq = sb.from('pessoas').select('id,nome,email').order('nome').limit(8);
      if (q) rq = rq.or(`nome.ilike.%${q.replace(/[%,()]/g, '')}%,email.ilike.%${q.replace(/[%,()]/g, '')}%`);
      const { data } = await rq;
      return (data || []).map(r => { pessoas.set(r.id, r); return profileOf(r.id, r); });
    }
  };

  /* ---------------- downloads ---------------- */
  const downloads = {
    save: async ({ filename, data }) => {
      const blob = data instanceof Blob ? data : new Blob([data]);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = filename || 'arquivo';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      return { status: 'saved' };
    }
  };

  window.claude = {
    use: async name => {
      if (name === 'db') { await sessionReady; return db; }
      if (name === 'user') { await sessionReady; await meInfo(); return user; }
      if (name === 'downloads') return downloads;
      return null;
    }
  };
})();
