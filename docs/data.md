# Data ownership

Settings downloads an authenticated JSON export of your conversations, unexpired opt-in recordings and credit ledger. Exports never contain provider credentials or API key secrets. Treat exported recordings as private data.

Delete my data requires your password and confirmation. It permanently deletes the account, its API keys, conversations, recordings, payment history and ledger. Installation-wide provider credentials remain under administrator control. Deletion emits an audit-style JSON log containing the user ID and action, without account content or password.

Back up the database with DATABASE_URL in the environment and bun run scripts/backup.ts /private/path/backup.dump. pg_dump must be installed. The backup contains encrypted provider keys and account hashes. Store it privately and protect the master encryption key separately. Restore with pg_restore into a fresh database.
