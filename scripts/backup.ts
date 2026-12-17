const url = process.env.DATABASE_URL;
const target = process.argv[2];
if (!url || !target)
  throw Error("Set DATABASE_URL and pass a backup file path");
const file = Bun.file(target);
if (await file.exists()) throw Error("Backup target already exists");
const processResult = Bun.spawn(
  ["pg_dump", "--format=custom", "--file=" + target],
  {
    env: { ...process.env, PGDATABASE: url },
    stdout: "ignore",
    stderr: "pipe",
  },
);
if ((await processResult.exited) !== 0)
  throw Error("pg_dump failed; verify database access");
process.stdout.write("Backup completed\n");
