# Manual SQL migrations

One folder per change with `up.sql` and `down.sql`. Not run by Prisma: apply by hand, after a verified backup and explicit approval.
Until the project adopts `prisma migrate` (backlog), do not use `db:push` against the real database: it would drop `whatsapp_bot_memory` (n8n bot memory).

## Going to production

1. **Database first, code after.** New code reads the new columns; if it is deployed first, the screens and routes that read them fail. Old code ignores extra columns, so the reverse order is safe. Merging to `main` deploys, so a merge counts as a deploy.
2. Take a fresh `pg_dump` (custom format, same major version as the server, stored outside the repo with owner-only permissions) and check that it restores.
3. Get the owner's approval, then apply in one transaction:

   ```bash
   psql "<direct connection>" -v ON_ERROR_STOP=1 -1 -f prisma/sql/<change>/up.sql
   ```

4. Check types, defaults and that existing rows did not change. Check that `whatsapp_bot_memory` has the same row count.
5. Deploy the code.
6. A change that says so in its header (for example `40-confirmation-facts`) is run again after the deploy, to catch rows the old code wrote in between.
7. `down.sql` is the exact reverse and deletes the data held in what it removes: it runs only to undo the change, and only after the code that reads it is gone.

The number of a folder does not set an order. What is applied and what is pending is recorded in `docs/STATUS.md`, not here. Full procedure and the checks on a throwaway database: `.claude/rules/newaigent/schema-changes.md`.
