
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

const TRACKING_TOKEN_REGEX = /^ah_trk_[0-9a-f]{64}$/;

function validateTrackingToken(token) {
  if (!token || typeof token !== 'string') return { valid: false, error: 'Access Denied: Missing token' };
  const trimmed = token.trim();
  if (trimmed.length !== 71) return { valid: false, error: 'Invalid token length: must be exactly 71 characters' };
  if (!trimmed.startsWith('ah_trk_')) return { valid: false, error: 'Access Denied: Customer tracking strictly requires your 256-bit tracking token' };
  if (!TRACKING_TOKEN_REGEX.test(trimmed)) return { valid: false, error: 'Invalid token format: must contain 64 lowercase hexadecimal characters' };
  return { valid: true };
}

async function runGate5() {
  console.log('========================================================');
  console.log('AH-DEPLOY-001 — PHASE 4 GATE 5: TRACKING SECURITY');
  console.log('Target:', SUPABASE_URL);
  console.log('Mode: 256-bit CSPRNG Token Verification & Leakage Defense');
  console.log('========================================================\n');

  const report = [];

  const admin = getClient();
  await admin.auth.signInWithPassword({
    email: 'admin@assignmenthelper.org',
    password: 'StagingAdmin2026!Pass'
  });

  const anon = getClient();

  // Fetch genuine active order with token
  const { data: order } = await admin.from('orders')
    .select('order_code, tracking_token, subject, customer_total, gross_commission, writer_total, customer:customers(phone, email, name)')
    .not('tracking_token', 'is', null)
    .limit(1)
    .single();

  const realToken = order.tracking_token;

  // --- Test 1: Valid 256-bit Token Resolution via Secure RPC ---
  const { data: trackedOrder, error: trackErr } = await anon.rpc('track_order_by_token', { p_token: realToken });

  const validPassed = !trackErr &&
                      !!trackedOrder &&
                      trackedOrder.order_code === order.order_code &&
                      trackedOrder.subject === order.subject;

  report.push({
    gate: 'Gate 5.1: Valid 256-bit Token Lookup',
    passed: validPassed,
    details: `Resolved Order: ${trackedOrder?.order_code}, Subject: ${trackedOrder?.subject}`
  });

  // --- Test 2: PII & Financial Margin Non-Leakage ---
  const resData = trackedOrder || {};
  const hasPhone = ('phone' in resData) || ('customer_phone' in resData) || JSON.stringify(resData).includes(order.customer?.phone);
  const hasEmail = ('email' in resData) || ('customer_email' in resData) || JSON.stringify(resData).includes(order.customer?.email);
  const hasGrossCommission = ('gross_commission' in resData) || ('grossCommission' in resData);
  const hasWriterPayout = ('writer_total' in resData) || ('writer_payout' in resData) || ('writer_id' in resData);

  const maskedName = resData.masked_student_name;
  const isNameProperlyMasked = maskedName && maskedName.includes('***');

  const zeroLeakage = !hasPhone && !hasEmail && !hasGrossCommission && !hasWriterPayout && isNameProperlyMasked;

  report.push({
    gate: 'Gate 5.2: Zero PII and Margin Leakage Protection',
    passed: zeroLeakage,
    details: `Phone Leaked: ${hasPhone}, Email Leaked: ${hasEmail}, Margin Leaked: ${hasGrossCommission}, Writer Total Leaked: ${hasWriterPayout}, Masked Name: ${maskedName}`
  });

  // --- Test 3: Invalid Length Rejection (< 71 chars) ---
  const shortToken = 'ah_trk_1234567890abcdef';
  const shortVal = validateTrackingToken(shortToken);
  const { data: shortRpcData } = await anon.rpc('track_order_by_token', { p_token: shortToken });

  report.push({
    gate: 'Gate 5.3: Short Token Rejection',
    passed: !shortVal.valid && shortRpcData === null,
    details: `Format validation: ${shortVal.error}, Database RPC returned null: ${shortRpcData === null}`
  });

  // --- Test 4: Malformed Prefix Rejection ---
  const badPrefix = 'token_ah_' + 'a'.repeat(62);
  const prefixVal = validateTrackingToken(badPrefix);
  const { data: prefixRpcData } = await anon.rpc('track_order_by_token', { p_token: badPrefix });

  report.push({
    gate: 'Gate 5.4: Malformed Prefix Rejection',
    passed: !prefixVal.valid && prefixRpcData === null,
    details: `Format validation: ${prefixVal.error}, Database RPC returned null: ${prefixRpcData === null}`
  });

  // --- Test 5: Uppercase Character Rejection ---
  const upperToken = 'ah_trk_' + 'A'.repeat(64);
  const upperVal = validateTrackingToken(upperToken);
  const { data: upperRpcData } = await anon.rpc('track_order_by_token', { p_token: upperToken });

  report.push({
    gate: 'Gate 5.5: Non-canonical (Uppercase) Token Rejection',
    passed: !upperVal.valid && upperRpcData === null,
    details: `Format validation: ${upperVal.error}, Database RPC returned null: ${upperRpcData === null}`
  });

  // --- Test 6: Insecure Sequential Order Code Fallback Denial ---
  const seqToken = 'AH-1042';
  const seqVal = validateTrackingToken(seqToken);
  const { data: seqRpcData } = await anon.rpc('track_order_by_token', { p_token: seqToken });

  report.push({
    gate: 'Gate 5.6: Insecure Sequential Order Code Lookup Denial',
    passed: !seqVal.valid && seqRpcData === null,
    details: `Format validation: ${seqVal.error}, Database RPC returned null: ${seqRpcData === null}`
  });

  // --- Test 7: Phone Number Fallback Denial ---
  const phoneToken = '+919822011223';
  const phoneVal = validateTrackingToken(phoneToken);
  const { data: phoneRpcData } = await anon.rpc('track_order_by_token', { p_token: phoneToken });

  report.push({
    gate: 'Gate 5.7: Phone Number Anonymous Lookup Denial',
    passed: !phoneVal.valid && phoneRpcData === null,
    details: `Format validation: ${phoneVal.error}, Database RPC returned null: ${phoneRpcData === null}`
  });

  // --- Test 8: Nonexistent Valid-Format Token (No Match) ---
  const nonExistentToken = 'ah_trk_' + 'f'.repeat(64);
  const nonExistentVal = validateTrackingToken(nonExistentToken);
  const { data: nonExistentRpcData } = await anon.rpc('track_order_by_token', { p_token: nonExistentToken });

  report.push({
    gate: 'Gate 5.8: Nonexistent 256-bit Token Lookup Rejection',
    passed: nonExistentVal.valid && nonExistentRpcData === null,
    details: `Valid format, but no matching order in DB -> returned null`
  });

  console.log('========================================================');
  console.log('GATE 5 TRACKING SECURITY VERIFICATION REPORT');
  console.log('========================================================');

  let allPassed = true;
  for (const item of report) {
    const mark = item.passed ? '✓ PASS' : '✗ FAIL';
    if (!item.passed) allPassed = false;
    console.log(`[${mark}] ${item.gate}`);
    console.log(`       Details: ${item.details}`);
  }

  console.log('\nFinal Overall Result:', allPassed ? '100% PASSED (8/8 GATES)' : 'FAILED');

  fs.writeFileSync('docs/browser-evidence/gate5_tracking_security_report.json', JSON.stringify({
    timestamp: new Date().toISOString(),
    targetProject: SUPABASE_URL,
    overallResult: allPassed ? 'PASSED' : 'FAILED',
    gatesPassed: report.filter(t => t.passed).length,
    gatesTotal: report.length,
    gates: report
  }, null, 2));
}

runGate5().catch(err => {
  console.error('Fatal Gate 5 Error:', err);
  process.exit(1);
});
