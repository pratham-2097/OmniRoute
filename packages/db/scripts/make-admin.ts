import { prisma } from "../index";
const email = process.argv[2];
if (!email) throw new Error("Usage: make-admin <email>");
try {
  await prisma.user.update({ where: { email }, data: { role: "ADMIN" } });
  process.stdout.write("User promoted to ADMIN\n");
} finally {
  await prisma.$disconnect();
}
