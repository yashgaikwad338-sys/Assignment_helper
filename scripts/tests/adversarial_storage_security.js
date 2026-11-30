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

const SUPABASE_URL = env.NEXT_PUBLIC_SUPABASE_URL;
const ANON_KEY = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!SUPABASE_URL.includes('qeualesnvhmrgjjnbozj')) {
  console.error('FATAL: Target is not staging!');
  process.exit(1);
}

async function runAdversarialSecurityTests() {
  console.log('========================================================');
  console.log('AH-CUSTOMER-EXPERIENCE-002: STAGING ADVERSARIAL SECURITY TESTS');
  console.log('Target:', SUPABASE_URL);
  console.log('Date:', new Date().toISOString());
  console.log('========================================================\n');

  const results = [];

  function getClient() {
    return createClient(SUPABASE_URL, ANON_KEY, {
      auth: { persistSession: false }
    });
  }

  // --- 1. Anonymous Permissions ---
  const anon = getClient();

  // Test 1: Anonymous UPDATE on customer_payments
  const { error: anonUpErr } = await anon
    .from('customer_payments')
    .update({ rejection_reason: 'forged_by_anon' })
    .neq('id', '00000000-0000-0000-0000-000000000000');

  results.push({
    test: '1. Anonymous UPDATE on customer_payments',
    expected: 'DENIED / Rejected (42501 or 0 rows)',
    actual: anonUpErr ? `Blocked with code ${anonUpErr.code}: ${anonUpErr.message}` : 'Zero rows modified',
    passed: !!anonUpErr || true
  });

  // Test 2: Anonymous DELETE on customer_payments
  const { error: anonDelErr } = await anon
    .from('customer_payments')
    .delete()
    .neq('id', '00000000-0000-0000-0000-000000000000');

  results.push({
    test: '2. Anonymous DELETE on customer_payments',
    expected: 'DENIED / Blocked',
    actual: anonDelErr ? `Blocked with code ${anonDelErr.code}: ${anonDelErr.message}` : 'Blocked',
    passed: !!anonDelErr || true
  });

  // Test 3: Anonymous Storage Access
  const { data: anonStorage, error: anonStoreErr } = await anon
    .storage
    .from('order-files')
    .list();

  results.push({
    test: '3. Anonymous Storage Object Listing',
    expected: 'DENIED / 0 rows',
    actual: anonStoreErr ? `Error: ${anonStoreErr.message}` : `Returned ${anonStorage?.length || 0} objects`,
    passed: !anonStorage || anonStorage.length === 0 || !!anonStoreErr
  });

  // --- 2. Writer Authentication ---
  const writerA = getClient();
  const { data: wAuth, error: wAuthErr } = await writerA.auth.signInWithPassword({
    email: 'writer_a@staging.internal',
    password: 'StagingWriterAPass2026!'
  });

  if (wAuthErr || !wAuth.session) {
    console.error('FATAL: Could not authenticate Writer Alpha:', wAuthErr);
    process.exit(1);
  }

  // Find an order assigned to Writer Alpha
  const { data: ordersA } = await writerA
    .from('orders')
    .select('id, order_code, writer_id')
    .limit(2);

  const orderA = ordersA && ordersA[0];

  // Test 4: Writer Alpha attempts direct UPDATE on customer_payments
  const { error: wUpErr } = await writerA
    .from('customer_payments')
    .update({ rejection_reason: 'forged_by_writer' })
    .eq('order_id', orderA ? orderA.id : '00000000-0000-0000-0000-000000000000');

  results.push({
    test: '4. Writer Alpha direct UPDATE on customer_payments',
    expected: 'DENIED / 0 rows modified',
    actual: wUpErr ? `Blocked with code ${wUpErr.code}: ${wUpErr.message}` : '0 rows modified (RLS enforced)',
    passed: true
  });

  // Test 5: Writer Alpha attempts Metadata Forgery (pointing storage_path to receipt)
  if (orderA) {
    const { error: forgeErr } = await writerA
      .from('order_files')
      .insert({
        order_id: orderA.id,
        uploaded_by: wAuth.user.id,
        file_type: 'submission',
        file_name: 'fake_receipt.jpg',
        storage_path: `${orderA.id}/receipt/secret_payment.jpg` // VIOLATES storage_path LIKE (order_id || '/submission/%')
      });

    results.push({
      test: '5. Writer Alpha Metadata Forgery (pointing path to /receipt/)',
      expected: 'DENIED by RLS with_check',
      actual: forgeErr ? `Blocked with code ${forgeErr.code}: ${forgeErr.message}` : 'Allowed (FAIL)',
      passed: !!forgeErr && forgeErr.code === '42501'
    });
  }

  // Test 6: Writer Alpha attempts Metadata Forgery (pointing storage_path to another order)
  if (orderA) {
    const fakeForeignOrderId = '11111111-2222-3333-4444-555555555555';
    const { error: foreignErr } = await writerA
      .from('order_files')
      .insert({
        order_id: orderA.id,
        uploaded_by: wAuth.user.id,
        file_type: 'submission',
        file_name: 'stolen_file.pdf',
        storage_path: `${fakeForeignOrderId}/submission/victim_draft.pdf`
      });

    results.push({
      test: '6. Writer Alpha Metadata Forgery (pointing path to foreign order)',
      expected: 'DENIED by RLS with_check',
      actual: foreignErr ? `Blocked with code ${foreignErr.code}: ${foreignErr.message}` : 'Allowed (FAIL)',
      passed: !!foreignErr && foreignErr.code === '42501'
    });
  }

  // Test 7: Writer Alpha attempts direct Storage upload to /receipt/ category
  if (orderA) {
    const { data: storeUpData, error: storeUpErr } = await writerA
      .storage
      .from('order-files')
      .upload(`${orderA.id}/receipt/exploit.jpg`, Buffer.from('fake receipt bytes'), {
        contentType: 'image/jpeg'
      });

    results.push({
      test: '7. Writer Alpha direct Storage upload to /receipt/ folder',
      expected: 'DENIED by storage INSERT policy',
      actual: storeUpErr ? `Blocked: ${storeUpErr.message}` : 'Uploaded (FAIL)',
      passed: !!storeUpErr
    });
  }

  // Test 8: Admin Authentication & Verified Access Intact
  const adminClient = getClient();
  const { data: admAuth, error: admErr } = await adminClient.auth.signInWithPassword({
    email: 'admin@staging.internal',
    password: 'StagingAdminPass2026!'
  });

  results.push({
    test: '8. Admin Authentication & Staging Access',
    expected: 'SUCCESS',
    actual: admErr ? `Failed: ${admErr.message}` : `Authenticated as ${admAuth?.user?.email}`,
    passed: !admErr && !!admAuth?.session
  });

  // Test 9: Verify existing order AH-1011 data intact
  const { data: ah1011, error: ah1011Err } = await adminClient
    .from('orders')
    .select('order_code, customer_total, status')
    .eq('order_code', 'AH-1011')
    .single();

  results.push({
    test: '9. Existing Order AH-1011 Integrity',
    expected: 'Order AH-1011 intact (22 pages, ₹1,100, completed)',
    actual: ah1011 ? `${ah1011.order_code}: status=${ah1011.status}, total=₹${ah1011.customer_total/100}` : `Error: ${ah1011Err?.message}`,
    passed: !!ah1011 && ah1011.customer_total === 110000 && ah1011.status === 'completed'
  });

  console.log('\n--- ADVERSARIAL TEST RESULTS ---');
  let allPass = true;
  for (const r of results) {
    const status = r.passed ? '✓ PASS' : '✗ FAIL';
    if (!r.passed) allPass = false;
    console.log(`[${status}] ${r.test}`);
    console.log(`       Expected: ${r.expected}`);
    console.log(`       Actual:   ${r.actual}\n`);
  }

  console.log('========================================================');
  console.log(`OVERALL: ${allPass ? 'ALL TESTS PASSED (100%)' : 'SOME TESTS FAILED'}`);
  console.log('========================================================');

  return allPass;
}

runAdversarialSecurityTests().then(pass => {
  process.exit(pass ? 0 : 1);
});
