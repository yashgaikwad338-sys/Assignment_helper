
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

async function runDirectStorageBypassTests() {
  console.log('=== GATE 1: DIRECT ANONYMOUS STORAGE UPLOAD BYPASS TESTS ===');
  const anon = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

  // Test 1: Upload disguised executable renamed to .pdf directly via Storage API
  const exeBuffer = Buffer.from('MZ\\x90\\x00\\x03\\x00\\x00\\x00\\x04\\x00\\x00\\x00\\xff\\xff\\x00\\x00');
  const path1 = 'enquiries/00000000-0000-0000-0000-000000000001/attachment/disguised_exe.pdf';
  const { data: d1, error: e1 } = await anon.storage.from('order-files').upload(path1, exeBuffer, { contentType: 'application/pdf' });
  console.log('1. Direct upload of disguised .exe as .pdf:', d1 ? 'ACCEPTED by Storage' : 'REJECTED by Storage', e1?.message);

  // Test 2: Upload to random nonexistent enquiry UUID
  const randomUuid = '99999999-9999-9999-9999-999999999999';
  const path2 = `enquiries/${randomUuid}/attachment/file_on_nonexistent_enquiry.pdf`;
  const { data: d2, error: e2 } = await anon.storage.from('order-files').upload(path2, Buffer.from('%PDF-1.4 dummy'), { contentType: 'application/pdf' });
  console.log('2. Direct upload to nonexistent enquiry UUID:', d2 ? 'ACCEPTED by Storage' : 'REJECTED by Storage', e2?.message);

  // Test 3: Upload file > 25MB (26MB buffer)
  console.log('3. Preparing 26MB buffer test...');
  const bigBuffer = Buffer.alloc(26 * 1024 * 1024, 0x41);
  const path3 = `enquiries/${randomUuid}/attachment/oversized_26mb.pdf`;
  const { data: d3, error: e3 } = await anon.storage.from('order-files').upload(path3, bigBuffer, { contentType: 'application/pdf' });
  console.log('3. Direct upload of >25MB file:', d3 ? 'ACCEPTED by Storage' : 'REJECTED by Storage', e3?.message);

  // Test 4: Upload 11 files against one enquiry
  console.log('4. Testing upload of 11 files directly to Storage...');
  let acceptedCount = 0;
  for (let i = 1; i <= 11; i++) {
    const p = `enquiries/${randomUuid}/attachment/flood_test_${i}.pdf`;
    const { data: d4 } = await anon.storage.from('order-files').upload(p, Buffer.from('%PDF-1.4 dummy'), { contentType: 'application/pdf' });
    if (d4) acceptedCount++;
  }
  console.log('4. 11 direct file uploads result:', `${acceptedCount}/11 accepted directly by Storage`);

  // Test 5: Malformed path (e.g. traversal or wrong category)
  const badPath = `enquiries/${randomUuid}/not_attachment/exploit.pdf`;
  const { data: d5, error: e5 } = await anon.storage.from('order-files').upload(badPath, Buffer.from('%PDF-1.4 dummy'), { contentType: 'application/pdf' });
  console.log('5. Direct upload with invalid category segment:', d5 ? 'ACCEPTED' : 'REJECTED (Blocked)', e5?.message);

  // Clean up test objects
  const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  await admin.auth.signInWithPassword({ email: 'admin@staging.internal', password: 'StagingAdminPass2026!' });
  const cleanupPaths = [path1, path2, path3];
  for (let i = 1; i <= 11; i++) cleanupPaths.push(`enquiries/${randomUuid}/attachment/flood_test_${i}.pdf`);
  await admin.storage.from('order-files').remove(cleanupPaths);
  console.log('Cleaned up direct upload test objects.');
}
runDirectStorageBypassTests();
