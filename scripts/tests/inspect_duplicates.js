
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

async function inspectDuplicates() {
  const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  await admin.auth.signInWithPassword({ email: 'admin@staging.internal', password: 'StagingAdminPass2026!' });

  // 1. Check if any duplicate enquiry_id exists in orders table
  const { data: allOrders } = await admin.from('orders').select('id, order_code, enquiry_id, status, created_at');
  console.log('Total orders count:', allOrders?.length);

  const enquiryCounts = {};
  for (const o of allOrders || []) {
    if (o.enquiry_id) {
      enquiryCounts[o.enquiry_id] = (enquiryCounts[o.enquiry_id] || 0) + 1;
    }
  }

  const duplicates = Object.entries(enquiryCounts).filter(([k, v]) => v > 1);
  console.log('Enquiries with >1 order:', duplicates);

  for (const [enqId, count] of duplicates) {
    const matching = allOrders.filter(o => o.enquiry_id === enqId);
    console.log(`Enquiry ${enqId} has ${count} orders:`, matching);
  }

  // 2. Check if any duplicate storage objects exist
  const { data: allEnquiries } = await admin.from('enquiries').select('id, customer_name, status, converted_order_id, attachments');
  console.log('Total enquiries count:', allEnquiries?.length);
  for (const e of allEnquiries || []) {
    console.log(`Enquiry ${e.id}: name="${e.customer_name}", status=${e.status}, converted_order_id=${e.converted_order_id}, attachments=${e.attachments?.length}`);
  }
}
inspectDuplicates();
