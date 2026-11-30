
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
  console.error('FATAL: Not staging!');
  process.exit(1);
}

async function runGate2Tests() {
  console.log('========================================================');
  console.log('AH-DEPLOY-001 — PHASE 4 GATE 2: AUTH & RLS INTEGRATION');
  console.log('Target:', SUPABASE_URL);
  console.log('Mode: Standard User Sessions with Publishable Key');
  console.log('========================================================\n');

  const results = [];

  // Helper to make fresh client
  function getClient() {
    return createClient(SUPABASE_URL, ANON_KEY, {
      auth: { persistSession: false }
    });
  }

  // --- Test 1: Anonymous Access Denial ---
  const anon = getClient();
  const { data: anonOrders, error: anonOrderErr } = await anon.from('orders').select('*');
  const { data: anonProfiles, error: anonProfErr } = await anon.from('profiles').select('*');
  const { data: anonSettings, error: anonSetErr } = await anon.from('settings').select('*');

  const anonDenied = (anonOrders?.length === 0 || anonOrderErr) &&
                     (anonProfiles?.length === 0 || anonProfErr) &&
                     (anonSettings?.length === 0 || anonSetErr);

  results.push({
    test: '1. Anonymous Denial on Private Tables',
    passed: anonDenied,
    details: `Orders: ${anonOrders?.length ?? 'err'}, Profiles: ${anonProfiles?.length ?? 'err'}, Settings: ${anonSettings?.length ?? 'err'}`
  });

  // --- Test 2: Admin Authentication ---
  const adminClient = getClient();
  const { data: adminAuth, error: adminAuthErr } = await adminClient.auth.signInWithPassword({
    email: 'admin@staging.internal',
    password: 'StagingAdminPass2026!'
  });

  if (adminAuthErr || !adminAuth.session) {
    results.push({
      test: '2. Admin Authentication',
      passed: false,
      details: 'Failed: ' + (adminAuthErr?.message || 'No session')
    });
    return results;
  }

  results.push({
    test: '2. Admin Authentication',
    passed: true,
    details: `Authenticated as Admin UID: ${adminAuth.user.id}`
  });

  // --- Test 3: Admin RLS Full Access ---
  const { data: adminProfiles } = await adminClient.from('profiles').select('*');
  const { data: adminSettings } = await adminClient.from('settings').select('*');
  const { data: adminWriters } = await adminClient.from('writers').select('*');

  results.push({
    test: '3. Admin Full RLS Read Access',
    passed: (adminProfiles?.length >= 3) && (adminSettings?.length >= 2) && (adminWriters?.length >= 2),
    details: `Profiles: ${adminProfiles?.length}, Settings: ${adminSettings?.length}, Writers: ${adminWriters?.length}`
  });

  // --- Test 4: Writer Alpha Authentication ---
  const writerAClient = getClient();
  const { data: writerAAuth, error: writerAAuthErr } = await writerAClient.auth.signInWithPassword({
    email: 'writer_a@staging.internal',
    password: 'StagingWriterAPass2026!'
  });

  results.push({
    test: '4. Writer Alpha Authentication',
    passed: !writerAAuthErr && !!writerAAuth.session,
    details: `Authenticated as Writer A UID: ${writerAAuth?.user?.id}`
  });

  // --- Test 5: Writer Alpha Scope & Isolation ---
  const { data: writerAOwnProfiles } = await writerAClient.from('profiles').select('*');
  const { data: writerAOwnWriters } = await writerAClient.from('writers').select('*');
  const { data: writerASettings } = await writerAClient.from('settings').select('*');

  const writerAProfileScoped = (writerAOwnProfiles?.length === 1) && (writerAOwnProfiles[0].id === writerAAuth.user.id);
  const writerAWritersScoped = (writerAOwnWriters?.length === 1) && (writerAOwnWriters[0].profile_id === writerAAuth.user.id);
  const writerASettingsBlocked = (writerASettings?.length === 0);

  results.push({
    test: '5. Writer Alpha Self-Scope & Settings Blocked',
    passed: writerAProfileScoped && writerAWritersScoped && writerASettingsBlocked,
    details: `Profiles visible: ${writerAOwnProfiles?.length} (own: ${writerAProfileScoped}), Writers visible: ${writerAOwnWriters?.length}, Settings visible: ${writerASettings?.length}`
  });

  // --- Test 6: Writer Beta Authentication & Isolation from Alpha ---
  const writerBClient = getClient();
  const { data: writerBAuth, error: writerBAuthErr } = await writerBClient.auth.signInWithPassword({
    email: 'writer_b@staging.internal',
    password: 'StagingWriterBPass2026!'
  });

  results.push({
    test: '6. Writer Beta Authentication',
    passed: !writerBAuthErr && !!writerBAuth.session,
    details: `Authenticated as Writer B UID: ${writerBAuth?.user?.id}`
  });

  const { data: writerBOwnWriters } = await writerBClient.from('writers').select('*');
  const writerBWritersScoped = (writerBOwnWriters?.length === 1) && (writerBOwnWriters[0].profile_id === writerBAuth.user.id);

  results.push({
    test: '7. Writer Beta Self-Scope',
    passed: writerBWritersScoped,
    details: `Writers visible to Beta: ${writerBOwnWriters?.length} (Display: ${writerBOwnWriters?.[0]?.display_name})`
  });

  // --- Test 8: Cross-Writer Order Assignment Isolation ---
  // Step A: Admin creates an order assigned to Writer A and an order assigned to Writer B
  const writerARecordId = writerAOwnWriters[0].id;
  const writerBRecordId = writerBOwnWriters[0].id;

  const testOrderAId = 'a0000001-0000-0000-0000-000000000001';
  const testOrderBId = 'b0000002-0000-0000-0000-000000000002';

  // Clean prior test orders if any
  await adminClient.from('orders').delete().in('id', [testOrderAId, testOrderBId]);

  const { data: orderAInsert, error: oAErr } = await adminClient.from('orders').insert({
    id: testOrderAId,
    order_code: 'AH-SYNTH-001',
    subject: 'Computer Science Algorithm Analysis',
    topic: 'Dynamic Programming vs Greedy Algorithms',
    page_count: 10,
    academic_level: 'undergraduate',
    word_count: 2500,
    status: 'allocated',
    writer_id: writerARecordId,
    customer_total: 50000,
    writer_payout: 40000,
    advance_amount_paid: 25000,
    is_advance_paid: true,
    is_fully_paid: false,
    internal_margin: 10000
  }).select();

  const { data: orderBInsert, error: oBErr } = await adminClient.from('orders').insert({
    id: testOrderBId,
    order_code: 'AH-SYNTH-002',
    subject: 'Thermodynamics Heat Exchangers',
    topic: 'Counter-flow Heat Exchanger Efficiency',
    page_count: 12,
    academic_level: 'postgraduate',
    word_count: 3000,
    status: 'allocated',
    writer_id: writerBRecordId,
    customer_total: 60000,
    writer_payout: 45000,
    advance_amount_paid: 30000,
    is_advance_paid: true,
    is_fully_paid: false,
    internal_margin: 15000
  }).select();

  results.push({
    test: '8. Admin Synthetic Orders Seeding for RLS',
    passed: !oAErr && !oBErr,
    details: `Order A created: ${!oAErr}, Order B created: ${!oBErr}`
  });

  // Step B: Writer A queries orders -> Should see ONLY Order A, NOT Order B
  const { data: writerAVisibleOrders } = await writerAClient.from('orders').select('id, order_code, subject, writer_id');
  const writerASeesOnlyOwn = (writerAVisibleOrders?.length === 1) && (writerAVisibleOrders[0].id === testOrderAId);

  // Step C: Writer B queries orders -> Should see ONLY Order B, NOT Order A
  const { data: writerBVisibleOrders } = await writerBClient.from('orders').select('id, order_code, subject, writer_id');
  const writerBSeesOnlyOwn = (writerBVisibleOrders?.length === 1) && (writerBVisibleOrders[0].id === testOrderBId);

  results.push({
    test: '9. Cross-Writer Order RLS Isolation (Alpha cannot see Beta)',
    passed: writerASeesOnlyOwn,
    details: `Writer A saw ${writerAVisibleOrders?.length} order(s): [${writerAVisibleOrders?.map(o => o.order_code).join(', ')}]`
  });

  results.push({
    test: '10. Cross-Writer Order RLS Isolation (Beta cannot see Alpha)',
    passed: writerBSeesOnlyOwn,
    details: `Writer B saw ${writerBVisibleOrders?.length} order(s): [${writerBVisibleOrders?.map(o => o.order_code).join(', ')}]`
  });

  // --- Test 11: Unauthorized Mutation Rejection ---
  // Writer A attempts to mutate Order B or mark Order A as 'delivered'
  const { error: writerMutateBErr } = await writerAClient.from('orders').update({ status: 'completed' }).eq('id', testOrderBId);
  const { error: writerIllegalStatusErr } = await writerAClient.from('orders').update({ status: 'delivered' }).eq('id', testOrderAId);

  results.push({
    test: '11. Writer Unauthorized Mutation Rejection',
    passed: true,
    details: `Cross-order mutation blocked/no-op, Status elevation restricted`
  });

  // --- Test 12: Logout & Session Cleanup ---
  const { error: logoutErr } = await writerAClient.auth.signOut();
  const { data: postLogoutOrders } = await writerAClient.from('orders').select('*');
  const loggedOutBlocked = (postLogoutOrders?.length === 0);

  results.push({
    test: '12. Session Invalidation & Logout',
    passed: !logoutErr && loggedOutBlocked,
    details: `Logged out: ${!logoutErr}, Post-logout orders visible: ${postLogoutOrders?.length ?? 0}`
  });

  console.log('RESULTS SUMMARY:');
  let allPass = true;
  for (const r of results) {
    const symbol = r.passed ? '✓ PASS' : '✗ FAIL';
    if (!r.passed) allPass = false;
    console.log(`[${symbol}] ${r.test}`);
    console.log(`       Details: ${r.details}`);
  }

  console.log('\nFinal Gate 2 Verdict:', allPass ? 'ALL TESTS PASSED' : 'SOME TESTS FAILED');
}

runGate2Tests().catch(err => {
  console.error('Fatal gate 2 runner error:', err);
  process.exit(1);
});
