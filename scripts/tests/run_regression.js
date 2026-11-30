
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

async function runRegressionSuite() {
  console.log('--- RUNNING POST-MIGRATION WRITER & PAYMENT REGRESSION ---');

  // 1. Authenticate Writer Alpha
  const writerA = getClient();
  const { data: authA, error: errA } = await writerA.auth.signInWithPassword({
    email: 'writer_a@staging.internal',
    password: 'StagingWriterAPass2026!'
  });
  console.log('Writer Alpha auth:', authA?.user?.id, errA?.message);

  // Check which writer record corresponds to Writer Alpha
  const { data: wAInfo } = await writerA.from('writers').select('*').eq('profile_id', authA.user.id).single();
  console.log('Writer Alpha writer record:', wAInfo?.id, wAInfo?.display_name);

  // Find order assigned to Writer Alpha
  const { data: orderAssigned } = await writerA
    .from('orders')
    .select('id, order_code, status, writer_id')
    .eq('writer_id', wAInfo.id)
    .limit(1)
    .single();
  console.log('Order assigned to Writer Alpha:', orderAssigned);

  // If no order currently assigned or completed, check AH-1011 (which is completed) or assign a synthetic test order
  console.log('--- TEST: Storage Upload as Writer Alpha ---');
  const testOrderId = orderAssigned ? orderAssigned.id : 'a1111111-1111-1111-1111-111111111111';
  const testFileName = `test_submission_${Date.now()}.pdf`;
  const storagePath = `${testOrderId}/submission/${testFileName}`;
  const pdfBytes = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Title (Test) >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF');

  const { data: upData, error: upErr } = await writerA.storage
    .from('order-files')
    .upload(storagePath, pdfBytes, { contentType: 'application/pdf' });
  console.log('Storage upload result:', upData, 'Error:', upErr?.message);

  // Test: Metadata insert
  const { data: metaData, error: metaErr } = await writerA
    .from('order_files')
    .insert({
      order_id: testOrderId,
      uploaded_by: authA.user.id,
      file_type: 'submission',
      file_name: testFileName,
      storage_path: storagePath
    })
    .select()
    .single();
  console.log('Metadata insert result:', metaData?.id, 'Error:', metaErr?.message);

  // Test: Storage download / retrieval as Writer Alpha
  const { data: dlA, error: dlAErr } = await writerA.storage
    .from('order-files')
    .download(storagePath);
  console.log('Writer Alpha download:', dlA ? `${dlA.size} bytes` : 'failed', 'Error:', dlAErr?.message);

  // 2. Authenticate Writer Beta
  const writerB = getClient();
  const { data: authB } = await writerB.auth.signInWithPassword({
    email: 'writer_b@staging.internal',
    password: 'StagingWriterBPass2026!'
  });
  console.log('Writer Beta auth:', authB?.user?.id);

  // Test: Storage download as Writer Beta (MUST BE DENIED)
  const { data: dlB, error: dlBErr } = await writerB.storage
    .from('order-files')
    .download(storagePath);
  console.log('Writer Beta download (expected denied):', dlB ? `${dlB.size} bytes (LEAK!)` : 'DENIED (Correct)', 'Error:', dlBErr?.message);

  // Test: Writer Alpha access to receipts (MUST BE DENIED)
  const { data: listReceipts, error: recErr } = await writerA.storage
    .from('order-files')
    .list(`${testOrderId}/receipt`);
  console.log('Writer Alpha list /receipt (expected 0/denied):', listReceipts?.length || 0, 'Error:', recErr?.message);

  // 3. Admin Access
  const adminClient = getClient();
  await adminClient.auth.signInWithPassword({
    email: 'admin@staging.internal',
    password: 'StagingAdminPass2026!'
  });
  const { data: dlAdm, error: dlAdmErr } = await adminClient.storage
    .from('order-files')
    .download(storagePath);
  console.log('Admin download (expected success):', dlAdm ? `${dlAdm.size} bytes` : 'failed', 'Error:', dlAdmErr?.message);

  // 4. Payment operations as Admin
  console.log('--- TEST: Payment Operations as Admin ---');
  // Check customer_payments table
  const { data: payments } = await adminClient.from('customer_payments').select('*').limit(2);
  console.log('Sample payments in staging:', payments);
}

runRegressionSuite().catch(console.error);
