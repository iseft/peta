import { randomBytes } from 'crypto';
import { PrismaClient } from '@db';
import { sha256 } from '../account/hashing';

// Prints a new single-use Invite code. Only its hash is stored, so the code
// cannot be shown again. Locally: `pnpm run invite:create:dev`. Production
// (inside the running container, where the database is reachable):
// `railway ssh --service backend -- node dist/scripts/create-invite.js`.
async function main() {
  const code = randomBytes(12).toString('base64url');
  const prisma = new PrismaClient();
  try {
    await prisma.invite.create({ data: { codeHash: sha256(code) } });
  } finally {
    await prisma.$disconnect();
  }
  console.log(code);
}

void main();
