const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const stagingEnvPath = path.resolve(__dirname, '../.env.staging');

if (!fs.existsSync(stagingEnvPath)) {
  console.error('FATAL: .env.staging not found! Aborting staging start.');
  process.exit(1);
}

// Parse .env.staging
const envContent = fs.readFileSync(stagingEnvPath, 'utf-8');
const stagingVars = {};

envContent.split('\n').forEach(line => {
  const trimmed = line.trim();
  if (trimmed && !trimmed.startsWith('#')) {
    const idx = trimmed.indexOf('=');
    if (idx !== -1) {
      const key = trimmed.slice(0, idx).trim();
      const val = trimmed.slice(idx + 1).trim();
      stagingVars[key] = val;
    }
  }
});

// Guard: verify project ref is staging and NEVER production
const url = stagingVars.NEXT_PUBLIC_SUPABASE_URL || '';
if (!url.includes('qeualesnvhmrgjjnbozj')) {
  console.error('FATAL: NEXT_PUBLIC_SUPABASE_URL in .env.staging does not match staging ref qeualesnvhmrgjjnbozj!');
  process.exit(1);
}

if (url.includes('dbydjzzfitfhzxwjjxeh')) {
  console.error('FATAL SAFETY VIOLATION: Production project reference dbydjzzfitfhzxwjjxeh detected in staging env! Aborting immediately.');
  process.exit(1);
}

// Apply staging environment variables directly to process.env before Next.js boots
for (const [k, v] of Object.entries(stagingVars)) {
  process.env[k] = v;
}

process.env.NEXT_PUBLIC_DEMO_MODE = 'false';

console.log('---------------------------------------------------------');
console.log('STAGING PROCESS LAUNCHER ACTIVE');
console.log('Target Project Reference: qeualesnvhmrgjjnbozj (VERIFIED)');
console.log('Production URL Override: BLOCKED');
console.log('Demo Mode: DISABLED (Connected Staging)');
console.log('---------------------------------------------------------');

// Launch Next.js dev server with staging environment enforced
const nextBin = path.resolve(__dirname, '../node_modules/next/dist/bin/next');

const child = spawn(process.execPath, [nextBin, 'dev', '--webpack', '-p', '3000'], {
  stdio: 'inherit',
  env: process.env
});

child.on('error', (err) => {
  console.error('Failed to start Next.js staging server:', err);
  process.exit(1);
});

child.on('exit', (code) => {
  process.exit(code);
});
