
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

async function runConcurrencyTest() {
  console.log('=== GATE 2: CONCURRENT ENQUIRY CONVERSION TEST ===');
  const admin1 = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  await admin1.auth.signInWithPassword({ email: 'admin@staging.internal', password: 'StagingAdminPass2026!' });
  const admin2 = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  await admin2.auth.signInWithPassword({ email: 'admin@staging.internal', password: 'StagingAdminPass2026!' });

  // 1. Create a synthetic test enquiry
  const testEnqId = '55555555-5555-5555-5555-555555555555';
  await admin1.from('enquiries').insert({
    id: testEnqId,
    customer_name: 'Race Condition Student',
    customer_phone: '9822009988',
    subject: 'Concurrency Test',
    status: 'new',
    attachments: [
      {
        id: 'att-race-1',
        file_name: 'test_lab.pdf',
        storage_path: `enquiries/${testEnqId}/attachment/att-race-1_test_lab.pdf`,
        file_size: 2048,
        mime_type: 'application/pdf',
        uploaded_at: new Date().toISOString()
      }
    ]
  });

  // Simulated createOrder conversion function (as currently implemented in createOrder)
  async function simulateConversion(client, clientId) {
    const { data: enquiryData } = await client
      .from('enquiries')
      .select('status, attachments')
      .eq('id', testEnqId)
      .single();

    if (enquiryData?.status === 'converted') {
      return { clientId, converted: false, reason: 'Already converted' };
    }

    // Delay slightly to simulate processing / order insert window
    await new Promise(r => setTimeout(r, 50));

    const orderId = clientId === 1 ? '11111111-cccc-dddd-eeee-111111111111' : '22222222-cccc-dddd-eeee-222222222222';
    const { data: order, error: ordErr } = await client
      .from('orders')
      .insert({
        id: orderId,
        order_code: `AH-RACE-${clientId}`,
        customer_id: 'c3333333-3333-3333-3333-333333333333',
        enquiry_id: testEnqId,
        subject: 'Concurrency Test',
        customer_total: 50000,
        page_count: 10,
        customer_rate_per_page: 5000,
        writer_rate_per_page: 3000,
        writer_total: 30000,
        gross_commission: 20000,
        status: 'awaiting_advance',
        delivery_method: 'digital'
      })
      .select()
      .single();

    if (ordErr) {
      return { clientId, converted: false, error: ordErr.message };
    }

    // Transfer attachments
    if (enquiryData?.attachments && Array.isArray(enquiryData.attachments)) {
      for (const att of enquiryData.attachments) {
        await client.from('order_files').insert({
          order_id: orderId,
          uploaded_by: (await client.auth.getUser()).data.user.id,
          file_type: 'instruction',
          file_name: att.file_name,
          storage_path: att.storage_path
        });
      }
    }

    await client
      .from('enquiries')
      .update({ status: 'converted', converted_order_id: orderId })
      .eq('id', testEnqId);

    return { clientId, converted: true, orderId };
  }

  // Trigger both conversions simultaneously
  const [res1, res2] = await Promise.all([
    simulateConversion(admin1, 1),
    simulateConversion(admin2, 2)
  ]);

  console.log('Conversion 1 result:', res1);
  console.log('Conversion 2 result:', res2);

  // Check database state
  const { data: resultingOrders } = await admin1.from('orders').select('id, order_code').eq('enquiry_id', testEnqId);
  console.log('Orders created from this enquiry:', resultingOrders?.length);
  const { data: resultingFiles } = await admin1.from('order_files').select('id, order_id').in('order_id', resultingOrders.map(o => o.id));
  console.log('Order files created across these orders:', resultingFiles?.length);
  const { data: finalEnquiry } = await admin1.from('enquiries').select('status, converted_order_id').eq('id', testEnqId).single();
  console.log('Final enquiry state:', finalEnquiry);

  // Clean up
  for (const o of resultingOrders || []) {
    await admin1.from('order_files').delete().eq('order_id', o.id);
    await admin1.from('orders').delete().eq('id', o.id);
  }
  await admin1.from('enquiries').delete().eq('id', testEnqId);
  console.log('Cleaned up race test records.');
}
runConcurrencyTest();
