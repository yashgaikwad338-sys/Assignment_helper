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

async function runRevision2Tests() {
  console.log('=== AH-PHASE-5: MIGRATION 009 REVISION 2 TEST SUITE ===\n');
  const serviceRole = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
  const anon = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

  // Authenticate Admin client
  const adminClient = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const { data: adminAuth, error: authErr } = await adminClient.auth.signInWithPassword({
    email: 'admin@staging.internal',
    password: 'StagingAdminPass2026!'
  });
  if (authErr) throw new Error('Admin auth failed: ' + authErr.message);

  // Authenticate Writer Alpha client (Non-admin)
  const writerClient = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const { data: writerAuth, error: writerErr } = await writerClient.auth.signInWithPassword({
    email: 'writer_a@staging.internal',
    password: 'StagingWriterPass2026!'
  });
  if (writerErr) throw new Error('Writer auth failed: ' + writerErr.message);

  // Get customer
  const { data: anyCust } = await serviceRole.from('customers').select('id').limit(1).single();
  const customerId = anyCust.id;

  // Create isolated test order: Total 10,000 paise (Rs. 100), Advance required 5,000 paise (50%)
  const token = 'ah_trk_' + require('crypto').randomBytes(32).toString('hex');
  const orderCode = `AH-TEST-REV2-${Math.floor(1000 + Math.random() * 9000)}`;

  const { data: order, error: ordErr } = await serviceRole
    .from('orders')
    .insert({
      order_code: orderCode,
      tracking_token: token,
      customer_id: customerId,
      subject: 'Phase 5 Revision 2 Test Order',
      page_count: 2,
      customer_rate_per_page: 5000,
      customer_total: 10000,
      status: 'awaiting_advance'
    })
    .select()
    .single();

  if (ordErr) throw new Error('Failed to create test order: ' + ordErr.message);
  console.log(`Test Fixture Created: Order ${order.order_code} (ID: ${order.id})`);

  // -------------------------------------------------------------
  // TEST 1: Claimed payment verifies successfully
  // -------------------------------------------------------------
  console.log('\n--- TEST 1: Claimed payment verifies successfully ---');
  const utr1 = `UTR-REV2-1-${Date.now()}`;
  const { data: pay1 } = await serviceRole
    .from('customer_payments')
    .insert({
      order_id: order.id,
      amount: 3000,
      method: 'upi',
      status: 'claimed',
      transaction_reference: utr1,
      notes: 'Instalment 1'
    })
    .select()
    .single();

  const { data: rpcRes1, error: rpcErr1 } = await adminClient.rpc('verify_payment_claim_atomic', {
    p_payment_id: pay1.id,
    p_notes: 'Verified by Staging Admin'
  });

  if (rpcErr1) throw new Error('Test 1 failed: ' + rpcErr1.message);
  console.log('Payment 1 verified via atomic RPC:', rpcRes1);
  console.log('Result 1: PASS (total_confirmed_paise =', rpcRes1[0]?.total_confirmed_paise, ', transitioned =', rpcRes1[0]?.transitioned_to_ready_to_allocate, ')');

  // -------------------------------------------------------------
  // TEST 2: Already-confirmed retry returns the correct confirmed total
  // -------------------------------------------------------------
  console.log('\n--- TEST 2: Already-confirmed retry returns correct confirmed total ---');
  const { data: rpcResRetry, error: rpcErrRetry } = await adminClient.rpc('verify_payment_claim_atomic', {
    p_payment_id: pay1.id,
    p_notes: 'Duplicate verification attempt'
  });

  if (rpcErrRetry) throw new Error('Test 2 failed: ' + rpcErrRetry.message);
  const retryTotal = rpcResRetry[0]?.total_confirmed_paise;
  const retryTransitioned = rpcResRetry[0]?.transitioned_to_ready_to_allocate;
  console.log('Retry response:', rpcResRetry);
  if (retryTotal !== 3000 || retryTransitioned !== false) {
    throw new Error(`Test 2 assertion failed: expected total 3000, got ${retryTotal}; expected transitioned=false, got ${retryTransitioned}`);
  }
  console.log('Result 2: PASS (Returned actual confirmed total 3000, transitioned = false, idempotent)');

  // -------------------------------------------------------------
  // TEST 3: Rejected payment cannot be confirmed
  // -------------------------------------------------------------
  console.log('\n--- TEST 3: Rejected payment cannot be confirmed ---');
  const utrReject = `UTR-REJ-${Date.now()}`;
  const { data: payReject } = await serviceRole
    .from('customer_payments')
    .insert({
      order_id: order.id,
      amount: 2000,
      method: 'upi',
      status: 'rejected',
      rejection_reason: 'Invalid receipt provided',
      transaction_reference: utrReject
    })
    .select()
    .single();

  const { data: rpcResRej, error: rpcErrRej } = await adminClient.rpc('verify_payment_claim_atomic', {
    p_payment_id: payReject.id,
    p_notes: 'Attempting to confirm rejected claim'
  });

  if (!rpcErrRej) {
    throw new Error('Test 3 failed: RPC allowed confirming a rejected payment!');
  }
  console.log('Attempt to confirm rejected payment rejected with expected error:', rpcErrRej.message);
  console.log('Result 3: PASS (Rejected payment cannot be verified or resurrected)');

  // -------------------------------------------------------------
  // TEST 4: Two simultaneous claims with same UTR cannot both be inserted
  // -------------------------------------------------------------
  console.log('\n--- TEST 4: Duplicate UTR uniqueness across active statuses ---');
  const duplicateUtr = `UTR-RACE-${Date.now()}`;
  // First insert
  const { error: insErr1 } = await serviceRole.from('customer_payments').insert({
    order_id: order.id,
    amount: 1000,
    status: 'claimed',
    transaction_reference: duplicateUtr
  });
  if (insErr1) throw new Error('Initial insert failed: ' + insErr1.message);

  // Second insert with same UTR
  const { error: insErr2 } = await serviceRole.from('customer_payments').insert({
    order_id: order.id,
    amount: 1000,
    status: 'claimed',
    transaction_reference: duplicateUtr
  });

  if (!insErr2) {
    throw new Error('Test 4 failed: Database allowed duplicate active UTR insertion!');
  }
  console.log('Second insert with identical UTR blocked with error code:', insErr2.code, `(${insErr2.message})`);
  console.log('Result 4: PASS (idx_customer_payments_unique_active_utr strictly prevents duplicate active UTR)');

  // -------------------------------------------------------------
  // TEST 5 & 6: Concurrent verifications produce correct total & advance transition happens once
  // -------------------------------------------------------------
  console.log('\n--- TEST 5 & 6: Concurrent verifications & single advance threshold transition ---');
  // Order customer_total = 10,000 paise. Advance threshold = 5,000 paise.
  // Current confirmed = 3,000 paise.
  // Insert Claim A (2,500 paise) and Claim B (2,500 paise).
  // Verifying both pushes total to 8,000 paise (>= 5,000 paise).
  const utrA = `UTR-CONC-A-${Date.now()}`;
  const utrB = `UTR-CONC-B-${Date.now()}`;

  const { data: payA } = await serviceRole.from('customer_payments').insert({
    order_id: order.id,
    amount: 2500,
    status: 'claimed',
    transaction_reference: utrA
  }).select().single();

  const { data: payB } = await serviceRole.from('customer_payments').insert({
    order_id: order.id,
    amount: 2500,
    status: 'claimed',
    transaction_reference: utrB
  }).select().single();

  console.log('Executing simultaneous concurrent verifications for Claim A (2500 paise) and Claim B (2500 paise)...');
  const [resA, resB] = await Promise.all([
    adminClient.rpc('verify_payment_claim_atomic', { p_payment_id: payA.id, p_notes: 'Concurrent verify A' }),
    adminClient.rpc('verify_payment_claim_atomic', { p_payment_id: payB.id, p_notes: 'Concurrent verify B' })
  ]);

  if (resA.error) throw new Error('Concurrent verify A failed: ' + resA.error.message);
  if (resB.error) throw new Error('Concurrent verify B failed: ' + resB.error.message);

  // Check final order state
  const { data: finalOrder } = await serviceRole.from('orders').select('status').eq('id', order.id).single();
  const { data: historyEntries } = await serviceRole
    .from('order_status_history')
    .select('*')
    .eq('order_id', order.id)
    .eq('new_status', 'ready_to_allocate');

  // Check all confirmed payments sum
  const { data: allPayments } = await serviceRole
    .from('customer_payments')
    .select('amount')
    .eq('order_id', order.id)
    .eq('status', 'confirmed');

  const finalTotal = allPayments.reduce((s, p) => s + p.amount, 0);
  console.log(`Final confirmed payments sum: ${finalTotal} paise (Expected: 8000 paise)`);
  console.log(`Final order status: ${finalOrder.status} (Expected: ready_to_allocate)`);
  console.log(`Order status history transitions to ready_to_allocate: ${historyEntries.length} (Expected: 1)`);

  if (finalTotal !== 8000) throw new Error(`Incorrect confirmed total: ${finalTotal}`);
  if (finalOrder.status !== 'ready_to_allocate') throw new Error(`Incorrect final status: ${finalOrder.status}`);
  if (historyEntries.length !== 1) throw new Error(`Expected exactly 1 transition history entry, found: ${historyEntries.length}`);

  console.log('Result 5 & 6: PASS (Exact total 8000 paise, 0 lost updates, transition occurred exactly once)');

  // -------------------------------------------------------------
  // TEST 7: Non-admin RPC invocation is rejected
  // -------------------------------------------------------------
  console.log('\n--- TEST 7: Non-admin RPC invocation is rejected ---');
  const { data: payNonAdmin } = await serviceRole.from('customer_payments').insert({
    order_id: order.id,
    amount: 1000,
    status: 'claimed',
    transaction_reference: `UTR-NONADMIN-${Date.now()}`
  }).select().single();

  const { data: writerRpcRes, error: writerRpcErr } = await writerClient.rpc('verify_payment_claim_atomic', {
    p_payment_id: payNonAdmin.id,
    p_notes: 'Writer attempt'
  });

  if (!writerRpcErr) {
    throw new Error('Test 7 failed: Writer was permitted to execute verify_payment_claim_atomic!');
  }
  console.log('Writer execution blocked with error:', writerRpcErr.message);
  console.log('Result 7: PASS (Unauthorized caller blocked: Only administrator can verify payment claims)');

  console.log('\n=== ALL 7 REVISION 2 TESTS COMPLETED SUCCESSFULLY ===\n');
}

runRevision2Tests().catch(err => {
  console.error('Test suite failed:', err);
  process.exit(1);
});
