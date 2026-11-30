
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

async function setupSyntheticUsers() {
  const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  console.log('Target:', env.NEXT_PUBLIC_SUPABASE_URL);

  const users = [
    {
      email: 'admin@staging.internal',
      password: 'StagingAdminPass2026!',
      data: {
        role: 'admin',
        full_name: 'Synthetic Staging Admin'
      }
    },
    {
      email: 'writer_a@staging.internal',
      password: 'StagingWriterAPass2026!',
      data: {
        role: 'writer',
        full_name: 'Synthetic Writer Alpha',
        display_name: 'Writer Alpha (Pune)',
        phone: '+919876543210',
        default_rate_per_page: 4000
      }
    },
    {
      email: 'writer_b@staging.internal',
      password: 'StagingWriterBPass2026!',
      data: {
        role: 'writer',
        full_name: 'Synthetic Writer Beta',
        display_name: 'Writer Beta (Pune)',
        phone: '+919876543211',
        default_rate_per_page: 4500
      }
    }
  ];

  for (const u of users) {
    console.log('Signing up:', u.email);
    const { data, error } = await supabase.auth.signUp({
      email: u.email,
      password: u.password,
      options: { data: u.data }
    });
    if (error) {
      console.error('Error signing up ' + u.email + ':', error.message);
    } else {
      console.log('Created ' + u.email + ' ID: ' + data.user?.id);
    }
  }
}

setupSyntheticUsers().catch(e => console.error(e));
