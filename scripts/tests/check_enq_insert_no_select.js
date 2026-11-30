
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
  const anon = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const testId = '12345678-aaaa-bbbb-cccc-1234567890ab';
  const { error } = await anon.from('enquiries').insert({
    id: testId,
    customer_name: 'Test Name',
    customer_phone: '+919822011223',
    subject: 'Mechanics',
    status: 'new'
  });
  console.log('Anon insert without select Error:', error);

  // Clean up
  const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  await admin.auth.signInWithPassword({
    email: 'admin@staging.internal',
    password: 'StagingAdminPass2026!'
  });
  await admin.from('enquiries').delete().eq('id', testId);
}
checkPolicy();
