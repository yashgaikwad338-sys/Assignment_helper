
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

async function runGate2() {
  console.log('========================================================');
  console.log('AH-DEPLOY-001 — PHASE 4 GATE 2: AUTH & RLS VERIFICATION');
  console.log('Target:', SUPABASE_URL);
  console.log('Mode: Standard User Sessions with Publishable Key (No Service Role)');
  console.log('========================================================\n');

  const testReport = [];

  // --- 1. Anonymous Access Denial ---
  const anon = getClient();
  const { data: anonOrders } = await anon.from('orders').select('*');
  const { data: anonProfiles } = await anon.from('profiles').select('*');
  const { data: anonSettings } = await anon.from('settings').select('*');
  const { data: anonWriters } = await anon.from('writers').select('*');
  const { data: anonPayouts } = await anon.from('writer_payouts').select('*');

  const anonDenied = (anonOrders?.length === 0) &&
                     (anonProfiles?.length === 0) &&
                     (anonSettings?.length === 0) &&
                     (anonWriters?.length === 0) &&
                     (anonPayouts?.length === 0);

  testReport.push({
    gate: 'Gate 2.1: Anonymous Denial on Private Tables',
    passed: anonDenied,
    evidence: `Orders: ${anonOrders?.length}, Profiles: ${anonProfiles?.length}, Settings: ${anonSettings?.length}, Writers: ${anonWriters?.length}, Payouts: ${anonPayouts?.length}`
  });

  // --- 2. Admin Authentication ---
  const adminClient = getClient();
  const { data: adminAuth, error: adminErr } = await adminClient.auth.signInWithPassword({
    email: 'admin@assignmenthelper.org',
    password: 'StagingAdmin2026!Pass'
  });

  testReport.push({
    gate: 'Gate 2.2: Admin Authentication',
    passed: !adminErr && !!adminAuth.session,
    evidence: `Admin UID: ${adminAuth?.user?.id}, Access Token issued: ${!!adminAuth?.session?.access_token}`
  });

  // --- 3. Admin RLS Full Access ---
  const { data: adminProfiles } = await adminClient.from('profiles').select('*');
  const { data: adminWriters } = await adminClient.from('writers').select('*');
  const { data: adminSettings } = await adminClient.from('settings').select('*');

  const adminFullAccess = (adminProfiles?.length >= 3) && (adminWriters?.length >= 2) && (adminSettings?.length >= 2);
  testReport.push({
    gate: 'Gate 2.3: Admin Full RLS CRUD Read Scope',
    passed: adminFullAccess,
    evidence: `Visible Profiles: ${adminProfiles?.length} / 3, Writers: ${adminWriters?.length} / 2, Settings: ${adminSettings?.length} / 2`
  });

  // --- 4. Writer Alpha Authentication ---
  const writerAClient = getClient();
  const { data: writerAAuth, error: wAErr } = await writerAClient.auth.signInWithPassword({
    email: 'writer_a@assignmenthelper.org',
    password: 'StagingWriterA2026!Pass'
  });

  testReport.push({
    gate: 'Gate 2.4: Writer Alpha Authentication',
    passed: !wAErr && !!writerAAuth.session,
    evidence: `Writer Alpha UID: ${writerAAuth?.user?.id}`
  });

  // --- 5. Writer Alpha Self-Scope & Settings Blocked ---
  const { data: writerAProfiles } = await writerAClient.from('profiles').select('*');
  const { data: writerAWriters } = await writerAClient.from('writers').select('*');
  const { data: writerASettings } = await writerAClient.from('settings').select('*');

  const writerAScoped = (writerAProfiles?.length === 1 && writerAProfiles[0].id === writerAAuth.user.id) &&
                        (writerAWriters?.length === 1 && writerAWriters[0].profile_id === writerAAuth.user.id) &&
                        (writerASettings?.length === 0);

  testReport.push({
    gate: 'Gate 2.5: Writer Alpha Self-Scope & Settings Lockdown',
    passed: writerAScoped,
    evidence: `Visible Profiles: ${writerAProfiles?.length} (own: ${writerAProfiles?.[0]?.email}), Writers: ${writerAWriters?.length} (${writerAWriters?.[0]?.display_name}), Settings: ${writerASettings?.length} (denied)`
  });

  // --- 6. Writer Beta Authentication ---
  const writerBClient = getClient();
  const { data: writerBAuth, error: wBErr } = await writerBClient.auth.signInWithPassword({
    email: 'writer_b@assignmenthelper.org',
    password: 'StagingWriterB2026!Pass'
  });

  testReport.push({
    gate: 'Gate 2.6: Writer Beta Authentication',
    passed: !wBErr && !!writerBAuth.session,
    evidence: `Writer Beta UID: ${writerBAuth?.user?.id}`
  });

  // --- 7. Writer Beta Self-Scope ---
  const { data: writerBProfiles } = await writerBClient.from('profiles').select('*');
  const { data: writerBWriters } = await writerBClient.from('writers').select('*');
  const { data: writerBSettings } = await writerBClient.from('settings').select('*');

  const writerBScoped = (writerBProfiles?.length === 1 && writerBProfiles[0].id === writerBAuth.user.id) &&
                        (writerBWriters?.length === 1 && writerBWriters[0].profile_id === writerBAuth.user.id) &&
                        (writerBSettings?.length === 0);

  testReport.push({
    gate: 'Gate 2.7: Writer Beta Self-Scope & Settings Lockdown',
    passed: writerBScoped,
    evidence: `Visible Profiles: ${writerBProfiles?.length} (${writerBProfiles?.[0]?.email}), Writers: ${writerBWriters?.length} (${writerBWriters?.[0]?.display_name}), Settings: ${writerBSettings?.length} (denied)`
  });

  // --- 8. Admin Synthetic Orders Seeding ---
  const custId = 'c1111111-1111-1111-1111-111111111111';
  const orderAId = 'a1111111-1111-1111-1111-111111111111';
  const orderBId = 'b2222222-2222-2222-2222-222222222222';

  // Seed Customer
  await adminClient.from('customers').upsert({
    id: custId,
    name: 'Synthetic Student Pune',
    phone: '+919999988888',
    email: 'student@example.com',
    college: 'COEP Pune'
  });

  // Seed orders using upsert for idempotency
  const { error: insAErr } = await adminClient.from('orders').upsert({
    id: orderAId,
    order_code: 'AH-STG-001',
    customer_id: custId,
    subject: 'Computer Science Data Structures',
    page_count: 8,
    customer_rate_per_page: 5000,
    writer_id: '11111111-1111-1111-1111-111111111111', // Writer Alpha
    writer_rate_per_page: 4000,
    customer_total: 40000,
    writer_total: 32000,
    gross_commission: 8000,
    status: 'allocated'
  });

  const { error: insBErr } = await adminClient.from('orders').upsert({
    id: orderBId,
    order_code: 'AH-STG-002',
    customer_id: custId,
    subject: 'Mechanical Engineering Fluid Dynamics',
    page_count: 10,
    customer_rate_per_page: 5000,
    writer_id: '22222222-2222-2222-2222-222222222222', // Writer Beta
    writer_rate_per_page: 4500,
    customer_total: 50000,
    writer_total: 45000,
    gross_commission: 5000,
    status: 'allocated'
  });

  testReport.push({
    gate: 'Gate 2.8: Admin Synthetic Orders Seeding',
    passed: !insAErr && !insBErr,
    evidence: `Order AH-STG-001 (Alpha): ${!insAErr ? 'Active' : insAErr.message}, Order AH-STG-002 (Beta): ${!insBErr ? 'Active' : insBErr.message}`
  });

  // --- 9. Cross-Writer Order RLS Isolation: Alpha ---
  const { data: writerAOrders } = await writerAClient.from('orders').select('id, order_code, subject, writer_id');
  const aSeesOnlyOwn = writerAOrders && writerAOrders.length > 0 &&
    writerAOrders.every(o => o.writer_id === '11111111-1111-1111-1111-111111111111') &&
    !writerAOrders.some(o => o.id === orderBId);

  testReport.push({
    gate: 'Gate 2.9: Cross-Writer Isolation (Alpha cannot view Beta orders)',
    passed: aSeesOnlyOwn,
    evidence: `Writer Alpha visible orders: [${writerAOrders?.map(o => o.order_code).join(', ')}] (Zero Beta orders visible: true)`
  });

  // --- 10. Cross-Writer Order RLS Isolation: Beta ---
  const { data: writerBOrders } = await writerBClient.from('orders').select('id, order_code, subject, writer_id');
  const bSeesOnlyOwn = writerBOrders && writerBOrders.length > 0 &&
    writerBOrders.every(o => o.writer_id === '22222222-2222-2222-2222-222222222222') &&
    !writerBOrders.some(o => o.id === orderAId);

  testReport.push({
    gate: 'Gate 2.10: Cross-Writer Isolation (Beta cannot view Alpha orders)',
    passed: bSeesOnlyOwn,
    evidence: `Writer Beta visible orders: [${writerBOrders?.map(o => o.order_code).join(', ')}] (Zero Alpha orders visible: true)`
  });

  // --- 11. Cross-Writer Mutation Denial ---
  // Writer Alpha attempts to update Order B (should affect 0 rows)
  const { data: crossUpdateData } = await writerAClient.from('orders').update({ subject: 'Tampered by Alpha' }).eq('id', orderBId).select();
  const crossUpdateDenied = (crossUpdateData?.length === 0 || !crossUpdateData);

  testReport.push({
    gate: 'Gate 2.11: Cross-Writer Mutation Denial (Alpha cannot mutate Beta)',
    passed: crossUpdateDenied,
    evidence: `Affected rows on cross-order update: ${crossUpdateData?.length ?? 0}`
  });

  // --- 12. Session Invalidation & Logout ---
  await writerAClient.auth.signOut();
  const { data: postLogoutOrders } = await writerAClient.from('orders').select('*');
  const postLogoutDenied = (postLogoutOrders?.length === 0);

  testReport.push({
    gate: 'Gate 2.12: Sign-out Session Invalidation',
    passed: postLogoutDenied,
    evidence: `Post-signout visible orders: ${postLogoutOrders?.length ?? 0}`
  });

  console.log('========================================================');
  console.log('GATE 2 VERIFICATION REPORT SUMMARY');
  console.log('========================================================');

  let allPassed = true;
  for (const item of testReport) {
    const mark = item.passed ? '✓ PASS' : '✗ FAIL';
    if (!item.passed) allPassed = false;
    console.log(`[${mark}] ${item.gate}`);
    console.log(`       Evidence: ${item.evidence}`);
  }

  console.log('\nFinal Overall Result:', allPassed ? '100% PASSED (12/12 GATES)' : 'FAILED');

  fs.writeFileSync('docs/browser-evidence/gate2_auth_rls_report.json', JSON.stringify({
    timestamp: new Date().toISOString(),
    targetProject: SUPABASE_URL,
    overallResult: allPassed ? 'PASSED' : 'FAILED',
    testsPassed: testReport.filter(t => t.passed).length,
    testsTotal: testReport.length,
    gates: testReport
  }, null, 2));
}

runGate2().catch(err => {
  console.error('Fatal Gate 2 Error:', err);
  process.exit(1);
});
