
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

async function checkPolicy() {
  const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  await admin.auth.signInWithPassword({
    email: 'admin@staging.internal',
    password: 'StagingAdminPass2026!'
  });

  const anon = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  // Test minimal insert
  const { data, error } = await anon.from('enquiries').insert({
    customer_name: 'Test Name',
    customer_phone: '+919822011223',
    subject: 'Mechanics',
    status: 'new'
  }).select();
  console.log('Minimal anon insert:', data, 'Error:', error);
}
checkPolicy();
