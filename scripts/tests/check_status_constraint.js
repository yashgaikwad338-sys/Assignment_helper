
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

async function checkStatusConstraint() {
  const client = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  await client.auth.signInWithPassword({
    email: 'admin@staging.internal',
    password: 'StagingAdminPass2026!'
  });
  
  // Try inserting dummy with invalid status to see constraint definition or query existing statuses
  const { data } = await client.from('customer_payments').select('status');
  const statuses = Array.from(new Set(data.map(d => d.status)));
  console.log('Existing statuses in customer_payments:', statuses);
}
checkStatusConstraint();
