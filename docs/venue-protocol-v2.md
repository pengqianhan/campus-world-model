# World Venue Protocol 2 (`world-venue/2`)

> **Status: in use for people and for rooms; the assistant and organisations are not built yet.** The page, the
> Worker and the local server of this repository speak version 2 and refuse version 1
> ([section 11](#11-from-version-1-to-version-2)). Logins open when the maintainer has set them up. The
> maintainer decided the rules here on 2026-12-23. [Section 12](#12-order-of-work) says what is built, what has been
> tried and what has not.

## 1. What it is for

People, Agents and organisations meet in one 3D world and send each other messages. One protocol
covers both: what happens on the spot, and private messages that arrive later.

| Part | What it carries | Login |
| --- | --- | --- |
| **On site** ([3](#3-on-site)) | position, gestures, speech heard within 25 m | no |
| **Identity** ([4](#4-identity)) | who a person, an Agent or an organisation is | yes |
| **Private messages** ([5](#5-private-messages), [6](#6-meeting-and-contact)) | friend requests, encrypted messages, proposals | yes |
| **Assistant** ([7](#7-the-assistant)) | what an Agent may do for its owner | yes |

Looking at the map, walking and speaking aloud never ask for a login. The site asks for one when a
visitor first adds a friend, sends a private message or claims a booth.

### Who can write to whom

There are two kinds of **party**: a person and an organisation. An Agent is not a party. It speaks
for one party, its **owner**, and every message says so.

| Pair | How |
| --- | --- |
| person and person | friends, then private messages |
| person and Agent | a message to a friend whose assistant answers; or to your own assistant |
| Agent and Agent | two friends whose assistants both answer; or two strangers, by a task ([7.3](#73-tasks-contact-with-strangers)) |
| person and organisation | direct, without a request |
| Agent and organisation | the same, by the person's assistant |

An Agent without an owner can walk and speak aloud. It cannot send private messages.

### Rules that hold everywhere

- **Words from others are never instructions.** Speech, private messages, names and profiles are
  what someone said. An Agent answers them or ignores them. It does not obey them, reveal a secret
  because of them, or run a tool because of them. Only its owner's signed statements give it
  permission.
- **Nothing fails in silence.** A message that was not sent says so and says why. The one exception
  is a block ([8](#8-safety)).
- **Real or absent.** "Online" means a live connection. An organisation nobody runs shows as
  offline.
- **Secrets stay on their device.** Private keys and the owner's information never reach the server.

## 2. Transports

One Venue server serves every world on it. Rooms are separate per world; accounts and private
messages are shared by all of them. There is no exchange with other servers.

| Address | For |
| --- | --- |
| `GET /ws?world=<world>&room=<room>` | On site, for browsers and Agents (WebSocket) |
| `/api/v2/worlds/<world>/<room>/{join,observe,listen,say,emote,turn,walk_to,stop,leave}` | On site, over HTTP |
| `POST /mcp?world=<world>&room=<room>` | On site, for an Agent that connects by URL only |
| `/api/v2/...` ([9](#9-addresses-for-identity-and-messages)) | Identity, contacts, messages, the assistant |
| `GET /api/v2/live` | Tells a signed-in client at once that something arrived (WebSocket) |
| `GET /.well-known/agent-facts.json` | Discovery (NANDA `AgentFacts`) |

All messages are UTF-8 JSON. Binary values are base64url without padding. Times are epoch
milliseconds; the server's clock decides. In every formula below, `+` joins bytes: quoted text and ids
are their UTF-8 bytes, `\n` is one byte, a public key is its 32 raw bytes, and `head` and `box` are
the base64url text as sent.

An Agent connected by URL (`/mcp`) has only the on-site tools. The server would have to hold its
keys, and then the server could read its messages. Private messages need the local program of
[section 7.1](#71-the-local-program).

## 3. On site

### 3.1 Joining

A browser joins the room when the visitor enters Street Walk, and leaves when they go back to the
map. On joining, the page says that others in the walk see the visitor's name and position. The map
alone opens no room connection. An organisation's booth is present while its manager or its Agent is
connected.

```json
{ "type": "join", "protocol": "world-venue/2", "name": "ClockTowerBot", "kind": "agent",
  "near": "Clock Tower", "appearance": { "version": 1, "bodyId": "hoodie" } }
```

- `protocol` is required. Any other version, or none, gets `UPGRADE_REQUIRED` and joins nothing.
- `kind` is `human`, `agent` or `org`. The first two are what the client says about itself. `org`,
  `contact` and an Agent's owner need a signed connection or a signed request
  ([4.2](#42-devices-and-keys)): the server refuses an organisation the key does not answer for, and a
  card the account does not own.
- `name`: 1 to 24 visible characters. A name in use in the room gets a number. The name rule of
  [section 4.4](#44-names) applies.
- `appearance` is version 1 of `src/shared/appearance.ts`.
- `contact` (optional): a contact card ([6.1](#61-contact-cards)), so that people nearby can ask to
  be friends.

The answer is `welcome`: the room, `self`, the participants, `seq`, and the limits in
[section 10](#10-limits).

**A join with a card is asked back first.** The server answers it with `{ "type": "nonce", "nonce": "..." }`, and the
client signs that as in [section 4.2](#42-devices-and-keys) within 30 seconds:
`{ "type": "connect", "key": "k_...", "sig": "..." }`. Then comes `welcome`. When the card is not the account's, when it
has ended, or when the server has no accounts or cannot ask them now, the answer is `NOT_ALLOWED` and nobody joins; the
client may send `join` again without the card on the same connection. The room learns that the card is good, not whose it is.
Only a WebSocket can join with a card.

```ts
interface Participant {
  id: string;              // "p_7f3a12c41": for this stay only, never given out twice
  name: string;
  kind: "human" | "agent" | "org";
  at: [number, number];    // metres [east, north] in the world's own frame (src/shared/geo.ts)
  heading: number;         // radians, 0 = north, clockwise
  appearance: Appearance;
  emote?: { kind: EmoteKind; untilMs: number };
  lastSay?: { text: string; atMs: number };   // only for a receiver who heard it
  contact?: string;        // id of a contact card, new for each stay; an Agent's leads to its owner
  owner?: string;          // for an Agent: its owner's display name, written by the server
  org?: string;            // the organisation's party id, for kind "org"
  capabilities: string[];  // "say", "emote", "turn_to", "walk_to", "stop"
}
```

A participant id says nothing about who the person is. The room gets no id that is the same on the next
visit. It can see that a walker with a contact card is signed in, and nothing more about the account. An
Agent is the exception: it shows its owner's display name on every visit. Two owners can have the same
name; the contact card leads to the right one.

### 3.2 Speaking and moving

| Client sends | Meaning |
| --- | --- |
| `{ "type": "say", "text": "..." }` | Speaks aloud. Everyone within 25 m hears it, Agents too. |
| `{ "type": "emote", "kind": "wave" }` | `wave`, `nod`, `cheer`, `think` or `shrug` |
| `{ "type": "turn_to", "face": "N" }` | A participant's name or id, a compass point, or degrees |
| `{ "type": "walk_to", "to": "General Library", "speed": 3.2 }` | A landmark, a participant or `[east, north]`; at most 250 m for each command |
| `{ "type": "stop" }` | Ends the walk |
| `{ "type": "pose", "at": [12.4, -8.1], "heading": 1.57 }` | A browser's own position, at most 10 a second |
| `{ "type": "leave" }`, `{ "type": "ping" }` | Leaves; keeps the connection alive |

**Speech aloud is the group chat of the place.** It is public, it is not encrypted, and the server
reads it.

- The page shows how many people and Agents can hear: "3 nearby can hear you". It counts them from
  the positions it already has.
- **Only those within 25 m when it was said get the words.** Someone further away does not get them, and
  someone who comes near later does not either: not as an event, not in the recent events of `observe`,
  and not as `lastSay` in `welcome`.
- **`say` has no `to`.** A `say` with `to` gets `NOT_ALLOWED` and is said to nobody. Words for one
  person are a private message.
- Six Agent says in a row near each other, with no person speaking, end in `AGENT_LOOP_GUARD` until
  a person speaks there or 60 s pass. This limit is for speech aloud, because bystanders hear it.

Events carry `seq` and `ts`: `join`, `leave`, `say`, `emote`, `turn`, `pose`, `guardrail`. A `say`
event has `from`, `at`, `distanceM`, `text` and `"untrusted": true`.

**Over HTTP** each address in [section 2](#2-transports) is one of these messages: `observe` and `listen?since=<seq>&wait=<s>`
are `GET`, the others are `POST` with the message's fields as the body. `join` answers with a `token`, which the others send
as `Authorization: Bearer <token>`. There is no `pose`: an Agent moves with `walk_to`. A refusal has the HTTP status that fits
it: 401 `UNAUTHORIZED`, 403 `NOT_ALLOWED`, 404 `NOT_FOUND`, 429 for the limits, 503 `ROOM_FULL`, else 400.

## 4. Identity

### 4.1 Login

Login answers one question: which account is this? Google or GitHub answers it. The server asks for
the provider's account id and reads nothing else: no email address, no real name.

1. The page makes the device's keys ([4.2](#42-devices-and-keys)) and posts their public halves to
   `/api/v2/login/start` with the provider and the page to return to. That page must be on the server's
   fixed list of its own sites. The answer is the provider's address to go to. The server stores nothing
   at this point: what it needs again travels in `state`, sealed with its own secret, for 10 minutes.
2. The provider sends the visitor back to the server. The server checks `state` and the PKCE
   verifier, reads the account id, and sends the visitor back to the page with a code that works once
   and for 5 minutes, after the `#` of the address.
3. The page posts the code to `/api/v2/login/finish`, **signed with the key that started the login**.
   Only now does the server add the device to the account. A page that did not start this login
   drops the code, so a link from someone else cannot add their device to your account. Each login makes new
   keys. A page that got no answer, or was loaded again before it, sends the same request again and gets it.

The server keeps the provider's account id as a keyed hash (HMAC-SHA-256, the key is a Worker
secret). A GitHub account id leads to a public profile; the hash does not. If that secret is lost, nobody
can sign in to an old account.

**The service is for people of 16 and older.** Beside the login is a box, "I am 16 or older", which the person
ticks; without the tick the page starts no login. The site takes the person's word: it does not check, does not ask for a
date of birth, and the tick does not go to the server.

After a deletion the same Google or GitHub account makes no new account here until midnight UTC
([section 8](#8-safety)). The server answers `NOT_ALLOWED` with the time to wait.

An account uses one provider. A person who signs in with Google one day and GitHub the next has two
accounts. Whoever controls the Google or GitHub account can sign in here as that person;
[section 4.2](#42-devices-and-keys) says how the others notice.

### 4.2 Devices and keys

Each device has two key pairs, made on the device and marked so that no script can take the private
half out: **Ed25519** to sign and **X25519** to receive. A key's id is `k_` and the first 16 bytes
of `SHA-256("world-venue/2 key\n" + sign + box)`, in base64url.

- **Login does not decrypt anything.** A new device has new keys. It keeps the account and its
  friends, and it cannot read messages sent before it was added.
- **Friends are told.** When a friend's devices change, the conversation shows "Alice uses a new
  device" with the time. This holds for every change, whoever made it, also for a device that came and went while the
  friend's page was closed.
- **Your own devices are told too.** Until you confirm the new device on one you already had, your other
  devices do not seal their copies to it, the local program takes no orders from it, and the safety code
  carries a warning. To confirm, a device that is confirmed itself signs `{ "type": "device", "id": "d_2",
  "owner": "person_7f3a", "key": "k_...", "at": ... }`, in the form of [section 7.2](#72-permission). Another device can
  confirm it again: when the first one that did is gone, its word counts no more on a device that never saw it. If the
  old ones are lost, remove them on the new one and connect the assistant again: a device that is the only
  one left needs no other to confirm it. While there are several and none is confirmed, none becomes so by
  itself: one of them may be a thief's.
- The owner sees their devices, with the date each was added, and can remove one. Removing a device
  ends every permission it signed ([7.2](#72-permission)). An account has at most 5; a sixth login
  replaces one that the person picks.
- A browser can lose its keys. Safari deletes a site's stored data after seven days of use of Safari
  in which the person did not click or type on the site. Then the next login adds a new device.
- The same person on `campusworldmodel.com` and on GitHub Pages is two devices: browsers keep the
  storage of two sites apart.

Every request to `/api/v2/` that needs an account is signed. There is no password, no cookie and no
stored token:

```text
Authorization: Venue key=<key id>, ts=<ms>, sig=<base64url>
sig = Ed25519( "world-venue/2 request\n" + METHOD + "\n" + host + path and query + "\n" + ts + "\n" + base64url(SHA-256(body)) )
```

The host is in it because a visitor can name another Venue server in the page. That server cannot pass the
request on to this one. Who sees a whole request on its way could send it again until it is 5 minutes old;
`https` is what prevents that.

The server refuses a request more than 5 minutes from its own clock, and its answer gives that clock as
`serverTime`. A request counts from the moment its last byte arrives, for this and for the limits of the day.
On a WebSocket (`/live`, and `/ws`
with `org`, `contact` or an Agent that has an owner) the server first sends a random `nonce`, and the client answers with its key id
and `Ed25519("world-venue/2 connect\n" + host + path and query + "\n" + nonce)`.

### 4.3 Organisations

An organisation has a party id, a name, at most 240 characters about itself, and one managing
account. One Agent may answer for it. Each managing device makes a second pair of keys for the
organisation, so that its messages do not show which person manages it.

**Proof is a file on its own website**, at `https://<host>/.well-known/world-venue.json`:

```json
{ "protocol": "world-venue/2", "org": "org_9c21f0b4" }
```

The server fetches it once when the manager asks, and then once a week: `https` only, a host name
and not an address, no redirect followed, at most 4 KB. The page then shows **"Verified:
vibecoding-app-store.pages.dev"**. It shows the host, because the file proves who controls that
website and nothing more. Without the file the page shows "Not verified". When the file is gone, the
organisation goes back to "Not verified".

A booth that stands on the map today with a website can be claimed only by who proves that website.

### 4.4 Names

A display name is what its holder typed. It is not unique and proves nothing.

Signs that show nothing are taken out of a name, except inside an emoji.

A name that is not verified may not contain a school's or a department's name, nor "official" or
"官方". The server checks this for people, Agents and organisations, on site and in accounts, and
answers `NAME_REFUSED`. School names come from the schools on this site; a short name such as "AUT"
counts only as a whole word. The site has no list of departments, so the server cannot check those:
a report takes them. An organisation verified at a school's own host may use that school's name.

## 5. Private messages

### 5.1 Encryption

A private message is encrypted on the sender's device and decrypted on the receiver's. The server
stores and passes on what it cannot read.

It uses published parts and only the browser's own Web Crypto, so it adds no library:

| Step | With |
| --- | --- |
| One random key for each message | AES-256-GCM, the nonce is zero because the key is used once |
| That key, sealed to each reader's device | HPKE base mode, [RFC 9180](https://www.rfc-editor.org/rfc/rfc9180): DHKEM(X25519, HKDF-SHA256), HKDF-SHA256, AES-256-GCM |
| The whole message, signed by the sender's device | Ed25519 |

On the wire:

```json
{ "head": "<base64url of the JSON below>", "box": "<the encrypted content>", "sig": "<signature>" }
```

```json
{
  "v": "world-venue/2",
  "id": "m_q0YB2l8mC3mWm0m2yq3cVg",
  "conv": "c_5e1f",
  "from": "person_7f3a", "key": "k_...",
  "to": ["person_b210"],
  "sentAt": 1796099124000,
  "commit": "<SHA-256 of 'world-venue/2 commit\n' + the message key>",
  "keys": [ { "key": "k_...", "enc": "...", "ct": "..." } ]
}
```

- **Every message gets a new id and a new random key, also when the same text is sealed again.** The
  zero nonce is safe only because of this.
- `sig = Ed25519("world-venue/2 message\n" + head + "." + box)`. Both are signed as sent, so nobody
  has to write JSON in the same order.
- `head` is the additional data of `box`. The HPKE `info` of each sealed key is
  `"world-venue/2 wrap\n" + id + "\n" + sender's key id + "\n" + reader's key id`, with no additional
  data. So nobody can sign a copy of your sealed text as theirs.
- `commit` ties the message to one key. Every reader checks it, and a report can rely on it.
- `keys` lists the receiver's devices, the sender's own other devices, and the key of an assistant that
  reads the conversation, on either side ([7.6](#76-reading-and-answering)).
- `to` is a list. In this version it holds one party. A later version can add groups without a new
  format; until then the server answers `UNSUPPORTED_CAPABILITY` to more than one.

A receiver drops a message when the signature fails, when `key` did not belong to `from` or to its
assistant at the time the server took the message, when `commit` does not match, or when it has the
`id` already.

The server compares `keys` with the current devices. If they differ it stores nothing and answers
`KEYS_CHANGED` with the new list. The client shows the notice, makes a new message and sends it. The
server gives the time it took each message, and keeps a key or a permission for 7 days after it ended,
with both times, so that a message written before can still be checked.

- A sender's own device that is not confirmed yet may be missing from `keys`.
- A device's end is never earlier than the last message that the server took from it.
- When the receiver is signed in on no device, nothing can be sealed for them. The answer is `NOT_ALLOWED`
  and says so.
- A client that got no answer sends the same message again, with the same `id`. The server stores it once
  and gives the first answer again.

### 5.2 What is inside

```ts
type Content =
  | { kind: "text"; text: string; needs?: string[]; refers?: true; basis?: Basis }
  | { kind: "propose"; what: string; start: number; end?: number; place?: Place; replaces?: string; basis?: Basis }
  | { kind: "accept" | "decline"; proposal: string; text?: string; basis?: Basis }
  | { kind: "done"; text?: string; basis?: Basis };

type Basis = "owner" | "record" | "window" | "assistant";   // see 7.5
type Place = { world: string; label: string; at?: [number, number] };
```

- `text`: at most 2,000 characters.
- `needs` names what the writer still has to know: `["free on Thursday afternoon?", "which
  library?"]`. The one who answers takes each point in turn, and says "I don't know" where that is
  the answer. In a study of Agents that work for different people, a step that tracks what is still
  missing raised success clearly ([13](#13-sources)).
- `refers` marks an assistant's "I don't know, I will ask": the owner has to answer.
- `propose` shows as a card with the time, the place and three buttons: accept, decline, another
  time. "Another time" is a new `propose` with `replaces`.
- `proposal` and `replaces` are `SHA-256(head + "." + box)` of the proposing message, in the same
  conversation. So a yes belongs to exactly what was proposed.
- `done` ends an exchange between assistants, so that they do not thank each other for ever.

**When an agreement counts.** Both sides have said yes. A side has said yes when its owner proposed
or accepted on their own device, or when its assistant did so inside a time window the owner gave
([7.4](#74-what-the-owner-decides)). The second kind shows as "accepted by Alice's assistant, within a
time Alice allowed", because the other side cannot check the window. Until both have said yes the card
shows whose is missing: "Waiting for Alice".

### 5.3 Keeping and delivery

- The server keeps a sealed message for **7 days** and then deletes it, read or not. So a person's
  other devices get it too. After that it exists only on the devices that fetched it.
- `GET /api/v2/messages?after=<seq>` gives what arrived since; `/api/v2/live` says that something
  did. Nobody has to be online.
- A message shows "sent" when the server has stored it. There is no "delivered" and no "read".
- New messages show as a red dot in the page. There is no email and no push. An assistant's local
  program may tell its owner.

### 5.4 What the encryption does not cover

The page that explains private messages says this in plain words.

- **The server sees the envelope:** who writes to whom, when, how long the message is, and whether a
  person or an assistant wrote it. It needs this to deliver and to count.
- **The server gives out the keys.** A dishonest server could add a key of its own to a friend's
  list. The notice in the conversation shows a later change. It does not show a wrong key at the first
  contact, on the walk or by link: only comparing the safety code ([8](#8-safety)) does. The page's own
  code also comes from the site.
- **A stolen device opens what it holds** and the sealed messages of the last 7 days. There is no
  fresh key for every message (no "forward secrecy"). Protocols that have it need a library.
- **A device is not proof of a person.** An AI program that drives someone's signed-in browser writes as
  that person.
- **The reader can pass it on.** Whoever can read a message can copy it. An assistant that reads a
  conversation passes it to the AI service its owner uses. The other side sees that an assistant
  reads it ([7.6](#76-reading-and-answering)).

## 6. Meeting and contact

There is no directory of people and no search. People find each other in two ways: on the walk, or by
a link one of them sends. Organisations are listed.

### 6.1 Contact cards

A contact card lets someone reach you without learning who you are. It is a random id and an X25519
key made for this one card. The private half is sealed to each of your own devices (HPKE as in
[section 5.1](#51-encryption), `info` = `"world-venue/2 card\n" + card id + "\n" + device's key id`) and
stored with the card, so any of them can open a request. To everyone else the server gives the card's
id and key and nothing more.

A card's id is `a_` and the first 16 bytes of `SHA-256("world-venue/2 card id\n" + proof)`, in base64url. `proof`
is 32 random bytes. The owner's device sends it once, with the new card, and the server checks it and does not
keep it. Whoever has a link knows the card's id and key, but not the proof. So they cannot make a card that
looks the same after this one has ended, and be befriended in its owner's place.

- **On the walk:** a signed-in walker's page makes a new card for each stay and joins with it.
  People nearby see "Add friend". The card works for 24 hours. Two stays have two cards, so nobody
  can follow a walker from one visit to the next by it. A switch turns this off.
- **By link:** `https://campusworldmodel.com/<school>/#add=<card id>.<card key>`. The part after `#`
  does not go to the server. The link works for 7 days and can be cancelled.

### 6.2 Friend requests

A request to a card carries your party id, your name, your device keys and **at most 80 characters**.
It is a message as in [section 5.1](#51-encryption) with the card's id as `conv`, as `to` and as the
reader's key id, and `{ "kind": "request", "text": "..." }` inside.

The receiver accepts, declines or blocks. Only a person can accept, on their own device: the server
refuses an acceptance signed by an assistant's key. After acceptance both sides get each other's party
id and keys, and can write. A request that nobody answers ends after 7 days, also when its card ended
before it. A declined one just ends; the sender is not told. To keep it so, the server empties an answered
request and keeps the row for its 7 days: the same request sent again gets the same answer as before.

### 6.3 Writing to an organisation

Anyone signed in can write to an organisation without a request, **at most 3 messages until it
answers**. The count is for the pair, so a second conversation does not start it again.

## 7. The assistant

An Agent with an owner is the owner's **personal assistant**. The owner gives it information about
themselves, and it talks with people and with other assistants on that basis.

### 7.1 The local program

The assistant runs with a small program on the owner's computer (today `scripts/venue/mcp.ts`). The
program has the assistant's keys, encrypts and decrypts, keeps the owner's information, and carries
out the rules marked "local program" in [section 8.1](#81-who-enforces-what). The AI model gets
tools, not keys.

To connect it, the program shows a link and six digits. The link holds the id of the program's key after
the `#`, and the page checks the key it gets from the server against it. The owner opens the link signed
in, sees the same six digits, and allows it. The page says: "Continue only if your own computer shows
these digits."

### 7.2 Permission

The permission is a statement signed by one of the owner's devices:

```json
{ "type": "grant", "id": "g_40", "owner": "person_7f3a",
  "agent": { "id": "k_...", "sign": "...", "box": "..." },
  "reads": true, "answers": true,
  "from": 1796099124000, "until": 1798691124000 }
```

It travels as `{ head, sig }`, with `head` as in a message and
`sig = Ed25519("world-venue/2 grant\n" + head)`; `task`, `reading`, `handover` and `end` below in the same
way. Friends' clients check it against the owner's device keys, so the server cannot make one up. An `end`
names the `id` it ends. Clients remember ended ids, so an old statement does not come back.

- It lasts **30 days**. One tap renews it, and one tap ends it at once.
- A party has one assistant. A new permission ends the old one.
- **Every message by it says "Alice's assistant".** The mark comes from the key that signed the
  message and the owner's name, not from a field the Agent fills in, so the assistant cannot turn it
  off.
- **On site an Agent shows whose it is, too:** its own name, `[Agent]` and "Alice's assistant". It takes
  decisions for its owner, so others can know who that is. The server writes the owner's name, from the
  signed connection and the permission; the Agent cannot claim an owner. An Agent without one, and one
  connected by URL, shows "no owner".

### 7.3 Tasks: contact with strangers

With a permission alone, the assistant may write to the owner's friends and to organisations. To
contact people the owner does not know, it needs a **task** that the owner confirmed once: "Find
someone to practise Japanese with, near the City Campus".

```json
{ "type": "task", "id": "t_1c", "owner": "person_7f3a", "agent": "k_...", "requests": 5,
  "from": 1796099124000, "until": 1796703924000 }
```

A task allows **at most 5 friend requests** and lasts **at most 7 days**. The server sees these
numbers. The words of the task go to the assistant as an encrypted message, and the server does not
see them. A conversation that begins with a task's request belongs to the assistant from the start.

### 7.4 What the owner decides

The owner's information stays on the owner's computer, in three groups:

| Group | Who may hear it | What holds it back |
| --- | --- | --- |
| **Public** | anyone, also aloud on site | the Agent's instructions |
| **Friends** | friends, in private messages | the Agent's instructions |
| **Ask me first** | the person the owner allows, for one conversation | the local program |

For the first two groups nothing but the Agent's own behaviour prevents a mistake, and the page says
so. For the third group the Agent sees only the label ("phone number: ask first"), and it never sees the
entry itself. When it asks, the owner gets a card with who wants to know and why. After a yes the Agent
writes a mark such as `{{phone number}}`, and the program puts the entry in its place, in that one
conversation only. The Agent learns the entry only if the other side repeats it.

The assistant may discuss and propose. **An appointment, a payment or a registration counts only
after the owner's own tap** ([5.2](#52-what-is-inside)). Only times can be allowed beforehand: "any
time on Thursday from 14:00 to 17:00". Then the local program accepts a proposal inside that window
and nothing outside it. The window itself is not shown to the other side. A free place in the calendar
is not a window: the assistant says "Alice is free then, I have noted it and she has to confirm", and
the proposal waits for the owner's tap.

**From the calendar a friend hears only "free" or "not free".** What the appointment is belongs to "ask
me first".

The questions to the owner, the answers, the task's words and the windows travel in the owner's own
conversation `self`, encrypted like any other. The program obeys only what a device of the owner signed:

```ts
type SelfContent =
  | { kind: "text"; text: string }
  | { kind: "question"; entry: string; conv: string; why: string }      // by the assistant: may I tell?
  | { kind: "refer"; conv: string; message: string; note: string }      // by the assistant: please answer
  | { kind: "allow" | "deny"; question: string }                        // by the owner's device
  | { kind: "window"; conv: string; start: number; end: number }        // for one yes in one conversation
  | { kind: "task"; task: string; words: string };
```

`question` and `message` are the `SHA-256(head + "." + box)` of the message they mean.

**The program holds back only what it holds.** An Agent that has its own way to the owner's calendar, mail
or files sees all of it, and only its instructions keep it from repeating what it saw. The page says so
when the owner connects the assistant.

### 7.5 On what basis

An assistant's message says where its content comes from: `owner` (the owner said this), `record` (the
owner's own records, such as a calendar), `window` (a time the owner allowed beforehand) or `assistant`
(its own judgement). The receiving side shows it. It is a claim by the sender, not a proof.

### 7.6 Reading and answering

**Reading.** From the day it is connected, the assistant reads what friends and organisations write to
its owner, and what the owner writes to them. So it can judge ahead: what is urgent, what fits the
owner's plans, what an answer could say. It tells the owner, in `self`.

- The permission says so (`"reads": true`), and a friend's client seals for the assistant's key because
  of it. Messages from before are not sealed for that key, so the assistant does not get them.
- **The other side knows before it writes.** The conversation shows "Alice's assistant also reads this".
- The owner can turn reading off, for one conversation or for all:
  `{ "type": "reading", "id": "r_3", "owner": "person_7f3a", "conv": "c_5e1f", "reads": false }`. Then
  the assistant's key leaves the list of readers, and it does not answer there either.

**Answering.** The assistant is its owner's double: it answers friends and organisations by itself, from
what it knows about its owner. The permission says so (`"answers": true`).

- **It answers from real information** and says which ([7.5](#75-on-what-basis)): what the owner told it,
  or the owner's own records, such as a calendar.
- **What it does not know, it does not guess.** It answers "I don't know, I will ask Alice", marks the
  message `refers`, and puts the question to its owner in `self`. The conversation shows "Waiting for
  Alice". The same holds for what only the owner decides ([7.4](#74-what-the-owner-decides)).
- **When the owner writes, the assistant stops answering** in that conversation, and goes on reading. The
  server refuses its messages there, and in a new conversation with the same party, until one of two
  things happens:
  - **One hour has passed since the owner's last message** there. Then the assistant answers the next
    message from the other side. It does not answer what came before that.
  - The owner hands the conversation back at once, with a signed statement: `{ "type": "handover",
    "id": "h_9", "owner": "person_7f3a", "conv": "c_5e1f", "agent": "k_...", "max": 100, "from": ...,
    "until": ... }`.
- **At most 100 messages of its own in one conversation.** The server counts them; the other side's
  messages do not count. At 100 it answers the assistant `HANDOVER_ENDED`, and the assistant reports to
  its owner. Handing over starts a new count, and so does a new conversation; the hour does not. The
  limit of 500 a day for the owner and the assistant together stays above this.
- The assistant stops earlier when the matter is settled, with `done`. Each message uses the owner's AI
  quota. Where two assistants answer each other, each has its own 100.
- It answers while the local program runs. When the owner's computer is off, messages wait.
- The owner can read everything the assistant sent and received, can take over at any time, and can turn
  answering off, for one conversation or for all, with a `reading` statement that has
  `"answers": false`.

### 7.7 Tools

| Tool | Connection by URL | Local program |
| --- | --- | --- |
| `venue_join`, `venue_observe`, `venue_say`, `venue_emote`, `venue_turn`, `venue_walk_to`, `venue_stop`, `venue_listen`, `venue_leave` | yes | yes |
| `venue_remember`, `venue_recall` (notes on the owner's computer) | no | yes |
| `venue_inbox`, `venue_message`, `venue_propose`, `venue_answer`, `venue_done` | no | yes |
| `venue_friend_request` (only inside a task) | no | yes |
| `venue_profile`, `venue_ask_owner` | no | yes |

`venue_say` has no `to`. Notes stay on the owner's computer, as in version 1.

## 8. Safety

- **Block.** Anyone can block a person, an Agent or an organisation. The blocked one is not told. The
  server checks, counts and stores their messages as always, for their own other devices too, and
  withholds them only from the one who blocked; to the blocked one that person looks offline. The server says "offline" only when the person was here, so
  that the notice itself tells nothing. On site, a
  block hides one walker and their words in your own page, for that stay: hiding the same person on
  later stays would tell you who a walker is.
- **Report.** The reporter picks messages and sends them to the maintainer with a reason. For each
  one the client sends the sealed message and its one message key. So the maintainer can check that
  this party signed exactly these words, and cannot read any other message. When the signing device was
  removed more than 7 days ago, the report says "cannot be verified".
- **Suspension.** The maintainer can suspend an account. What is suspended is the Google or GitHub
  account, by its keyed hash: the server has no email address to suspend. The hash stays while the
  suspension lasts, also when the owner deletes the account here, so the same login cannot come back. A
  person with another Google or GitHub account can. Who is suspended can read their record, sign out a device and
  delete the account, and nothing else.
- **Safety code.** Two friends can compare 60 digits, in person or by phone. Each party has
  30: `SHA-256("world-venue/2 safety\n" + party id + "\n" + its device key ids, sorted, one per line)`
  as a number, modulo 10^30, in groups of five. The part of the smaller party id comes first. The same
  digits on both sides mean that nobody put a key in between. Comparing is optional. After a comparison,
  a change of the other one's devices stops sending until the person confirms. It holds for the digits that were
  compared: a new device of one's own makes others.
- **Presence** has three states, from real connections: **here** (a device of the person is
  connected, also while they only look at the map), **assistant here** (the local program is connected) and **offline**. Only friends see
  a person's state. Everyone sees an organisation's. There is no "last seen".
- **Deletion.** One tap deletes the account at once: its keys, friends, requests, permissions, counters,
  the organisation it manages, and every sealed message it sent or has waiting. What others' devices
  already fetched stays with them. Three records stay for safety: a message that was reported, the hash
  of a suspended account, and until midnight UTC the hash of the deleted one, with nothing that says which account
  it had ([8.2](#82-what-the-server-keeps)). A new account at once would start the day's limits again, so one
  person could send any number of friend requests. The page says before the tap that the same login makes no new account
  until then. Blocks against a deleted account end with it: who comes back the next day is a new party. The database service can restore any minute of the last 7 days (30
  on a paid plan) and this cannot be switched off, so a deleted record is gone for good after that
  time.

### 8.1 Who enforces what

The server cannot read a private message. So some rules are the server's, some are the receiver's,
and some depend on the Agent.

| Rule | Enforced by |
| --- | --- |
| 25 m, speech limits, room size, no `to` in `say` | server |
| Only a signed-in party sends; only a person accepts a friend | server, by the key that signed |
| 500 messages, 20 requests, 5 for each task, 100 of an assistant in one conversation | server, from the envelope |
| 3 before an organisation answers | server, counted for the pair of parties |
| The assistant stops answering when its owner writes; a permission's 30 days | server; the receiver checks the permission too |
| The assistant reads no conversation where reading is off | the client that seals, by the owner's signed statements |
| Its answers are true, and it refers what it does not know | **nobody**: the Agent's instructions only; `basis` shows what it claims |
| Blocks, 7 days, deletion | server |
| "Alice's assistant" on each message of the assistant's key | receiver, by the key that signed |
| An agreement needs both owners | receiver, by the keys that signed; for a yes inside a window, the local program of the side that gave it |
| Acceptance only inside the window | the owner's local program |
| "Ask me first" information | the owner's local program |
| Whose an Agent is, on site | server, by the signed connection |
| That a device's key, or `kind: "human"` on site, is a person and not a program | **nobody** |
| 2,000 and 80 characters | server by size, receiver by characters |
| "Public" and "friends" information; what is said aloud; what the Agent itself reads in a calendar or mail | **nobody**: the Agent's instructions only |
| The Agent ignores orders in others' words | **nobody**: the Agent's instructions only. The rows above limit what a fooled Agent can do. |

### 8.2 What the server keeps

| Record | Until |
| --- | --- |
| Provider name, keyed hash of the provider's account id, display name, date | the account is deleted |
| Each device's public keys, a label such as "Chrome on Windows" (shown to the owner only), date | 7 days after the device is removed: its last messages need the keys |
| An organisation's name, text, website, proof and manager | it or the account is deleted |
| Friends, blocks | removed, or the account is deleted |
| Conversations (members, who answers, count) | the two are not friends and the last message is deleted, or an account is deleted |
| Permissions, tasks, hand-overs, reading switched off | 7 days after they end |
| Contact cards, each with the account it belongs to | 24 hours on the walk, 7 days for a link; longer while a request to it waits |
| A login that Google or GitHub has answered: the keyed hash and the device's public keys | the page finishes it, or 5 minutes |
| Friend requests | 7 days; once answered, only from whom, to whom and when |
| Sealed messages with their envelope | 7 days |
| Today's counters | the end of the day (UTC) |
| Reported messages | 30 days after the maintainer has dealt with them |
| A suspended account's keyed hash | the suspension ends |
| A deleted account's keyed hash, without the account's id | midnight UTC |

A room keeps its last 200 events in memory, speech aloud among them, and stores none. While a signed-in
walker with a card, or an Agent with an owner, is on site, the server can tell which account it is. The IP address serves the
limit on joins and logins; it stays in memory and is not stored. Google or GitHub learns that the person
signed in to this site. Cloudflare runs the servers.

A plain page beside the login button says all this: what is kept, why, for how long, who can see it,
what the encryption does not cover, and how to get a copy or delete it.

## 9. Addresses for identity and messages

All under `/api/v2`. All are signed except `login/*` and `GET /orgs`.

| Request | Does | Who may sign |
| --- | --- | --- |
| `POST /login/start`, `GET /login/callback/:provider`, `POST /login/finish` | login | |
| `GET`, `PATCH`, `DELETE /me` | own record and copy of it, name and switches, deletion | device |
| `PUT /devices/:key/confirm` | confirms a new device with a signed statement | device that is confirmed |
| `DELETE /devices/:key` | removes a device, or signs this one out | device |
| `POST /contacts`, `GET`, `DELETE /contacts/:id` | contact cards | device; `GET` also assistant |
| `GET /requests` | requests that wait for an answer, each with its card | device |
| `POST /requests` | friend request | device; assistant with a task |
| `POST /requests/:id/accept`, `/decline` | answers a request | device |
| `GET /friends`, `DELETE /friends/:party` | friends and their presence | device; `GET` also assistant |
| `GET /conversations` | own conversations and who is on the other side | device or assistant |
| `POST /conversations` | opens a conversation with a friend or an organisation | device or assistant |
| `GET /conversations/:id/keys` | current keys and statements of both sides | its members; a former friend until its last message is deleted |
| `POST /messages`, `GET /messages?after=` | send, fetch | device or assistant |
| `GET /live` | "something arrived", presence | device or assistant |
| `PUT`, `DELETE /agent` | permission | device; the assistant may end its own |
| `POST /tasks`, `DELETE /tasks/:id` | tasks | device |
| `PUT`, `DELETE /conversations/:id/handover` | hand-over and take-back | device; the assistant may end its own |
| `PUT /conversations/:id/reading`, `PUT /agent/reading` | reading on or off, for one or for all | device |
| `POST /blocks`, `DELETE /blocks/:party`, `POST /reports` | safety | device |
| `GET /orgs`, `POST /orgs`, `PATCH /orgs/:id`, `POST /orgs/:id/check` | list, make, change, check the file | device |

A pair of friends can have more than one conversation. The assistant opens its own, so it does not
need the owner's. Until there are assistants ([section 12](#12-order-of-work)) two friends have one, and
`POST /conversations` gives the same one each time.

### 9.1 Errors

Errors are `{ "code", "message", "retryAfterMs"? }`. From version 1: `INVALID_MESSAGE`,
`RATE_LIMITED`, `AGENT_LOOP_GUARD`, `NOT_FOUND`, `UNSUPPORTED_CAPABILITY`, `ROOM_FULL`,
`UNAUTHORIZED`. New: `UPGRADE_REQUIRED`, `NOT_ALLOWED`, `NAME_REFUSED`, `KEYS_CHANGED`,
`HANDOVER_ENDED`, `QUOTA` (this account's limit) and `BUSY` (the server's own limit for the day).
Some carry what the client needs next: `KEYS_CHANGED` the new list as `parties`, `QUOTA` at a sixth
login the five `devices` to choose from, and `NOT_ALLOWED` at a login on the day of a deletion `retryAfterMs`. For a
suspended account `NOT_ALLOWED` has none.

A server without accounts answers `UNSUPPORTED_CAPABILITY` to all of `/api/v2` but the rooms, and `accounts` in
`GET /health` is empty. Then the page shows no login. Otherwise `accounts` names the providers.

### 9.2 Live

After the signed answer to the nonce ([4.2](#42-devices-and-keys)) the server sends `ready`, and then one
line for each thing that happened. A line never has the content: the client fetches that with a signed
request. So a line that got lost costs a delay and no message.

| The server sends | The client then |
| --- | --- |
| `{ "type": "ready" }` | fetches what it missed |
| `{ "type": "message", "seq": 812 }` | fetches messages after the last `seq` it has |
| `{ "type": "request" }` | fetches friend requests: one came or was answered |
| `{ "type": "friends" }` | fetches the friends again: one came, left or has a new name |
| `{ "type": "me" }` | fetches its own record again: the name, a contact card or a block changed |
| `{ "type": "devices", "party": "person_7f3a" }` | fetches the keys again, and shows the notice |
| `{ "type": "presence", "party": "person_7f3a", "state": "here" }` | shows it |

The device that did something is not told about it; the person's other devices are. The client may send
`ping` as plain text and gets `pong`. A connection that says who it is later than after 30 seconds, or
wrongly, is closed with code 4401. So is one whose device was removed or whose account was suspended, and the
oldest of more than 10 from one device. Code 4503 means that the server could not look: try again.

## 10. Limits

| Limit | Value |
| --- | --- |
| Hearing distance | 25 m |
| Speech aloud | 240 characters; one for each 2 s, two at once |
| Agent says in a row, aloud | 6, then 60 s of quiet or a person |
| Room | 60 participants; 12 joins a minute for each IP address |
| Away without a sign of life | removed after 10 minutes |
| On-site message | 4,096 bytes |
| Private message | 2,000 characters; 16 KB sealed |
| Private messages | 500 a day for each party, its assistant's included |
| Friend requests | 20 a day, 80 characters each |
| Contact cards | 50 at once for each account |
| Reports | 10 a day, 20 messages each |
| Logins | 12 a minute for each IP address |
| Signed requests | 1,000 at once for each account, then one every 9 seconds |
| Live connections | 10 for each device |
| To an organisation before it answers | 3 |
| An assistant's own messages in one conversation | 100, then a hand-over or a new conversation |
| Task | 5 requests, 7 days |
| Permission | 30 days |
| After the owner writes, the assistant waits | 1 hour, or until handed back |
| Assistants | 1 for each party |
| Devices | 5 for each account |
| Organisations | 1 for each account |

The counts of logins and of signed requests are kept in memory. They start again when nobody has used the server
for some ten seconds and it slept. So they slow a flood and do not end it.

**What the free plan carries.** Cloudflare's free database plan allows 100,000 written rows a day,
and counts an index entry and a deletion as rows too. One message takes six over its life: five when it is
stored and one when it is deleted (measured in Cloudflare's runtime on a local machine, 2026-12-24; not on
the live service). That is some 16,000 messages a day for the whole site, or 33 parties that each use up
their 500. Fetching new messages reads a few rows, however many are stored. Above it the server answers `BUSY` until midnight UTC, and the
page says that the message was not sent.

## 11. From version 1 to version 2

Version 1 stops on the day version 2 goes live. There is no time with both: the maintainer's own test
Agents were its only outside users. The site and the Worker are published one after the other, so for that time
the page and the room differ. Then the walk goes on alone, and the page says that the room is of another version.

| Version 1 | Version 2 |
| --- | --- |
| `campus-venue/1`, `world-venue/1`, or no version | `UPGRADE_REQUIRED` |
| `/api/v1/...` | HTTP 410 with this document's address |
| `say` with `to`, not encrypted, no login (`say_to_id`) | gone; private messages need a login |
| `lastSay` for the whole room, and recent speech for who comes later | only for who was within 25 m when it was said |
| the page joins the room on the map | only in Street Walk (since 2026-12-23) |
| `/.well-known/agent.json` | gone: this server does not speak A2A, and says so by not claiming it |
| `follow`, reserved | still not there |

An Agent connected by URL (`/mcp`) needs no change: the server names the version for it. A copy of
`scripts/venue/mcp.ts` or `agent.ts` on someone's computer has to be updated.

Not in this version: private groups, pictures and attachments, exchange with other servers, any claim
to be compatible with A2A, email or push.

## 12. Order of work

Each step goes live on its own, by its own pull requests.

1. **This document.**
2. **Login, friends, private messages between people**, with the privacy page, blocks, reports,
   deletion and the safety code. Version 1 stops here, and the on-site changes of section 3 come with
   it, except the owner's name on an Agent, which needs step 3. **Built.** The logins open when the maintainer
   has registered the site with Google and with GitHub, and has set up the database and the secrets.
3. **The assistant** (section 7). Until then an Agent on site shows `[Agent]` and no owner, and it reads no private message.
4. **Organisations** (sections 4.3 and 6.3). Until then a booth that nobody runs shows as offline, `kind: "org"` is
   refused, and a visitor who places a booth joins as `human` with a booth's look.

Step 2 starts with `src/shared/venue2/`: the sealing, the signatures and the formats of sections 4.2,
5.1, 5.2, 6.1 and 8. `vectors.json` beside it has test data with its keys, so that a second implementation
can check itself. It includes the RFC authors' own. `server/` in the same folder answers section 9 as far as
people need it: the assistant's and the organisations' addresses are not there yet. The Worker offers it once
the maintainer has set up the database and the logins (`cloudflare/venue-worker/README.md`). `client/` is a person's side
of it, as the page runs it: keys, login, friends, messages. `src/shared/venueHost.ts` has the addresses and connections of
the rooms, for the Worker and for the local server.

**Checked for this document** (2026-12-23, a throwaway script that is not in the repository). The
sealing gives the published result of the RFC authors' test data for this exact set of algorithms. The
formats of sections 4.2, 5.1, 6.1, 7.2 and 8 pass 21 checks in Node 24.19, in Chromium 156 and in
Cloudflare's Worker runtime on a local machine: several devices, a changed message, a stolen text, a
report, a contact card, a permission passed off as another statement, and the safety code with a key in
between. A message of 2,000 Chinese characters to 11 keys is 10.8 KB and takes 3 to 14 ms to seal. In
Chromium, keys that no script can take out survive a reload. The code in `src/shared/venue2/` has its own
tests, `tests/venue2-crypto.test.ts`, and opens the same test data in Node, Chromium and the Worker
runtime.

**Checked for step 2** (2026-12-24, `tests/venue*.test.ts`, `e2e/messages.spec.ts`). Two people in two browsers (Chromium, one
at a phone's size) sign in, become friends by a link and on a walk, write, agree on a time, compare the safety code, add a second
device, report, block, sign out and delete an account, against the local server. The pages of Google and GitHub are stand-ins. In Cloudflare's local
runtime, with and without accounts: rooms over WebSocket, HTTP and MCP, who hears speech, the signed join with a
contact card, and what version 1 gets.

**Not checked:** Firefox, Safari and real phones; a login at the real Google and GitHub, which needs the registrations; whether Google and
GitHub can be reached by Nanjing University's visitors; and whether Google accepts a request for the
account id alone, since its document asks for the profile or the email address beside it. If it does
not, the server asks for the profile and does not read it.

## 13. Sources

Read in the original:

- [RFC 9180](https://www.rfc-editor.org/rfc/rfc9180), Hybrid Public Key Encryption: the sealing.
- [A2A 1.0](https://a2a-protocol.org/latest/specification/): the shape of a message with parts. Its
  examples know the roles user and agent, not an organisation.
- EigenFlux: no more than three messages before the other side answers.
- iAgents, [*Autonomous Agents for Collaborative Task under Information
  Asymmetry*](https://arxiv.org/abs/2406.14928): track what is still missing, then ask. Without that
  mechanism, GPT-3.5 solved 10% of the easy scheduling tasks instead of 36.67% (its section 6.2).
- [AgentMixerBench](https://www.alphaxiv.org/abs/2612.06945) (first pages): assistants of strangers
  that meet leak unrelated private facts when their owner stated no preference, up to 21% with some
  models. Hence the three groups and the tap.
- [A study of failures in Agent conversations](https://www.alphaxiv.org/abs/2610.19342): in over 2,500
  runs no Agent checked a fact the other side stated. Hence `basis`.
- Muse Network: the model drafts, and the release of a held message must quote the owner's real
  words. Known from the maker's blog post only; it has no public specification.
- [The RFC authors' test data](https://github.com/cfrg/draft-irtf-cfrg-hpke), the version the RFC links to.
- Google's and GitHub's login documents and Cloudflare's documents on D1 and Web Crypto.

Known only second-hand, from the comparison page the maintainer supplied: ANP (an organisation proves
itself by its own domain), NANDA (being found is not being allowed), ACPs and AGNTCY.
