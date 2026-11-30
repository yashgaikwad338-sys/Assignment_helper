
const { createClient } = require('@supabase/supabase-js');
require('dotenv').config({ path: '.env.local' });

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

async function inspect() {
  const { data: cols, error } = await supabase.rpc('get_schema_info', {});
  // Or query via supabase query if rpc doesn't exist
  const { data, error: err } = await supabase.from('order_files').select('*').limit(1);
  console.log('Sample order_files:', data, 'Error:', err);
}
inspect();
