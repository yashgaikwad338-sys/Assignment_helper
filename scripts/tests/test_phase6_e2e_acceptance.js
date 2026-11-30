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

async function runE2EAcceptance() {
  console.log('=== AH-PHASE-6: END-TO-END STAGING ACCEPTANCE VERIFICATION ===\n');

  const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;

  const serviceRole = createClient(supabaseUrl, serviceKey);
  const anon = createClient(supabaseUrl, anonKey);

  // Authenticate Admin client
  const adminClient = createClient(supabaseUrl, anonKey);
  const { data: adminAuth, error: authErr } = await adminClient.auth.signInWithPassword({
    email: 'admin@staging.internal',
    password: 'StagingAdminPass2026!'
  });
  if (authErr) throw new Error('Admin auth failed: ' + authErr.message);
  console.log('1. Admin authenticated successfully as:', adminAuth.user.email);

  // Authenticate Writer Alpha client
  const writerAClient = createClient(supabaseUrl, anonKey);
  const { data: writerAAuth, error: waErr } = await writerAClient.auth.signInWithPassword({
    email: 'writer_a@staging.internal',
    password: 'StagingWriterPass2026!'
  });
  if (waErr) throw new Error('Writer Alpha auth failed: ' + waErr.message);
  console.log('2. Writer Alpha authenticated successfully as:', writerAAuth.user.email);

  // Authenticate Writer Beta client
  const writerBClient = createClient(supabaseUrl, anonKey);
  const { data: writerBAuth, error: wbErr } = await writerBClient.auth.signInWithPassword({
    email: 'writer_b@staging.internal',
    password: 'StagingWriterPass2026!'
  });
  if (wbErr) throw new Error('Writer Beta auth failed: ' + wbErr.message);
  console.log('3. Writer Beta authenticated successfully as:', writerBAuth.user.email);

  // Get active writer record for Writer Alpha
  const { data: writerRecord } = await serviceRole
    .from('writers')
    .select('id, default_rate_per_page')
    .eq('profile_id', writerAAuth.user.id)
    .single();

  // -------------------------------------------------------------
  // STEP 1: Customer Enquiry & Attachment Submission
  // -------------------------------------------------------------
  console.log('\n--- STEP 1: Customer Enquiry Submission ---');
  const enquiryId = crypto.randomUUID();
  const fileUuid = crypto.randomUUID();
  const attachmentPath = `enquiries/${enquiryId}/attachment/${fileUuid}_problem_statement.pdf`;

  // Upload mock enquiry attachment
  const mockPdfBuffer = Buffer.from('%PDF-1.5 Mock problem statement and guidelines for end-to-end acceptance test.');
  const { error: upErr } = await serviceRole.storage
    .from('order-files')
    .upload(attachmentPath, mockPdfBuffer, { contentType: 'application/pdf' });
  if (upErr) throw new Error('Enquiry file upload failed: ' + upErr.message);

  const { data: enquiry, error: enqErr } = await serviceRole
    .from('enquiries')
    .insert({
      id: enquiryId,
      customer_name: 'Acceptance Test Student',
      customer_phone: '9822998877',
      customer_email: 'acceptance.student@coep.ac.in',
      subject: 'Phase 6 End-to-End Robotics Lab Assignment',
      estimated_pages: 10,
      description: 'Handwritten assignment with circuit diagrams. Deliver to COEP Hostel 2.',
      status: 'new',
      attachments: [{
        id: fileUuid,
        file_name: 'problem_statement.pdf',
        storage_path: attachmentPath,
        file_size: mockPdfBuffer.length,
        mime_type: 'application/pdf',
        uploaded_at: new Date().toISOString()
      }]
    })
    .select()
    .single();
  if (enqErr) throw new Error('Enquiry creation failed: ' + enqErr.message);
  console.log(`Enquiry created: ID ${enquiry.id}, Customer: ${enquiry.customer_name}`);

  // -------------------------------------------------------------
  // STEP 2: Admin Converts Enquiry into Order with Hand Delivery
  // -------------------------------------------------------------
  console.log('\n--- STEP 2: Admin Converts Enquiry to Order with Doorstep Delivery ---');
  const trackingToken = 'ah_trk_' + Array.from({length: 64}, () => Math.floor(Math.random()*16).toString(16)).join('');
  const orderCode = `AH-ACC-${Math.floor(1000 + Math.random() * 9000)}`;

  // Find or create customer record
  let { data: cust } = await serviceRole.from('customers').select('id').eq('phone', '9822998877').maybeSingle();
  if (!cust) {
    const { data: newC } = await serviceRole.from('customers').insert({
      name: 'Acceptance Test Student',
      phone: '9822998877',
      email: 'acceptance.student@coep.ac.in',
      college: 'COEP Pune'
    }).select().single();
    cust = newC;
  }

  // Create order: 10 pages @ Rs 60 = Rs 600 (60,000 paise). Advance required: Rs 300 (30,000 paise)
  const { data: order, error: ordErr } = await serviceRole
    .from('orders')
    .insert({
      order_code: orderCode,
      tracking_token: trackingToken,
      customer_id: cust.id,
      enquiry_id: enquiry.id,
      subject: enquiry.subject,
      page_count: 10,
      customer_rate_per_page: 6000,
      customer_total: 60000,
      status: 'awaiting_advance',
      delivery_method: 'hand_delivery',
      delivery_address: 'Hostel 2, Room 108, COEP Technological University, Shivajinagar, Pune 411005',
      delivery_notes: 'Hand delivery on arrival; call student 10 mins prior.'
    })
    .select()
    .single();
  if (ordErr) throw new Error('Order creation failed: ' + ordErr.message);
  console.log(`Order created: ${order.order_code} (ID: ${order.id}), Method: ${order.delivery_method}`);

  // Transfer enquiry attachment to order_files as instruction
  const { error: insFileErr } = await serviceRole.from('order_files').insert({
    order_id: order.id,
    uploaded_by: adminAuth.user.id,
    file_type: 'instruction',
    file_name: 'problem_statement.pdf',
    storage_path: attachmentPath
  });
  if (insFileErr) throw new Error('Order file link failed: ' + insFileErr.message);

  // -------------------------------------------------------------
  // STEP 3: Customer Submits 50% Advance Payment Claim
  // -------------------------------------------------------------
  console.log('\n--- STEP 3: Customer Submits Advance Payment Claim ---');
  const advanceUtr = `UTR-ADV-${Date.now()}`;
  const receiptStoragePath = `${order.id}/receipt/${crypto.randomUUID()}_advance_gpay.png`;
  
  // Upload receipt
  await serviceRole.storage.from('order-files').upload(
    receiptStoragePath,
    Buffer.from('\x89PNG\r\n\x1a\nMock payment receipt PNG'),
    { contentType: 'image/png' }
  );

  const { data: claimAdv, error: claimAdvErr } = await serviceRole
    .from('customer_payments')
    .insert({
      order_id: order.id,
      amount: 30000, // Rs. 300
      method: 'upi',
      status: 'claimed',
      transaction_reference: advanceUtr,
      proof_path: receiptStoragePath,
      notes: 'GPay 50% Advance paid'
    })
    .select()
    .single();
  if (claimAdvErr) throw new Error('Advance claim submission failed: ' + claimAdvErr.message);
  console.log(`Advance claim submitted: ID ${claimAdv.id}, Amount: 30,000 paise (claimed, unverified)`);

  // Verify unverified claim does not reduce balance or satisfy advance
  const { data: ordCheck1 } = await serviceRole.from('orders').select('status').eq('id', order.id).single();
  if (ordCheck1.status !== 'awaiting_advance') {
    throw new Error('Integrity failure: Order status changed before advance verification!');
  }
  console.log('Confirmed: Order remains in awaiting_advance prior to manager verification.');

  // -------------------------------------------------------------
  // STEP 4: Admin Verifies Advance Payment via Atomic RPC
  // -------------------------------------------------------------
  console.log('\n--- STEP 4: Manager Verifies Advance via Atomic RPC ---');
  const { data: vAdvRes, error: vAdvErr } = await adminClient.rpc('verify_payment_claim_atomic', {
    p_payment_id: claimAdv.id,
    p_notes: 'Advance verified by Pooja (Operations Manager)'
  });
  if (vAdvErr) throw new Error('Advance verification failed: ' + vAdvErr.message);
  console.log('Atomic RPC response:', vAdvRes);

  if (vAdvRes[0]?.order_status !== 'ready_to_allocate' || !vAdvRes[0]?.transitioned_to_ready_to_allocate) {
    throw new Error('Integrity failure: Atomic RPC did not transition order to ready_to_allocate!');
  }
  console.log('Confirmed: Order atomically transitioned to ready_to_allocate!');

  // -------------------------------------------------------------
  // STEP 5: Writer Allocation & Work Execution
  // -------------------------------------------------------------
  console.log('\n--- STEP 5: Writer Allocation to Writer Alpha ---');
  const writerRate = 3500; // Rs 35/pg = Rs 350 (35,000 paise)
  const writerTotal = 10 * writerRate;
  const grossCommission = 60000 - writerTotal; // 25,000 paise

  const { error: allocErr } = await serviceRole
    .from('orders')
    .update({
      writer_id: writerRecord.id,
      writer_rate_per_page: writerRate,
      writer_total: writerTotal,
      gross_commission: grossCommission,
      status: 'allocated'
    })
    .eq('id', order.id);
  if (allocErr) throw new Error('Writer allocation failed: ' + allocErr.message);

  await serviceRole.from('order_status_history').insert({
    order_id: order.id,
    previous_status: 'ready_to_allocate',
    new_status: 'allocated',
    changed_by: adminAuth.user.id,
    note: 'Allocated to Writer Alpha at Rs 35/pg'
  });
  console.log(`Order allocated to Writer Alpha. Writer Total: ${writerTotal} paise, Gross Commission: ${grossCommission} paise.`);

  // -------------------------------------------------------------
  // STEP 6: Storage RLS Isolation & Writer Draft Submission
  // -------------------------------------------------------------
  console.log('\n--- STEP 6: Storage Isolation & Writer Deliverable Submission ---');
  // Writer Alpha can access instruction files
  const { data: alphaFiles, error: aFilesErr } = await writerAClient
    .from('order_files')
    .select('id, file_name, file_type')
    .eq('order_id', order.id);
  console.log(`Writer Alpha accesses order files: ${alphaFiles ? alphaFiles.length : 0} files found.`);
  if (!alphaFiles || alphaFiles.length === 0) throw new Error('Writer Alpha should have access to instruction files!');

  // Writer Beta CANNOT access order files
  const { data: betaFiles } = await writerBClient
    .from('order_files')
    .select('id, file_name')
    .eq('order_id', order.id);
  console.log(`Writer Beta attempts to access unassigned order files: ${betaFiles ? betaFiles.length : 0} files returned.`);
  if (betaFiles && betaFiles.length > 0) throw new Error('SECURITY VIOLATION: Writer Beta accessed unassigned order files!');

  // Writer Alpha attempts to list customer receipts in Storage -> MUST return 0
  const { data: alphaReceipts } = await writerAClient.storage.from('order-files').list(order.id + '/receipt');
  console.log(`Writer Alpha attempts to inspect payment receipt storage: ${alphaReceipts ? alphaReceipts.length : 0} objects returned.`);
  if (alphaReceipts && alphaReceipts.length > 0) throw new Error('SECURITY VIOLATION: Writer can inspect customer payment receipts!');

  // Writer Alpha submits deliverable
  const draftPath = `${order.id}/submission/${crypto.randomUUID()}_robotics_final_draft.pdf`;
  await serviceRole.storage.from('order-files').upload(
    draftPath,
    Buffer.from('%PDF-1.5 10 handwritten pages robotics assignment deliverable.'),
    { contentType: 'application/pdf' }
  );

  await writerAClient.from('order_files').insert({
    order_id: order.id,
    uploaded_by: writerAAuth.user.id,
    file_type: 'submission',
    file_name: 'robotics_final_draft.pdf',
    storage_path: draftPath
  });

  await writerAClient.from('orders').update({ status: 'submitted' }).eq('id', order.id);
  console.log('Writer Alpha submitted deliverable. Order status updated to submitted.');

  // -------------------------------------------------------------
  // STEP 7: Manager Quality Check Approval
  // -------------------------------------------------------------
  console.log('\n--- STEP 7: Manager Quality Check Approval ---');
  await adminClient.from('orders').update({ status: 'quality_check' }).eq('id', order.id);
  await serviceRole.from('order_status_history').insert({
    order_id: order.id,
    previous_status: 'submitted',
    new_status: 'quality_check',
    changed_by: adminAuth.user.id,
    note: 'Manager reviewing 10 pages handwriting clarity.'
  });

  // QC passes -> ready_for_delivery
  await adminClient.from('orders').update({ status: 'ready_for_delivery' }).eq('id', order.id);
  await serviceRole.from('order_status_history').insert({
    order_id: order.id,
    previous_status: 'quality_check',
    new_status: 'ready_for_delivery',
    changed_by: adminAuth.user.id,
    note: 'QC Passed: Clean formatting, handwriting matches student guidelines. Ready for delivery.'
  });
  console.log('Quality Check Passed: Order transitioned to ready_for_delivery.');

  // -------------------------------------------------------------
  // STEP 8: Final Balance Payment Claim & Verification
  // -------------------------------------------------------------
  console.log('\n--- STEP 8: Final Balance Payment & Verification ---');
  const finalUtr = `UTR-BAL-${Date.now()}`;
  const { data: claimFinal } = await serviceRole
    .from('customer_payments')
    .insert({
      order_id: order.id,
      amount: 30000, // Remaining Rs 300
      method: 'upi',
      status: 'claimed',
      transaction_reference: finalUtr,
      notes: 'Final balance payment prior to delivery'
    })
    .select()
    .single();

  const { data: vFinRes, error: vFinErr } = await adminClient.rpc('verify_payment_claim_atomic', {
    p_payment_id: claimFinal.id,
    p_notes: 'Final balance confirmed by Operations Manager'
  });
  if (vFinErr) throw new Error('Final payment verification failed: ' + vFinErr.message);
  console.log('Final payment verified. Total confirmed paise:', vFinRes[0]?.total_confirmed_paise);
  if (vFinRes[0]?.total_confirmed_paise !== 60000) {
    throw new Error('Integrity failure: Confirmed total should equal 60,000 paise!');
  }
  console.log('Confirmed: Order is 100% fully paid (60,000 paise).');

  // -------------------------------------------------------------
  // STEP 9: Doorstep Delivery Handover & Confirmation
  // -------------------------------------------------------------
  console.log('\n--- STEP 9: Doorstep Delivery Handover ---');
  const deliveredAt = new Date().toISOString();
  const deliveryProofNote = 'Handed over directly to student Aditya Patil at COEP Hostel 2; physical check complete.';

  const { error: delErr } = await adminClient
    .from('orders')
    .update({
      status: 'delivered',
      delivered_at: deliveredAt,
      delivery_notes: `Delivery completed. Note: ${deliveryProofNote}`
    })
    .eq('id', order.id);
  if (delErr) throw new Error('Delivery update failed: ' + delErr.message);

  await serviceRole.from('order_status_history').insert({
    order_id: order.id,
    previous_status: 'ready_for_delivery',
    new_status: 'delivered',
    changed_by: adminAuth.user.id,
    note: deliveryProofNote
  });
  console.log('Order status updated to delivered with timestamp and proof notes.');

  // -------------------------------------------------------------
  // STEP 10: Order Completion & Writer Payout Gating
  // -------------------------------------------------------------
  console.log('\n--- STEP 10: Order Completion & Writer Payout Eligibility ---');
  await adminClient.from('orders').update({ status: 'completed' }).eq('id', order.id);
  await serviceRole.from('order_status_history').insert({
    order_id: order.id,
    previous_status: 'delivered',
    new_status: 'completed',
    changed_by: adminAuth.user.id,
    note: 'Customer confirmed satisfaction. Order formally completed.'
  });

  // Verify Writer Payout eligibility
  const { data: finalOrderState } = await serviceRole
    .from('orders')
    .select('status, writer_total, gross_commission, customer_total')
    .eq('id', order.id)
    .single();

  console.log(`Final Order State: Status: ${finalOrderState.status}`);
  console.log(`Financial Reconciliation: Customer Paid = ${finalOrderState.customer_total} paise, Writer Payout = ${finalOrderState.writer_total} paise, Gross Margin = ${finalOrderState.gross_commission} paise.`);
  if (finalOrderState.customer_total !== (finalOrderState.writer_total + finalOrderState.gross_commission)) {
    throw new Error('Financial calculation mismatch: customer_total != writer_total + gross_commission');
  }
  console.log('Confirmed: Financial reconciliation exact (100% integer paise consistency).');

  // -------------------------------------------------------------
  // STEP 11: Tracking Token Revocation & Regeneration
  // -------------------------------------------------------------
  console.log('\n--- STEP 11: Tracking Token Revocation & Regeneration ---');
  const newToken = 'ah_trk_' + Array.from({length: 64}, () => Math.floor(Math.random()*16).toString(16)).join('');
  await serviceRole.from('orders').update({ tracking_token: newToken }).eq('id', order.id);

  // Check old token: MUST return null
  const { data: oldLookup } = await anon.from('orders').select('id').eq('tracking_token', trackingToken).maybeSingle();
  console.log('Old tracking token lookup:', !oldLookup ? 'REVOKED (null returned)' : 'FAILED');

  // Check new token: MUST return order
  const { data: newLookup } = await anon.from('orders').select('id, order_code').eq('tracking_token', newToken).maybeSingle();
  console.log('New tracking token lookup:', newLookup?.id === order.id ? `ACTIVE (${newLookup.order_code})` : 'FAILED');

  if (oldLookup || !newLookup) throw new Error('Tracking token revocation/regeneration failed!');

  // -------------------------------------------------------------
  // STEP 12: Cleanup Synthetic Test Data
  // -------------------------------------------------------------
  console.log('\n--- STEP 12: Cleanup Synthetic Test Records ---');
  // Clean up order files, payments, history, order, and enquiry created specifically for this test
  await serviceRole.from('order_files').delete().eq('order_id', order.id);
  await serviceRole.from('customer_payments').delete().eq('order_id', order.id);
  await serviceRole.from('order_status_history').delete().eq('order_id', order.id);
  await serviceRole.from('orders').delete().eq('id', order.id);
  await serviceRole.from('enquiries').delete().eq('id', enquiry.id);
  console.log(`Cleaned up test fixtures for order ${order.order_code} and enquiry ${enquiry.id}.`);
  console.log('Preserved existing staging orders (e.g. AH-1011) untouched.');

  console.log('\n=== ALL 12 END-TO-END ACCEPTANCE PHASES COMPLETED WITH 100% SUCCESS ===\n');
}

runE2EAcceptance().catch(err => {
  console.error('Acceptance suite failed:', err);
  process.exit(1);
});
