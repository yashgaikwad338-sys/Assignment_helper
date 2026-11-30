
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

async function checkStoragePolicies() {
  const client = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  await client.auth.signInWithPassword({
    email: 'admin@staging.internal',
    password: 'StagingAdminPass2026!'
  });

  // Test what anon can do on storage
  const anon = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const testPath = `enquiries/test-enquiry-uuid/attachment/test.pdf`;
  const { data, error } = await anon.storage.from('order-files').upload(testPath, Buffer.from('%PDF-1.4 test'), {
    contentType: 'application/pdf'
  });
  console.log('Anon upload attempt to order-files:', data, 'Error:', error);
}
checkStoragePolicies();
