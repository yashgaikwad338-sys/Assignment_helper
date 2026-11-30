
const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');

const env = Object.fromEntries(
  fs.readFileSync('.env.staging', 'utf-8')
    .split('\n')
    .filter(l => l.trim() && !l.startsWith('#'))
    .map(l => {
      const idx = l.indexOf('=');
      return [l.slice(0, idx).trim(), l.slice(idx + 1).trim()];
    })
);

async function testAuth() {
  const client = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: { persistSession: false }
  });

  const { data: adminAuth, error: admErr } = await client.auth.signInWithPassword({
    email: 'admin@staging.internal',
    password: 'StagingAdminPass2026!'
  });
  console.log('Admin login:', adminAuth.user ? adminAuth.user.id : admErr);

  const { data: writers, error: wErr } = await client.from('writers').select('id, profile_id, display_name');
  console.log('Writers as admin:', writers, 'Error:', wErr);

  const { data: orders, error: oErr } = await client.from('orders').select('id, order_code, writer_id, status');
  console.log('Orders as admin:', orders, 'Error:', oErr);
}
testAuth();
