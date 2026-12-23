-- Accounts and private messages of world-venue/2: docs/venue-protocol-v2.md, 8.2 "What the server keeps".
-- One schema for Cloudflare D1 (npx wrangler d1 migrations apply) and for the local server and the tests
-- (scripts/venue/db.ts). Times are epoch milliseconds. What belongs to an account goes when the account goes.

CREATE TABLE accounts (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  -- HMAC-SHA-256 of the provider's account id, keyed with a Worker secret. Never the id, a name or an email address.
  sub_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (provider, sub_hash)
) STRICT;

CREATE TABLE suspended (
  provider TEXT NOT NULL,
  sub_hash TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (provider, sub_hash)
) STRICT, WITHOUT ROWID;

-- Logins whose account was deleted today. They make no new account until `until`, midnight UTC, when the day's limits
-- start again for everybody.
CREATE TABLE deleted (
  provider TEXT NOT NULL,
  sub_hash TEXT NOT NULL,
  until INTEGER NOT NULL,
  PRIMARY KEY (provider, sub_hash)
) STRICT, WITHOUT ROWID;

-- Between the provider's answer and the page's signed one. The code itself is kept as a hash.
CREATE TABLE logins (
  code_hash TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  sub_hash TEXT NOT NULL,
  key TEXT NOT NULL,
  sign TEXT NOT NULL,
  box TEXT NOT NULL,
  expires_at INTEGER NOT NULL
) STRICT, WITHOUT ROWID;

CREATE TABLE devices (
  key TEXT PRIMARY KEY,
  account TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  sign TEXT NOT NULL,
  box TEXT NOT NULL,
  label TEXT NOT NULL,
  added_at INTEGER NOT NULL,
  -- The number of the last message before this device. It was sealed for none of those, so it is given none of them.
  after_seq INTEGER NOT NULL,
  ended_at INTEGER,
  confirmed INTEGER NOT NULL,
  -- The signed statement of the device that confirmed it, for the owner's other devices to check.
  confirmed_by TEXT,
  confirm_head TEXT,
  confirm_sig TEXT
) STRICT, WITHOUT ROWID;
CREATE INDEX devices_account ON devices (account);

CREATE TABLE cards (
  id TEXT PRIMARY KEY,
  account TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  box TEXT NOT NULL,
  sealed TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
) STRICT, WITHOUT ROWID;
CREATE INDEX cards_account ON cards (account);

CREATE TABLE requests (
  id TEXT PRIMARY KEY,
  card TEXT NOT NULL REFERENCES cards (id) ON DELETE CASCADE,
  sender TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  receiver TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  at INTEGER NOT NULL,
  -- 1: from someone the receiver blocked. Kept like any other, and never shown to the receiver.
  withheld INTEGER NOT NULL,
  -- 1: accepted or declined. The sealed text is emptied and the row stays for its 7 days: a sender who sends the same
  -- request again gets the same answer as before, and does not learn that it was declined.
  answered INTEGER NOT NULL DEFAULT 0,
  head TEXT NOT NULL,
  box TEXT NOT NULL,
  sig TEXT NOT NULL
) STRICT, WITHOUT ROWID;
CREATE INDEX requests_receiver ON requests (receiver);
CREATE INDEX requests_sender ON requests (sender);
CREATE INDEX requests_card ON requests (card);

-- Two rows for each pair, one from each side.
CREATE TABLE friends (
  account TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  friend TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  since INTEGER NOT NULL,
  PRIMARY KEY (account, friend)
) STRICT, WITHOUT ROWID;
CREATE INDEX friends_friend ON friends (friend);

CREATE TABLE blocks (
  owner TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  blocked TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  at INTEGER NOT NULL,
  PRIMARY KEY (owner, blocked)
) STRICT, WITHOUT ROWID;
CREATE INDEX blocks_blocked ON blocks (blocked);

-- `a` is the smaller id of the two.
CREATE TABLE conversations (
  id TEXT PRIMARY KEY,
  a TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  b TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
) STRICT, WITHOUT ROWID;
CREATE INDEX conversations_a ON conversations (a, b);
CREATE INDEX conversations_b ON conversations (b);

-- AUTOINCREMENT: a number is never given twice, also after the last message was deleted. Clients ask for what came
-- after the number they have.
CREATE TABLE messages (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  conv TEXT NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  sender TEXT NOT NULL,
  at INTEGER NOT NULL,
  withheld INTEGER NOT NULL,
  head TEXT NOT NULL,
  box TEXT NOT NULL,
  sig TEXT NOT NULL
) STRICT;
CREATE INDEX messages_conv ON messages (conv);

CREATE TABLE counters (
  account TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  -- Days since 1970-01-01, UTC.
  day INTEGER NOT NULL,
  messages INTEGER NOT NULL DEFAULT 0,
  requests INTEGER NOT NULL DEFAULT 0,
  reports INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (account, day)
) STRICT, WITHOUT ROWID;

-- What a reporter chose to show the maintainer. It stays when either account goes.
CREATE TABLE reports (
  id TEXT PRIMARY KEY,
  reporter TEXT NOT NULL,
  reported TEXT NOT NULL,
  reason TEXT NOT NULL,
  messages TEXT NOT NULL,
  at INTEGER NOT NULL,
  -- Set by the maintainer when the report is dealt with. It is deleted 30 days later.
  done_at INTEGER
) STRICT;
