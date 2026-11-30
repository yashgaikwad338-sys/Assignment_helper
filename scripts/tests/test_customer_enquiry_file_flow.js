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

async function runEnquiryFileWorkflowTests() {
  console.log('====================================================================');
  console.log('AH-CUSTOMER-EXPERIENCE-002: CUSTOMER FILE UPLOAD & CONVERSION TESTS');
  console.log('Target Staging:', env.NEXT_PUBLIC_SUPABASE_URL);
  console.log('Date:', new Date().toISOString());
  console.log('====================================================================\n');

  const results = [];
  const testEnquiryId = '99999999-aaaa-bbbb-cccc-000000000001';
  const anon = getClient();

  // --- Step 1: Customer File Upload to Private Storage ---
  console.log('1. Customer Uploading Attachment as Anonymous User...');
  const testFileName = 'Pune_Univ_DSP_Manual.pdf';
  const fileUuid = '88888888-1111-2222-3333-444444444444';
  const storagePath = `enquiries/${testEnquiryId}/attachment/${fileUuid}_${testFileName}`;
  const pdfContent = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Title (Pune Univ DSP Manual) >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF');

  const { data: upData, error: upErr } = await anon.storage
    .from('order-files')
    .upload(storagePath, pdfContent, { contentType: 'application/pdf' });

  results.push({
    test: '1. Anonymous Customer Upload to enquiries/{enquiry_id}/attachment/*',
    expected: 'SUCCESS',
    actual: upErr ? `Failed: ${upErr.message}` : `Uploaded path: ${upData?.path}`,
    passed: !upErr && !!upData?.path
  });

  // --- Step 2: Customer Attempts Malicious Upload to /submission or /receipt ---
  console.log('2. Customer Attempting Unauthorized Storage Uploads...');
  const badPath = `orders/${testEnquiryId}/submission/exploit.pdf`;
  const { error: badErr } = await anon.storage
    .from('order-files')
    .upload(badPath, pdfContent, { contentType: 'application/pdf' });

  results.push({
    test: '2. Anonymous Upload to Foreign Path (orders/.../submission)',
    expected: 'BLOCKED by RLS',
    actual: badErr ? `Blocked: ${badErr.message}` : 'Allowed (FAIL)',
    passed: !!badErr
  });

  // --- Step 3: Anonymous Download Attempt (Must be denied) ---
  console.log('3. Anonymous Download Attempt from Private Storage...');
  const { data: dlAnon, error: dlAnonErr } = await anon.storage
    .from('order-files')
    .download(storagePath);

  results.push({
    test: '3. Anonymous Download Attempt on Uploaded Attachment',
    expected: 'DENIED / Object not found',
    actual: dlAnon ? 'Downloaded (LEAK!)' : `Denied: ${dlAnonErr?.message}`,
    passed: !dlAnon
  });

  // --- Step 4: Submit Enquiry with Attachment Metadata ---
  console.log('4. Submitting Customer Enquiry with Attachment Metadata...');
  const attachmentMeta = [
    {
      id: fileUuid,
      file_name: testFileName,
      storage_path: storagePath,
      file_size: pdfContent.length,
      mime_type: 'application/pdf',
      uploaded_at: new Date().toISOString()
    }
  ];

  // Note: Anon INSERT is permitted; .select() is denied for anon to protect customer privacy
  const { error: enqErr } = await anon
    .from('enquiries')
    .insert({
      id: testEnquiryId,
      customer_name: 'Tanvi Deshmukh',
      customer_phone: '9822998877',
      customer_email: 'tanvi.deshmukh@pune.ac.in',
      subject: 'Digital Signal Processing Lab Manual',
      estimated_pages: 18,
      description: 'Handwritten solution for SPPU experiments 1 to 5',
      attachments: attachmentMeta,
      status: 'new'
    });

  results.push({
    test: '4. Public Customer Enquiry Insertion with JSONB Attachments',
    expected: 'SUCCESS',
    actual: enqErr ? `Failed: ${enqErr.message}` : `Successfully logged enquiry with ${attachmentMeta.length} attachment(s)`,
    passed: !enqErr
  });

  // --- Step 5: Admin Login & Signed Preview Generation ---
  console.log('5. Admin Viewing Enquiry & Accessing Attachment...');
  const adminClient = getClient();
  const { data: admAuth } = await adminClient.auth.signInWithPassword({
    email: 'admin@staging.internal',
    password: 'StagingAdminPass2026!'
  });

  // Verify Admin can see the enquiry attachments in database
  const { data: enqCheck } = await adminClient
    .from('enquiries')
    .select('attachments')
    .eq('id', testEnquiryId)
    .single();

  const { data: signedData, error: signedErr } = await adminClient.storage
    .from('order-files')
    .createSignedUrl(storagePath, 300);

  results.push({
    test: '5. Admin Generating Signed Preview Link for Enquiry Attachment',
    expected: 'SUCCESS with signedUrl',
    actual: signedErr ? `Failed: ${signedErr.message}` : `Generated URL: ${signedData?.signedUrl?.slice(0, 50)}... (Attachments verified: ${enqCheck?.attachments?.length})`,
    passed: !signedErr && !!signedData?.signedUrl && enqCheck?.attachments?.length === 1
  });

  // --- Step 6: Admin Converts Enquiry into Order ---
  console.log('6. Admin Converting Enquiry to Order & Transferring Attachments...');
  const { data: custData } = await adminClient
    .from('customers')
    .insert({
      name: 'Tanvi Deshmukh',
      phone: '9822998877',
      email: 'tanvi.deshmukh@pune.ac.in'
    })
    .select()
    .single();

  const testOrderId = '77777777-1111-2222-3333-444444444444';
  const { data: ordData, error: ordErr } = await adminClient
    .from('orders')
    .insert({
      id: testOrderId,
      order_code: 'AH-TEST-ENQ-01',
      customer_id: custData.id,
      enquiry_id: testEnquiryId,
      subject: 'Digital Signal Processing Lab Manual',
      page_count: 18,
      customer_rate_per_page: 5000,
      customer_total: 90000,
      writer_rate_per_page: 3000,
      writer_total: 54000,
      gross_commission: 36000,
      customer_deadline: new Date(Date.now() + 86400000 * 3).toISOString(),
      internal_deadline: new Date(Date.now() + 86400000 * 2).toISOString(),
      status: 'awaiting_advance',
      delivery_method: 'digital'
    })
    .select()
    .single();

  if (ordErr) {
    console.error('Order creation error:', ordErr);
  }

  // Transfer attachment to order_files as 'instruction'
  const { data: ordFile, error: ordFileErr } = await adminClient
    .from('order_files')
    .insert({
      order_id: testOrderId,
      uploaded_by: admAuth.user.id,
      file_type: 'instruction',
      file_name: testFileName,
      storage_path: storagePath
    })
    .select()
    .single();

  // Update enquiry status to 'converted'
  await adminClient
    .from('enquiries')
    .update({ status: 'converted', converted_order_id: testOrderId })
    .eq('id', testEnquiryId);

  results.push({
    test: '6. Enquiry Converted & Attachment Preserved in public.order_files',
    expected: 'SUCCESS with file_type=instruction',
    actual: ordFileErr ? `Failed: ${ordFileErr.message}` : `Attached to order: ${ordFile?.order_id}, type: ${ordFile?.file_type}`,
    passed: !ordFileErr && ordFile?.file_type === 'instruction'
  });

  // --- Step 7: Writer Access Verification ---
  console.log('7. Verifying Assigned vs Unassigned Writer Access to Converted Attachment...');
  // Assign Writer Alpha (09180e0e-51df-4ebc-924a-514d5d370284) to testOrderId
  const writerAId = '09180e0e-51df-4ebc-924a-514d5d370284';
  await adminClient
    .from('orders')
    .update({ writer_id: writerAId, status: 'allocated' })
    .eq('id', testOrderId);

  // Authenticate as Writer Alpha
  const writerA = getClient();
  await writerA.auth.signInWithPassword({
    email: 'writer_a@staging.internal',
    password: 'StagingWriterAPass2026!'
  });

  // Writer Alpha downloads instruction file
  const { data: dlWA, error: dlWAErr } = await writerA.storage
    .from('order-files')
    .download(storagePath);

  results.push({
    test: '7. Assigned Writer Alpha Access to Converted Instruction File',
    expected: 'SUCCESS',
    actual: dlWA ? `Downloaded ${dlWA.size} bytes` : `Failed: ${dlWAErr?.message}`,
    passed: !dlWAErr && !!dlWA
  });

  // Authenticate as Writer Beta (unassigned)
  const writerB = getClient();
  await writerB.auth.signInWithPassword({
    email: 'writer_b@staging.internal',
    password: 'StagingWriterBPass2026!'
  });

  // Writer Beta attempts download (MUST BE DENIED)
  const { data: dlWB, error: dlWBErr } = await writerB.storage
    .from('order-files')
    .download(storagePath);

  results.push({
    test: '8. Unassigned Writer Beta Access to Customer Instruction File',
    expected: 'DENIED / Object not found',
    actual: dlWB ? `Downloaded ${dlWB.size} bytes (LEAK!)` : `Blocked: ${dlWBErr?.message}`,
    passed: !dlWB
  });

  // --- Step 8: Clean up synthetic test records ---
  console.log('8. Cleaning up synthetic test records...');
  await adminClient.from('order_files').delete().eq('order_id', testOrderId);
  await adminClient.from('orders').delete().eq('id', testOrderId);
  await adminClient.from('customers').delete().eq('id', custData.id);
  await adminClient.from('enquiries').delete().eq('id', testEnquiryId);
  await adminClient.storage.from('order-files').remove([storagePath]);
  console.log('Cleanup completed.\n');

  console.log('--- TEST RESULTS ---');
  let allPass = true;
  for (const r of results) {
    const status = r.passed ? '✓ PASS' : '✗ FAIL';
    if (!r.passed) allPass = false;
    console.log(`[${status}] ${r.test}`);
    console.log(`       Expected: ${r.expected}`);
    console.log(`       Actual:   ${r.actual}\n`);
  }

  console.log('====================================================================');
  console.log(`OVERALL: ${allPass ? 'ALL TESTS PASSED (100%)' : 'SOME TESTS FAILED'}`);
  console.log('====================================================================');

  return allPass;
}

runEnquiryFileWorkflowTests().then(pass => {
  process.exit(pass ? 0 : 1);
});
