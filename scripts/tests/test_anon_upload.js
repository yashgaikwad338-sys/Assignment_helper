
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

async function testAnonUpload() {
  const anon = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  
  // Test 1: Valid path enquiries/{enquiry_id}/attachment/{uuid}_{name}
  const enquiryId = 'test-enq-1234';
  const validPath = `enquiries/${enquiryId}/attachment/doc_1.pdf`;
  const { data: vData, error: vErr } = await anon.storage
    .from('order-files')
    .upload(validPath, Buffer.from('%PDF-1.4 sample'), { contentType: 'application/pdf' });
  console.log('Valid anon upload:', vData?.path, 'Error:', vErr?.message);

  // Test 2: Invalid path /submission/ (must be rejected)
  const invalidPath = `orders/${enquiryId}/submission/exploit.pdf`;
  const { data: iData, error: iErr } = await anon.storage
    .from('order-files')
    .upload(invalidPath, Buffer.from('%PDF-1.4 sample'), { contentType: 'application/pdf' });
  console.log('Invalid anon upload to /submission/:', iData?.path, 'Error:', iErr?.message);

  // Test 3: Invalid path /receipt/ (must be rejected)
  const invalidPath2 = `enquiries/${enquiryId}/receipt/exploit.jpg`;
  const { data: iData2, error: iErr2 } = await anon.storage
    .from('order-files')
    .upload(invalidPath2, Buffer.from('fake receipt'), { contentType: 'image/jpeg' });
  console.log('Invalid anon upload to /receipt/:', iData2?.path, 'Error:', iErr2?.message);

  // Clean up test object
  if (vData) {
    const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
    await admin.auth.signInWithPassword({
      email: 'admin@staging.internal',
      password: 'StagingAdminPass2026!'
    });
    await admin.storage.from('order-files').remove([validPath]);
    console.log('Cleaned up valid test object');
  }
}
testAnonUpload();
