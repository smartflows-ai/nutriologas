-- 47-bot-reply-turn, reverse: removes the table and its lock rows. Run only to undo the change, and only after the code
-- that reads it (the pending route with turns) is gone.
-- Run in one transaction: psql -v ON_ERROR_STOP=1 -1 -f down.sql
DROP TABLE IF EXISTS "bot_reply_turns";
