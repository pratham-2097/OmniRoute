import { prisma } from "../index";
export async function makeAdmin(email: string) {
  return prisma.user.update({ where: { email }, data: { role: "ADMIN" } });
}
if (import.meta.main) {
  const email = process.argv[2];
  if (!email) throw new Error("Usage: make-admin <email>");
  try {
    await makeAdmin(email);
    process.stdout.write("User promoted to ADMIN\n");
  } finally {
    await prisma.$disconnect();
  }
}
