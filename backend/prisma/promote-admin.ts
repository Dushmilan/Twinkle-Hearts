// Promote an existing user to ADMIN on the remote Cloudflare D1 database,
// then revoke their sessions so the role change takes effect on next login.
//
// Usage:
//   npm run db:admin:promote --workspace=backend -- you@example.com
//
// Requires wrangler auth (`npx wrangler login` or CLOUDFARE_API_TOKEN).
import { execSync } from 'node:child_process';

const email = process.argv[2];
if (!email || !email.includes('@')) {
  console.error('Usage: npm run db:admin:promote --workspace=backend -- you@example.com');
  process.exit(1);
}

const sql = `UPDATE User SET role='ADMIN', updatedAt=datetime('now') WHERE email='${email.replace(/'/g, "''")}'; ` +
  `DELETE FROM Session WHERE userId=(SELECT id FROM User WHERE email='${email.replace(/'/g, "''")}'); ` +
  `SELECT email, role FROM User WHERE email='${email.replace(/'/g, "''")}';`;

try {
  const out = execSync(
    `npx wrangler d1 execute twinkle-hearts-db --remote --command "${sql}"`,
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
  );
  console.log(out);
} catch (err: unknown) {
  const e = err as { stdout?: string; stderr?: string; message?: string };
  if (e.stdout) console.log(e.stdout);
  if (e.stderr) console.error(e.stderr);
  console.error('Promotion failed.');
  process.exit(1);
}
