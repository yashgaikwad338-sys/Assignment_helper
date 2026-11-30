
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

async function testPaymentAndCleanup() {
  console.log('--- TEST 3 & 4: PAYMENT VERIFICATION/REJECTION & ORPHAN CLEANUP ---');

  const adminClient = getClient();
  const { data: admAuth } = await adminClient.auth.signInWithPassword({
    email: 'admin@staging.internal',
    password: 'StagingAdminPass2026!'
  });
  console.log('Admin logged in:', admAuth.user.id);

  // 1. Create synthetic pending payment claim (status: 'claimed')
  const testOrderId = '48f63171-382e-4d55-8f22-ba1c82e447b3'; // AH-1011 or other order
  const { data: claim1, error: c1Err } = await adminClient
    .from('customer_payments')
    .insert({
      order_id: testOrderId,
      amount: 50000,
      method: 'upi',
      status: 'claimed',
      transaction_reference: 'UTR_TEST_VERIFY_9999',
      notes: 'Synthetic test claim 1'
    })
    .select()
    .single();
  console.log('Created synthetic claim 1:', claim1?.id, 'Error:', c1Err?.message);

  // 2. Admin verifies claim 1
  const { data: verifiedClaim, error: vErr } = await adminClient
    .from('customer_payments')
    .update({
      status: 'confirmed',
      confirmed_by: admAuth.user.id,
      confirmed_at: new Date().toISOString()
    })
    .eq('id', claim1.id)
    .select()
    .single();
  console.log('Admin verified claim 1:', verifiedClaim?.status, 'ConfirmedBy:', verifiedClaim?.confirmed_by, 'Error:', vErr?.message);

  // 3. Create synthetic claim 2 for rejection
  const { data: claim2, error: c2Err } = await adminClient
    .from('customer_payments')
    .insert({
      order_id: testOrderId,
      amount: 25000,
      method: 'upi',
      status: 'claimed',
      transaction_reference: 'UTR_TEST_REJECT_8888',
      notes: 'Synthetic test claim 2'
    })
    .select()
    .single();
  console.log('Created synthetic claim 2:', claim2?.id, 'Error:', c2Err?.message);

  // 4. Admin rejects claim 2 with reason
  const rejectionReason = 'Invalid UTR reference: payment not received in current account.';
  const { data: rejectedClaim, error: rErr } = await adminClient
    .from('customer_payments')
    .update({
      status: 'rejected',
      rejection_reason: rejectionReason
    })
    .eq('id', claim2.id)
    .select()
    .single();
  console.log('Admin rejected claim 2:', rejectedClaim?.status, 'Reason:', rejectedClaim?.rejection_reason, 'Error:', rErr?.message);

  // 5. Test Writer Alpha attempting to update customer_payments (MUST BE DENIED)
  const writerA = getClient();
  const { data: wAuth } = await writerA.auth.signInWithPassword({
    email: 'writer_a@staging.internal',
    password: 'StagingWriterAPass2026!'
  });
  const { data: wTamperData, error: wTamperErr } = await writerA
    .from('customer_payments')
    .update({ status: 'confirmed' })
    .eq('id', claim2.id)
    .select();
  console.log('Writer Alpha update attempt:', wTamperData?.length === 0 ? '0 rows modified (RLS blocked - PASS)' : 'TAMPERED (FAIL)', 'Error:', wTamperErr?.message);

  // 6. Test Orphan Cleanup on Storage Failure
  console.log('--- TEST 4: ORPHAN CLEANUP ON FAILURE ---');
  const orphanPath = `${testOrderId}/submission/orphan_test_${Date.now()}.pdf`;
  const pdfBytes = Buffer.from('%PDF-1.4\nTest orphan\n%%EOF');
  
  // Upload to storage as Writer Alpha
  const { data: oUp, error: oUpErr } = await writerA.storage
    .from('order-files')
    .upload(orphanPath, pdfBytes, { contentType: 'application/pdf' });
  console.log('Orphan uploaded to storage as Writer Alpha:', oUp?.path, 'Error:', oUpErr?.message);

  // Simulate failed metadata insert (e.g. violating path constraint or invalid file_type)
  const { error: failMetaErr } = await writerA
    .from('order_files')
    .insert({
      order_id: testOrderId,
      uploaded_by: wAuth.user.id,
      file_type: 'submission',
      file_name: 'orphan.pdf',
      storage_path: `${testOrderId}/submission/mismatched_path_fail.pdf` // DOES NOT MATCH orphanPath
    });
  console.log('Simulated metadata insert step (or failure scenario):', failMetaErr ? failMetaErr.message : 'inserted');

  // Trigger compensatory cleanup (remove uncommitted binary from storage)
  const { data: rmData, error: rmErr } = await writerA.storage
    .from('order-files')
    .remove([orphanPath]);
  console.log('Compensatory removal result:', rmData, 'Error:', rmErr?.message);

  // Verify object is gone
  const { data: dlOrphan, error: dlOrphanErr } = await writerA.storage
    .from('order-files')
    .download(orphanPath);
  console.log('Verification object is removed:', dlOrphan ? 'STILL EXISTS (FAIL)' : 'GONE / NOT FOUND (PASS)', 'Error:', dlOrphanErr?.message);

  // Clean up synthetic payment test rows using adminClient
  await adminClient.from('customer_payments').delete().in('id', [claim1.id, claim2.id]);
  console.log('Cleaned up synthetic payment test records.');
}

testPaymentAndCleanup().catch(console.error);
