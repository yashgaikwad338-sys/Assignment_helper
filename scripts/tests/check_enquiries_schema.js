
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

async function checkEnquirySchema() {
  const client = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  await client.auth.signInWithPassword({
    email: 'admin@staging.internal',
    password: 'StagingAdminPass2026!'
  });

  const { data, error } = await client.from('enquiries').select('*').limit(1);
  console.log('Enquiries sample:', data, 'Error:', error);
}
checkEnquirySchema();
