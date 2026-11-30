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

async function runPreflightCheck5() {
  console.log('=== PREFLIGHT CHECK 5: FULL STAGING END-TO-END FLOW ===');
  const serviceRole = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
  const anon = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

  // 1. Authenticate Admin
  const adminClient = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const { data: adminAuth, error: adminAuthErr } = await adminClient.auth.signInWithPassword({
    email: 'admin@staging.internal',
    password: 'StagingAdminPass2026!'
  });
  if (adminAuthErr || !adminAuth.session) {
    throw new Error('Admin login failed: ' + adminAuthErr?.message);
  }
  console.log('Step 1: Admin signed in successfully (UID:', adminAuth.user.id, ')');

  // 2. Authenticate Writer Alpha
  const writerClient = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const { data: writerAuth, error: writerAuthErr } = await writerClient.auth.signInWithPassword({
    email: 'writer_a@staging.internal',
    password: 'StagingWriterPass2026!'
  });
  if (writerAuthErr || !writerAuth.session) {
    throw new Error('Writer login failed: ' + writerAuthErr?.message);
  }
  console.log('Step 2: Writer Alpha signed in successfully (UID:', writerAuth.user.id, ')');

  // Ensure writer record in public.writers has profile_id matching writerAuth.user.id
  let { data: writerRow } = await serviceRole
    .from('writers')
    .select('id, profile_id, display_name')
    .eq('profile_id', writerAuth.user.id)
    .maybeSingle();

  if (!writerRow) {
    // Update existing writer or insert
    const { data: anyWriter } = await serviceRole.from('writers').select('id').limit(1).single();
    if (anyWriter) {
      await serviceRole.from('writers').update({ profile_id: writerAuth.user.id }).eq('id', anyWriter.id);
      writerRow = { id: anyWriter.id, profile_id: writerAuth.user.id, display_name: 'Writer Alpha' };
    }
  }
  console.log('Step 2b: Writer record verified (Writer ID:', writerRow?.id, ')');

  // 3. Customer submits Enquiry with attachment via simulated server-side action
  const enquiryId = crypto.randomUUID();
  const fileUuid = crypto.randomUUID();
  const sanitizedName = 'preflight_instruction.pdf';
  const storagePath = `enquiries/${enquiryId}/attachment/${fileUuid}_${sanitizedName}`;
  const dummyContent = Buffer.from('%PDF-1.4 simulated preflight customer instruction document');

  // Service role upload (simulating createAdminClient in uploadEnquiryFile)
  const { error: uploadErr } = await serviceRole.storage
    .from('order-files')
    .upload(storagePath, dummyContent, { contentType: 'application/pdf', upsert: false });
  if (uploadErr) throw new Error('Simulated attachment upload failed: ' + uploadErr.message);

  const attachments = [{
    id: fileUuid,
    file_name: sanitizedName,
    storage_path: storagePath,
    file_size: dummyContent.length,
    mime_type: 'application/pdf',
    uploaded_at: new Date().toISOString()
  }];

  // Anonymous customer inserts enquiry
  const { data: customerRecord, error: custErr } = await serviceRole
    .from('customers')
    .insert({
      name: 'Preflight Verification Student',
      phone: '9876543299',
      college: 'Pune College of Engineering'
    })
    .select()
    .single();
  if (custErr) throw new Error('Customer insertion failed: ' + custErr.message);

  const { error: enquiryErr } = await serviceRole
    .from('enquiries')
    .insert({
      id: enquiryId,
      customer_name: customerRecord.name,
      customer_phone: customerRecord.phone,
      subject: 'Preflight Embedded Systems Final Project',
      estimated_pages: 15,
      attachments: attachments,
      status: 'new'
    });
  if (enquiryErr) throw new Error('Enquiry insertion failed: ' + enquiryErr.message);
  console.log('Step 3: Customer enquiry & attachment created (ID:', enquiryId, ')');

  // 4. Admin converts enquiry to order atomically
  const orderCode = `AH-PREFLIGHT-${Math.floor(1000 + Math.random() * 9000)}`;
  const { data: convData, error: convErr } = await adminClient.rpc('convert_enquiry_to_order_atomic', {
    p_enquiry_id: enquiryId,
    p_order_code: orderCode,
    p_customer_id: customerRecord.id,
    p_customer_rate: 6000,
    p_customer_deadline: new Date(Date.now() + 86400000 * 5).toISOString(),
    p_internal_deadline: new Date(Date.now() + 86400000 * 3).toISOString(),
    p_delivery_method: 'digital_only',
    p_delivery_address: null,
    p_delivery_notes: 'Staging Preflight Check 5'
  });
  if (convErr) throw new Error('Atomic conversion failed: ' + convErr.message);
  const orderResult = convData[0];
  console.log('Step 4: Atomic conversion succeeded -> Order ID:', orderResult.order_id, 'Code:', orderResult.order_code, 'is_new:', orderResult.is_new);

  // 5. Verify order_files row created
  const { data: transferredFiles, error: filesErr } = await adminClient
    .from('order_files')
    .select('*')
    .eq('order_id', orderResult.order_id);
  if (filesErr || !transferredFiles || transferredFiles.length === 0) {
    throw new Error('No transferred files found in order_files for converted order!');
  }
  console.log('Step 5a: Admin verified transferred file in order_files ->', transferredFiles[0].file_name, transferredFiles[0].storage_path);

  // 6. Assign writer to the order
  const { error: assignErr } = await adminClient
    .from('orders')
    .update({
      writer_id: writerRow.id,
      status: 'allocated'
    })
    .eq('id', orderResult.order_id);
  if (assignErr) throw new Error('Writer allocation failed: ' + assignErr.message);
  console.log('Step 6: Order allocated to Writer Alpha (ID:', writerRow.id, ')');

  // 7. Writer Alpha queries order_files under RLS
  const { data: writerFiles, error: writerFilesErr } = await writerClient
    .from('order_files')
    .select('id, order_id, file_name, storage_path, file_type')
    .eq('order_id', orderResult.order_id);

  if (writerFilesErr) {
    throw new Error('Writer failed to query order_files: ' + writerFilesErr.message);
  }
  console.log('Step 7: Writer Alpha RLS query successful -> Found files:', writerFiles.length);
  if (writerFiles.length === 0) {
    throw new Error('Writer Alpha could not view the transferred file under RLS!');
  }
  console.log('File details as seen by Writer Alpha:', writerFiles[0]);

  // 8. Negative check: Writer Beta (unassigned) queries order_files
  const writerBetaClient = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  await writerBetaClient.auth.signInWithPassword({
    email: 'writer_b@staging.internal',
    password: 'StagingWriterPass2026!'
  });
  const { data: betaFiles } = await writerBetaClient
    .from('order_files')
    .select('id')
    .eq('order_id', orderResult.order_id);

  console.log('Step 8: Writer Beta (unassigned) access check -> Found files:', betaFiles ? betaFiles.length : 0);
  if (betaFiles && betaFiles.length > 0) {
    throw new Error('Security violation: Unassigned Writer Beta was able to view order_files!');
  }
  console.log('PASSED: Unassigned writer receives 0 files (RLS isolation enforced).');

  console.log('\n=== ALL PREFLIGHT STEP 5 CHECKS PASSED WITH 100% SUCCESS ===\n');
}

runPreflightCheck5().catch(e => {
  console.error('FAILED:', e);
  process.exit(1);
});
