import { prisma } from '../db';

const email = process.argv[2]?.toLowerCase();
if (!email) {
  console.error('Uso: npm run make-admin -w server -- <email>');
  process.exit(1);
}
const user = await prisma.user.update({ where: { email }, data: { role: 'ADMIN' } }).catch(() => null);
console.log(user ? `${email} ahora es administrador` : `No existe ningún usuario con email ${email}`);
await prisma.$disconnect();
