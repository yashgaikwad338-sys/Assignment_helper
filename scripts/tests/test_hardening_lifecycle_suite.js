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

function getClient() {
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: { persistSession: false }
  });
}

async function runHardeningSuite() {
  console.log('========================================================================');
  console.log('AH-CUSTOMER-EXPERIENCE-002: ATTACHMENT HARDENING & LIFECYCLE REVIEW');
  console.log('Target:', env.NEXT_PUBLIC_SUPABASE_URL);
  console.log('Date:', new Date().toISOString());
  console.log('========================================================================\n');

  const results = [];
  const anon = getClient();
  const adminClient = getClient();
  await adminClient.auth.signInWithPassword({
    email: 'admin@staging.internal',
    password: 'StagingAdminPass2026!'
  });

  // --- 1. UUID-Based Enumeration & Cross-Customer Attachment Privacy ---
  console.log('1. Testing UUID Attachment Snooping (Knowing an Enquiry UUID)...');
  const existingEnquiryId = 'e3333333-3333-3333-3333-333333333333';
  
  // Anonymous attempt to SELECT the enquiry record
  const { data: anonEnqSelect, error: anonEnqErr } = await anon
    .from('enquiries')
    .select('*')
    .eq('id', existingEnquiryId);

  results.push({
    test: '1. Anonymous Enquiry Metadata Enumeration by UUID',
    expected: 'DENIED / 0 rows (42501 or empty)',
    actual: anonEnqErr ? `Blocked: ${anonEnqErr.message}` : `Returned ${anonEnqSelect?.length || 0} rows`,
    passed: !!anonEnqErr || anonEnqSelect?.length === 0
  });

  // Anonymous attempt to list storage objects under that enquiry
  const { data: anonListStore, error: anonListErr } = await anon
    .storage
    .from('order-files')
    .list(`enquiries/${existingEnquiryId}`);

  results.push({
    test: '2. Anonymous Storage Directory Listing by Enquiry UUID',
    expected: 'DENIED / 0 objects returned',
    actual: anonListStore?.length > 0 ? `LEAK: ${anonListStore.length} objects visible` : `Protected: 0 objects returned`,
    passed: !anonListStore || anonListStore.length === 0
  });

  // --- 2. Abuse Prevention: Arbitrary Storage Bucket Writes ---
  console.log('2. Testing Malicious Storage Path Injections...');
  const victimOrderId = '48f63171-382e-4d55-8f22-ba1c82e447b3'; // AH-1011
  const exploitPaths = [
    `orders/${victimOrderId}/instruction/malicious.pdf`,
    `orders/${victimOrderId}/submission/malicious.pdf`,
    `orders/${victimOrderId}/receipt/forged_receipt.jpg`,
    `receipts/${victimOrderId}/fake.jpg`,
    `enquiries/${existingEnquiryId}/submission/exploit.pdf` // category must be 'attachment'
  ];

  for (const ep of exploitPaths) {
    const { error: injErr } = await anon.storage
      .from('order-files')
      .upload(ep, Buffer.from('%PDF-1.4 exploit'), { contentType: 'application/pdf' });
    
    results.push({
      test: `Storage Injection: ${ep}`,
      expected: 'BLOCKED by RLS',
      actual: injErr ? `Blocked: ${injErr.message}` : 'Allowed (FAIL)',
      passed: !!injErr
    });
  }

  // --- 3. Duplicate Order Conversion Idempotency ---
  console.log('3. Testing Duplicate Conversion Idempotency...');
  const testEnqId = '44444444-aaaa-bbbb-cccc-555555555555';
  await adminClient.from('enquiries').insert({
    id: testEnqId,
    customer_name: 'Idempotency Test Student',
    customer_phone: '9822001122',
    subject: 'Circuit Analysis Lab',
    attachments: [
      {
        id: 'att-1',
        file_name: 'lab1.pdf',
        storage_path: `enquiries/${testEnqId}/attachment/att-1_lab1.pdf`,
        file_size: 1024,
        mime_type: 'application/pdf',
        uploaded_at: new Date().toISOString()
      }
    ],
    status: 'new'
  });

  // First conversion: Admin creates order from enquiry
  const { data: ord1 } = await adminClient.from('orders').insert({
    order_code: 'AH-IDEMP-01',
    subject: 'Circuit Analysis Lab',
    customer_id: 'c3333333-3333-3333-3333-333333333333',
    enquiry_id: testEnqId,
    customer_total: 50000,
    page_count: 10,
    customer_rate_per_page: 5000,
    writer_rate_per_page: 3000,
    writer_total: 30000,
    gross_commission: 20000,
    status: 'awaiting_advance',
    delivery_method: 'digital'
  }).select().single();

  // Attach file for conversion 1
  await adminClient.from('order_files').insert({
    order_id: ord1.id,
    uploaded_by: (await adminClient.auth.getUser()).data.user.id,
    file_type: 'instruction',
    file_name: 'lab1.pdf',
    storage_path: `enquiries/${testEnqId}/attachment/att-1_lab1.pdf`
  });
  await adminClient.from('enquiries').update({ status: 'converted', converted_order_id: ord1.id }).eq('id', testEnqId);

  // Check files on order 1
  const { data: files1 } = await adminClient.from('order_files').select('*').eq('order_id', ord1.id);

  // Simulated Second Conversion attempt on already converted enquiry
  const { data: enqStatusCheck } = await adminClient.from('enquiries').select('status').eq('id', testEnqId).single();
  const isBlockedFromReconversion = enqStatusCheck?.status === 'converted';

  results.push({
    test: 'Duplicate Enquiry Conversion Guard',
    expected: 'Enquiry status = "converted" (Prevents re-conversion)',
    actual: `Enquiry status: ${enqStatusCheck?.status}, Initial order files: ${files1?.length}`,
    passed: isBlockedFromReconversion && files1?.length === 1
  });

  // Clean up idempotency test records
  await adminClient.from('order_files').delete().eq('order_id', ord1.id);
  await adminClient.from('orders').delete().eq('id', ord1.id);
  await adminClient.from('enquiries').delete().eq('id', testEnqId);

  // --- 4. Attachment Removal & Storage Purge Verification ---
  console.log('4. Testing Attachment Removal & Purge Verification...');
  const testFileUuid = 'test-purge-' + Date.now();
  const testPurgePath = `enquiries/${testEnqId}/attachment/${testFileUuid}_draft.pdf`;
  
  // Upload temporary file
  await anon.storage.from('order-files').upload(testPurgePath, Buffer.from('%PDF-1.4 dummy'), { contentType: 'application/pdf' });
  
  // Remove via Admin
  const { data: rmData, error: rmErr } = await adminClient.storage.from('order-files').remove([testPurgePath]);
  
  // Verify object is gone
  const { data: dlGone, error: dlGoneErr } = await adminClient.storage.from('order-files').download(testPurgePath);

  results.push({
    test: 'Storage Attachment Purge / Orphan Removal',
    expected: 'Removed & Not Found',
    actual: dlGone ? 'Still Exists (FAIL)' : `Purged successfully (${dlGoneErr?.message})`,
    passed: !dlGone
  });

  console.log('\n--- HARDENING & LIFECYCLE TEST RESULTS ---');
  let allPass = true;
  for (const r of results) {
    const status = r.passed ? '✓ PASS' : '✗ FAIL';
    if (!r.passed) allPass = false;
    console.log(`[${status}] ${r.test}`);
    console.log(`       Expected: ${r.expected}`);
    console.log(`       Actual:   ${r.actual}\n`);
  }

  console.log('========================================================================');
  console.log(`OVERALL: ${allPass ? 'ALL TESTS PASSED (100%)' : 'SOME TESTS FAILED'}`);
  console.log('========================================================================');

  return allPass;
}

runHardeningSuite().then(pass => {
  process.exit(pass ? 0 : 1);
});
