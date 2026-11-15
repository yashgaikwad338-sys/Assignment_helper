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

function getClient() {
  return createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
}

async function runSecurityClosure() {
  console.log('========================================================');
  console.log('AH-DEPLOY-001 — RC-1 SECURITY CLOSURE ADVERSARIAL SUITE');
  console.log('Target:', SUPABASE_URL);
  console.log('========================================================\n');

  const report = [];

  // Clients
  const admin = getClient();
  await admin.auth.signInWithPassword({
    email: 'admin@assignmenthelper.org',
    password: 'StagingAdmin2026!Pass'
  });

  const writerAlpha = getClient();
  await writerAlpha.auth.signInWithPassword({
    email: 'writer_a@assignmenthelper.org',
    password: 'StagingWriterA2026!Pass'
  });

  const writerBeta = getClient();
  await writerBeta.auth.signInWithPassword({
    email: 'writer_b@assignmenthelper.org',
    password: 'StagingWriterB2026!Pass'
  });

  const anon = getClient();

  // Fetch or create an active order assigned to Writer Alpha
  let { data: alphaOrder } = await admin.from('orders')
    .select('*')
    .eq('writer_id', '11111111-1111-1111-1111-111111111111')
    .limit(1)
    .maybeSingle();

  if (!alphaOrder) {
    const { data: cust } = await admin.from('customers').select('id').limit(1).single();
    const { data: created } = await admin.from('orders').insert({
      order_code: 'AH-SEC-ALPHA-' + Math.floor(Math.random() * 1000),
      customer_id: cust.id,
      subject: 'Security Verification Assignment',
      page_count: 10,
      customer_rate_per_page: 5000,
      writer_id: '11111111-1111-1111-1111-111111111111',
      writer_rate_per_page: 4000,
      customer_total: 50000,
      writer_total: 40000,
      gross_commission: 10000,
      status: 'in_progress'
    }).select().single();
    alphaOrder = created;
  }

  console.log('Alpha Order:', { id: alphaOrder.id, code: alphaOrder.order_code, status: alphaOrder.status });

  // ----------------------------------------------------
  // SECTION 1: PAYMENT CLAIM ABUSE TESTS (ANONYMOUS)
  // ----------------------------------------------------
  console.log('\n--- 1. PAYMENT CLAIM ABUSE TESTS (ANONYMOUS) ---');

  // Test 1.1: Anon attempt to insert confirmed payment status
  const { data: d1_1, error: err1_1 } = await anon.from('customer_payments').insert({
    order_id: alphaOrder.id,
    amount: 50000,
    transaction_reference: 'UTR_FORGED_CONFIRMED',
    status: 'confirmed'
  });
  const t1_1_passed = !!err1_1;
  report.push({
    test: '1.1: Anon insert status=confirmed rejected by RLS',
    passed: t1_1_passed,
    details: err1_1 ? `Rejected as expected: ${err1_1.message}` : 'FAILED: forged confirmed payment was allowed!'
  });
  console.log('Test 1.1 Passed:', t1_1_passed);

  // Test 1.2: Anon attempt to insert with zero/negative amount
  const { data: d1_2, error: err1_2 } = await anon.from('customer_payments').insert({
    order_id: alphaOrder.id,
    amount: -500,
    transaction_reference: 'UTR_NEGATIVE_AMT',
    status: 'claimed'
  });
  const t1_2_passed = !!err1_2;
  report.push({
    test: '1.2: Anon insert negative amount rejected by RLS',
    passed: t1_2_passed,
    details: err1_2 ? `Rejected as expected: ${err1_2.message}` : 'FAILED: negative payment allowed!'
  });
  console.log('Test 1.2 Passed:', t1_2_passed);

  // Test 1.3: Anon attempt to insert invalid/fake order_id
  const { data: d1_3, error: err1_3 } = await anon.from('customer_payments').insert({
    order_id: '00000000-0000-0000-0000-000000000000',
    amount: 10000,
    transaction_reference: 'UTR_FAKE_ORDER_ID',
    status: 'claimed'
  });
  const t1_3_passed = !!err1_3;
  report.push({
    test: '1.3: Anon insert fake order_id rejected by FK & RLS',
    passed: t1_3_passed,
    details: err1_3 ? `Rejected as expected: ${err1_3.message}` : 'FAILED: fake order ID allowed!'
  });
  console.log('Test 1.3 Passed:', t1_3_passed);

  // Test 1.4: Anon attempt to set verification metadata (confirmed_at, confirmed_by)
  const { data: d1_4, error: err1_4 } = await anon.from('customer_payments').insert({
    order_id: alphaOrder.id,
    amount: 10000,
    transaction_reference: 'UTR_FORGED_METADATA',
    status: 'confirmed',
    confirmed_at: new Date().toISOString()
  });
  const t1_4_passed = !!err1_4;
  report.push({
    test: '1.4: Anon insert confirmed_at metadata rejected by RLS',
    passed: t1_4_passed,
    details: err1_4 ? `Rejected as expected: ${err1_4.message}` : 'FAILED: metadata forgery allowed!'
  });
  console.log('Test 1.4 Passed:', t1_4_passed);

  // Test 1.5: Valid claim inserted as unverified (status=claimed) and verified in DB
  const testUtr = 'UTR' + Date.now();
  const insertRes = await anon.from('customer_payments').insert({
    order_id: alphaOrder.id,
    amount: 37500,
    transaction_reference: testUtr,
    status: 'claimed'
  });

  const { data: verifiedRow } = await admin.from('customer_payments')
    .select('id, amount, status, transaction_reference')
    .eq('transaction_reference', testUtr)
    .single();

  const t1_5_passed = !insertRes.error && verifiedRow?.status === 'claimed' && verifiedRow?.amount === 37500;
  report.push({
    test: '1.5: Legitimate claim inserted strictly as unverified status=claimed',
    passed: t1_5_passed,
    details: t1_5_passed ? `Claim inserted with status=claimed, UTR: ${testUtr} (verified in DB)` : `Error: ${insertRes.error?.message}`
  });
  console.log('Test 1.5 Passed:', t1_5_passed);

  // ----------------------------------------------------
  // SECTION 2: WRITER DATABASE MUTATION TESTS (ADVERSARIAL)
  // ----------------------------------------------------
  console.log('\n--- 2. WRITER ADVERSARIAL MUTATION TESTS ---');

  // Test 2.1: Writer Alpha attempt to modify writer_rate_per_page
  const { data: d2_1, error: err2_1 } = await writerAlpha.from('orders')
    .update({ writer_rate_per_page: 99999 })
    .eq('id', alphaOrder.id)
    .select();
  const t2_1_passed = !!err2_1;
  report.push({
    test: '2.1: Writer modifying writer_rate_per_page rejected by trigger/RLS',
    passed: t2_1_passed,
    details: err2_1 ? `Rejected: ${err2_1.message}` : 'FAILED: writer altered rate!'
  });
  console.log('Test 2.1 Passed:', t2_1_passed);

  // Test 2.2: Writer Alpha attempt to modify customer_total
  const { data: d2_2, error: err2_2 } = await writerAlpha.from('orders')
    .update({ customer_total: 999999 })
    .eq('id', alphaOrder.id)
    .select();
  const t2_2_passed = !!err2_2;
  report.push({
    test: '2.2: Writer modifying customer_total rejected by trigger/RLS',
    passed: t2_2_passed,
    details: err2_2 ? `Rejected: ${err2_2.message}` : 'FAILED: writer altered customer total!'
  });
  console.log('Test 2.2 Passed:', t2_2_passed);

  // Test 2.3: Writer Alpha attempt to modify customer_deadline
  const { data: d2_3, error: err2_3 } = await writerAlpha.from('orders')
    .update({ customer_deadline: '2099-01-01T00:00:00Z' })
    .eq('id', alphaOrder.id)
    .select();
  const t2_3_passed = !!err2_3;
  report.push({
    test: '2.3: Writer modifying customer_deadline rejected by trigger/RLS',
    passed: t2_3_passed,
    details: err2_3 ? `Rejected: ${err2_3.message}` : 'FAILED: writer altered deadline!'
  });
  console.log('Test 2.3 Passed:', t2_3_passed);

  // Test 2.4: Writer Alpha attempt to reassign writer_id
  const { data: d2_4, error: err2_4 } = await writerAlpha.from('orders')
    .update({ writer_id: '22222222-2222-2222-2222-222222222222' })
    .eq('id', alphaOrder.id)
    .select();
  const t2_4_passed = !!err2_4;
  report.push({
    test: '2.4: Writer reassigning writer_id rejected by trigger/RLS',
    passed: t2_4_passed,
    details: err2_4 ? `Rejected: ${err2_4.message}` : 'FAILED: writer reassigned order!'
  });
  console.log('Test 2.4 Passed:', t2_4_passed);

  // Test 2.5: Writer Beta attempt to update Writer Alpha's order
  const { data: d2_5, error: err2_5 } = await writerBeta.from('orders')
    .update({ status: 'submitted' })
    .eq('id', alphaOrder.id)
    .select();
  const t2_5_passed = !!err2_5 || !d2_5 || d2_5.length === 0;
  report.push({
    test: '2.5: Cross-Writer (Beta -> Alpha) update blocked by RLS',
    passed: t2_5_passed,
    details: t2_5_passed ? `Cross-writer update denied (updated rows: ${d2_5?.length || 0})` : 'FAILED: Beta modified Alpha order!'
  });
  console.log('Test 2.5 Passed:', t2_5_passed);

  // Test 2.6: Writer attempt to jump status directly to 'completed'
  const { data: d2_6, error: err2_6 } = await writerAlpha.from('orders')
    .update({ status: 'completed' })
    .eq('id', alphaOrder.id)
    .select();
  const t2_6_passed = !!err2_6;
  report.push({
    test: '2.6: Writer jumping status to completed rejected by RLS WITH CHECK',
    passed: t2_6_passed,
    details: err2_6 ? `Rejected by RLS: ${err2_6.message}` : 'FAILED: writer forced order to completed!'
  });
  console.log('Test 2.6 Passed:', t2_6_passed);

  // Test 2.7: Writer impersonating admin in order_status_history
  const { data: d2_7, error: err2_7 } = await writerAlpha.from('order_status_history').insert({
    order_id: alphaOrder.id,
    status: 'in_progress',
    changed_by: '09453ea0-a2a7-4f82-90d4-8fb764d88703', // Admin UID
    notes: 'Impersonated admin status note'
  });
  const t2_7_passed = !!err2_7;
  report.push({
    test: '2.7: Writer impersonating admin in status_history rejected by RLS',
    passed: t2_7_passed,
    details: err2_7 ? `Rejected by RLS: ${err2_7.message}` : 'FAILED: writer impersonated admin in history!'
  });
  console.log('Test 2.7 Passed:', t2_7_passed);

  // Write report
  fs.writeFileSync('docs/browser-evidence/rc1_security_closure_report.json', JSON.stringify({
    timestamp: new Date().toISOString(),
    overallResult: report.every(r => r.passed) ? 'PASSED' : 'FAILED',
    testsPassed: report.filter(r => r.passed).length,
    testsTotal: report.length,
    tests: report
  }, null, 2));

  console.log('\n========================================================');
  console.log(`RC-1 SECURITY CLOSURE: ${report.filter(r => r.passed).length}/${report.length} TESTS PASSED`);
  console.log('========================================================');
}

runSecurityClosure().catch(err => {
  console.error('Fatal error running security closure:', err);
  process.exit(1);
});
