// The Messages tab: signing in, friends, requests and private messages (docs/venue-protocol-v2.md, 4 to 6 and 8). It is
// a chunk of its own, with src/app/messages.ts and the encryption (src/app/account.ts loads it).
import type { ComponentChildren } from "preact";
import { signal } from "@preact/signals";
import { useEffect, useRef, useState } from "preact/hooks";
import { school } from "@school";
import { accountProviders, setWalkCardOn, walkCardOn } from "../app/account.ts";
import { t } from "../app/i18n.ts";
import {
  back,
  clockWords,
  dayWords,
  deleteAccount,
  finish,
  forgetLeftovers,
  go,
  home,
  intent,
  inviteAddress,
  leftBehind,
  mine,
  nextUtcDay,
  problemWords,
  sendTo,
  signIn,
  signOut,
  stage,
  useChanges,
  view,
  type FullDevice,
  type View,
} from "../app/messages.ts";
import { connectSocialVenue, inRoom, myIdentity, sidebarOpen } from "../app/social.ts";
import { venueName } from "../app/venue.ts";
import { inviteHash } from "../shared/venue2/card.ts";
import { MAX_REQUEST_CHARS, MAX_TEXT_CHARS, charCount, type Content, type Reader } from "../shared/venue2/message.ts";
import { MAX_NAME_CHARS, cleanName } from "../shared/venue2/names.ts";
import type { Friend, FriendRequest, Messenger, MyCard, MyDevice } from "../shared/venue2/client/messenger.ts";
import { proposalState, type Item, type MessageItem } from "../shared/venue2/client/thread.ts";
import { LIMITS } from "../shared/venue2/limits.ts";
import type { ProviderId } from "../shared/venue2/server/login.ts";
import { Icon } from "./common.tsx";
import { UnreadBadge } from "./UnreadBadge.tsx";
import { copyText } from "./copy.ts";
import { useAction } from "./useAction.ts";
import "./messages.css";

export { arrive, askFriend, restart, walkContact } from "../app/messages.ts";

const PROVIDERS: Record<string, string> = { google: "Google", github: "GitHub" };

function Problem({ text }: { text: string }) {
  return text ? (
    <p class="msg-problem" role="alert">
      {text}
    </p>
  ) : null;
}

function Page({ title, children, side }: { title: ComponentChildren; children: ComponentChildren; side?: ComponentChildren }) {
  return (
    <>
      <div class="msg-head">
        <button type="button" class="soc-btn soc-btn-sm soc-btn-ghost" onClick={back} aria-label={t("social.actions.backToList")}>
          <Icon name="back" size={15} />
        </button>
        <h3 class="msg-title" tabIndex={-1}>{title}</h3>
        {side}
      </div>
      {children}
    </>
  );
}

export function Messages() {
  const s = stage.value;
  const v = view();
  const before = useRef(v);
  useEffect(() => {
    if (before.current === v) return;
    before.current = v;
    // The button that led here is gone, and the focus with it: who goes by keyboard or listens goes on from the title.
    if (document.activeElement === document.body) document.querySelector<HTMLElement>("#social-sidebar .msg-title")?.focus({ preventScroll: true });
  }, [v]);
  if (v.at === "privacy") return <Privacy />;
  switch (s.at) {
    case "loading":
    case "finishing":
      return <p class="social-empty" role="status">{t(s.at === "loading" ? "account.loading" : "account.login.finishing")}</p>;
    case "unsupported":
      return <p class="social-empty">{t(`account.unsupported.${s.why}`)}</p>;
    case "out":
      return <Login problem={s.problem ?? ""} />;
    case "name":
      return <NameAgain code={s.code} name={s.name} problem={s.problem} />;
    case "devices":
      return <TooManyDevices code={s.code} name={s.name} devices={s.devices} />;
    case "again":
      return (
        <div class="msg-card">
          <Problem text={s.problem} />
          <button type="button" class="soc-btn soc-btn-primary" onClick={() => void finish(s.code, { name: s.name })}>
            {t("account.tryAgain")}
          </button>
        </div>
      );
    case "in":
      return <SignedIn view={v} />;
  }
}

// ---- Signing in ------------------------------------------------------------------------------------------------------

/** The name to begin with: the one on the walk, when it is one of the visitor's own choice that may be used. */
function firstName(): string {
  const chosen = myIdentity.peek()?.name ?? venueName.peek();
  const clean = cleanName(chosen);
  return "name" in clean && clean.name !== "Visitor" && clean.name !== t("venue.visitor") ? clean.name : "";
}

function NameField({ value, onInput }: { value: string; onInput: (name: string) => void }) {
  const clean = value.trim() ? cleanName(value) : null;
  return (
    <label class="msg-field">
      <span class="studio-label">{t("account.login.name")}</span>
      <input class="soc-input" id="account-name" maxLength={60} autocomplete="nickname" value={value} onInput={(e) => onInput(e.currentTarget.value)} />
      {clean && "problem" in clean && <span class="msg-problem">{t(`account.name.${clean.problem}`, { max: MAX_NAME_CHARS })}</span>}
    </label>
  );
}

const usable = (name: string) => "name" in cleanName(name);

function Login({ problem }: { problem: string }) {
  const [name, setName] = useState(firstName);
  const [oldEnough, setOldEnough] = useState(false);
  const { busy, problem: failed, run } = useAction("login");
  const providers = accountProviders.value;
  const wants = intent.value;
  return (
    <div class="msg-card" id="account-login">
      <h3 class="msg-title" tabIndex={-1}>{t("account.login.title")}</h3>
      <Problem text={failed || problem} />
      {wants.card && <p class="msg-note is-strong">{wants.name ? t("account.login.toAsk", { name: wants.name }) : t("account.login.toAnswer")}</p>}
      <p class="msg-note">{t("account.login.lead")}</p>
      {!providers?.length ? (
        <p class="msg-note is-strong" role="status">{t(providers === undefined ? "account.connecting" : providers === null ? "account.login.noAnswer" : "account.login.none")}</p>
      ) : (
        <>
          <NameField value={name} onInput={setName} />
          <label class="msg-tick">
            <input type="checkbox" id="account-age" checked={oldEnough} onChange={(e) => setOldEnough(e.currentTarget.checked)} />
            <span>{t("account.login.age")}</span>
          </label>
          {providers.filter((p) => p in PROVIDERS).map((p) => (
            <button
              key={p}
              type="button"
              class="soc-btn soc-btn-primary"
              data-provider={p}
              disabled={busy || !oldEnough || !usable(name)}
              onClick={() => run(() => signIn(p as ProviderId, name.trim()))}
            >
              {t("account.login.with", { provider: PROVIDERS[p]! })}
            </button>
          ))}
          <p class="msg-note">{t("account.login.reads")}</p>
        </>
      )}
      <button type="button" class="msg-link" id="account-privacy" onClick={() => go({ at: "privacy" })}>
        {t("account.privacy.title")}
      </button>
      {leftBehind.value && (
        <div class="msg-strip">
          <p class="msg-note">{t("account.login.leftBehind")}</p>
          <button type="button" class="soc-btn soc-btn-sm" onClick={() => void forgetLeftovers()}>
            {t("account.login.forget")}
          </button>
        </div>
      )}
    </div>
  );
}

function NameAgain({ code, name, problem }: { code: string; name: string; problem: string }) {
  const [next, setNext] = useState(name);
  return (
    <form
      class="msg-card"
      onSubmit={(e) => {
        e.preventDefault();
        if (usable(next)) void finish(code, { name: next.trim() });
      }}
    >
      <Problem text={problem} />
      <NameField value={next} onInput={setNext} />
      <button type="submit" class="soc-btn soc-btn-primary" disabled={!usable(next) || next.trim() === name}>
        {t("account.login.goOn")}
      </button>
    </form>
  );
}

function TooManyDevices({ code, name, devices }: { code: string; name: string; devices: FullDevice[] }) {
  return (
    <div class="msg-card">
      <h3 class="msg-title">{t("account.login.devicesTitle", { count: devices.length })}</h3>
      <p class="msg-note">{t("account.login.devicesText")}</p>
      {devices.map((d) => (
        <div key={d.id} class="msg-row">
          <DeviceName label={d.label} addedAt={d.addedAt} />
          <button type="button" class="soc-btn soc-btn-sm" onClick={() => void finish(code, { name, replace: d.id })}>
            {t("account.login.replace")}
          </button>
        </div>
      ))}
    </div>
  );
}

function DeviceName({ label, addedAt, here }: { label: string; addedAt: number; here?: boolean }) {
  return (
    <span class="msg-row-text">
      <strong>{label || t("account.device.unnamed")}</strong>
      <span class="msg-note">{here ? t("account.device.here", { time: clockWords(addedAt) }) : t("account.device.since", { time: clockWords(addedAt) })}</span>
    </span>
  );
}

/** What is kept, why, for how long and who sees it: 8.2 of the protocol, beside the login. */
function Privacy() {
  const kept = ["account", "devices", "friends", "cards", "requests", "messages", "counters", "reports", "marks", "walk"] as const;
  const gaps = ["envelope", "keys", "device", "person", "copy"] as const;
  return (
    <Page title={t("account.privacy.title")}>
      <div class="msg-text" id="account-privacy-page">
        <p>{t("account.privacy.lead")}</p>
        <h4>{t("account.privacy.keptTitle")}</h4>
        <dl>
          {kept.map((k) => (
            <div key={k}>
              <dt>{t(`account.privacy.kept.${k}`)}</dt>
              <dd>{t(`account.privacy.until.${k}`)}</dd>
            </div>
          ))}
        </dl>
        <h4>{t("account.privacy.whyTitle")}</h4>
        <p>{t("account.privacy.why")}</p>
        <h4>{t("account.privacy.whoTitle")}</h4>
        <p>{t("account.privacy.who")}</p>
        <h4>{t("account.privacy.gapsTitle")}</h4>
        <ul>
          {gaps.map((k) => (
            <li key={k}>{t(`account.privacy.gaps.${k}`)}</li>
          ))}
        </ul>
        <h4>{t("account.privacy.rightsTitle")}</h4>
        <p>{t("account.privacy.rights")}</p>
      </div>
    </Page>
  );
}

// ---- Signed in -------------------------------------------------------------------------------------------------------

function SignedIn({ view: v }: { view: View }) {
  const m = mine();
  if (!m) return null;
  switch (v.at) {
    case "chat":
      return <Chat key={v.party} m={m} party={v.party} />;
    case "code":
      return <SafetyCode m={m} party={v.party} />;
    case "report":
      return <Report m={m} party={v.party} />;
    case "ask":
      return <Ask key={typeof v.card === "string" ? v.card : v.card.id} m={m} card={v.card} name={v.name} />;
    case "badLink":
      return (
        <Page title={t("account.ask.titleLink")}>
          <p class="msg-problem" role="alert">{t("account.ask.badLink")}</p>
        </Page>
      );
    case "invite":
      return <Invite m={m} />;
    case "account":
      return <Account m={m} />;
    default:
      return <Home m={m} />;
  }
}

function Home({ m }: { m: Messenger }) {
  useChanges();
  const friends = [...m.friends].sort((a, b) => lastAt(m, b.party) - lastAt(m, a.party) || a.name.localeCompare(b.name));
  const others = m.correspondents().filter((p) => !m.friends.some((f) => f.party === p));
  return (
    <>
      <div class="msg-head">
        <h3 class="msg-title" tabIndex={-1}>{m.me?.name ?? ""}</h3>
        {m.connection !== "on" && !m.me?.suspended && <span class="msg-note" role="status">{t("account.connecting")}</span>}
        <button type="button" class="soc-btn soc-btn-sm" id="account-open" onClick={() => go({ at: "account" })}>
          <Icon name="settings" size={14} />
          <span>{t("account.mine.title")}</span>
        </button>
      </div>
      {m.me?.suspended && <Problem text={t("account.mine.suspended")} />}
      {m.newDevices().map((d) => (
        <NewDevice key={d.id} m={m} device={d} />
      ))}
      {!m.confirmed && <p class="msg-strip msg-note">{t("account.device.unconfirmedHere")}</p>}
      {m.requests.map((r) => (
        <Request key={r.id} m={m} request={r} />
      ))}
      {friends.map((f) => (
        <FriendRow key={f.party} m={m} friend={f} />
      ))}
      {others.map((party) => (
        <button key={party} type="button" class="social-list-card" onClick={() => go({ at: "chat", party })}>
          <div class="social-card-top">
            <span class="social-card-name">{m.nameOf(party)}</span>
            <span class="msg-note">{t("account.friend.gone")}</span>
          </div>
        </button>
      ))}
      {m.loaded && friends.length === 0 && m.requests.length === 0 && <p class="social-empty">{t("account.friend.none")}</p>}
      <button type="button" class="soc-btn" id="account-invite" onClick={() => go({ at: "invite" })}>
        <Icon name="plus" size={14} />
        <span>{t("account.invite.title")}</span>
      </button>
    </>
  );
}

function lastMessage(m: Messenger, party: string): MessageItem | undefined {
  return m.conversation(party).findLast((i): i is MessageItem => i.kind === "message");
}

function lastAt(m: Messenger, party: string): number {
  return lastMessage(m, party)?.at ?? 0;
}

function FriendRow({ m, friend }: { m: Messenger; friend: Friend }) {
  useChanges();
  const last = lastMessage(m, friend.party);
  return (
    <button type="button" class="social-list-card" data-friend={friend.name} onClick={() => go({ at: "chat", party: friend.party })}>
      <div class="social-card-top">
        <div class="social-card-author">
          <PresenceDot friend={friend} />
          <span class="social-card-name" title={friend.name}>{friend.name}</span>
        </div>
        <UnreadBadge count={m.unread(friend.party)} inline />
        {last && <span class="msg-note">{clockWords(last.at, !today(last.at))}</span>}
      </div>
      {friend.blocked ? <p class="social-card-bio">{t("account.friend.blocked")}</p> : last && <p class="social-card-bio">{summary(last)}</p>}
    </button>
  );
}

function today(at: number): boolean {
  return new Date(at).toDateString() === new Date().toDateString();
}

function PresenceDot({ friend }: { friend: Friend }) {
  const here = friend.state !== "offline";
  return <span class={`soc-presence-dot${here ? " is-human-online" : ""}`} role="img" aria-label={t(here ? "account.friend.here" : "account.friend.offline")} title={t(here ? "account.friend.here" : "account.friend.offline")} />;
}

/** A message in one line. */
function summary(i: MessageItem): string {
  const c = i.content;
  if (!c) return t(`account.chat.unread.${i.unread ?? "damaged"}`);
  if (c.kind === "text") return c.text;
  if (c.kind === "propose") return t("account.chat.proposed", { what: c.what });
  if (c.kind === "done") return c.text ?? t("account.chat.done");
  return t(`account.chat.${c.kind}`);
}

function NewDevice({ m, device }: { m: Messenger; device: MyDevice }) {
  useChanges();
  const { busy, problem, run } = useAction("device");
  return (
    <div class="msg-strip is-warning" data-new-device={device.id}>
      <p class="msg-note is-strong">{t("account.device.isNew", { device: device.label || t("account.device.unnamed"), time: clockWords(device.addedAt) })}</p>
      <Problem text={problem} />
      <div class="entity-actions">
        {m.confirmed && (
          <button type="button" class="soc-btn soc-btn-sm soc-btn-primary" disabled={busy} onClick={() => run(() => m.confirmDevice(device.id))}>
            {t("account.device.isMine")}
          </button>
        )}
        <button type="button" class="soc-btn soc-btn-sm" disabled={busy} onClick={() => run(() => m.removeDevice(device.id))}>
          {t("account.device.notMine")}
        </button>
      </div>
    </div>
  );
}

function Request({ m, request }: { m: Messenger; request: FriendRequest }) {
  useChanges();
  const { busy, problem, run } = useAction("answer");
  return (
    <div class="msg-strip is-request" data-request={request.name}>
      <p class="msg-note is-strong">{t("account.request.from", { name: request.name })}</p>
      <p class="social-post-text">{request.text ?? t("account.request.unread")}</p>
      <Problem text={problem} />
      <div class="entity-actions">
        <button type="button" class="soc-btn soc-btn-sm soc-btn-primary" disabled={busy} onClick={() => run(() => m.accept(request.id))}>
          {t("account.request.accept")}
        </button>
        <button type="button" class="soc-btn soc-btn-sm" disabled={busy} onClick={() => run(() => m.decline(request.id))}>
          {t("account.request.decline")}
        </button>
        <button type="button" class="soc-btn soc-btn-sm soc-btn-ghost" disabled={busy} onClick={() => run(() => m.block(request.party))}>
          {t("account.request.block")}
        </button>
      </div>
    </div>
  );
}

function Ask({ m, card, name }: { m: Messenger; card: string | Reader; name?: string }) {
  useChanges();
  const [text, setText] = useState("");
  const [sent, setSent] = useState(false);
  const { busy, problem, run } = useAction("ask");
  const title = name ? t("account.ask.title", { name }) : t("account.ask.titleLink");
  if (sent) {
    return (
      <Page title={title}>
        <p class="msg-text" role="status">{t("account.ask.sent")}</p>
        <button type="button" class="soc-btn" onClick={home}>{t("social.actions.backToList")}</button>
      </Page>
    );
  }
  return (
    <Page title={title}>
      <form
        class="msg-card"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            await m.requestFriend(card, text.trim());
            setSent(true);
          });
        }}
      >
        <label class="msg-field">
          <span class="studio-label">{t("account.ask.text")}</span>
          <input class="soc-input" id="account-ask-text" value={text} onInput={(e) => setText(e.currentTarget.value)} placeholder={t("account.ask.placeholder")} />
          <span class={`msg-note${charCount(text) > MAX_REQUEST_CHARS ? " is-over" : ""}`}>{t("account.count", { count: charCount(text), max: MAX_REQUEST_CHARS })}</span>
        </label>
        <p class="msg-note">{t("account.ask.note", { name: m.me?.name ?? "" })}</p>
        <Problem text={problem} />
        <button type="submit" class="soc-btn soc-btn-primary" disabled={busy || charCount(text) > MAX_REQUEST_CHARS}>
          {t("account.ask.send")}
        </button>
      </form>
    </Page>
  );
}

function Invite({ m }: { m: Messenger }) {
  useChanges();
  const [address, setAddress] = useState("");
  const [copied, setCopied] = useState(false);
  const { busy, problem, run } = useAction();
  return (
    <Page title={t("account.invite.title")}>
      <div class="msg-card">
        <p class="msg-note">{t("account.invite.text")}</p>
        <Problem text={problem} />
        {address ? (
          <>
            <input class="soc-input" id="account-invite-link" readOnly value={address} aria-label={t("account.invite.link")} onFocus={(e) => e.currentTarget.select()} />
            <button type="button" class="soc-btn soc-btn-primary" onClick={() => copyText(address, () => setCopied(true))}>
              {t(copied ? "agentConnect.copied" : "account.invite.copy")}
            </button>
          </>
        ) : (
          <button
            type="button"
            class="soc-btn soc-btn-primary"
            id="account-invite-make"
            disabled={busy}
            onClick={() => run(async () => setAddress(inviteAddress(inviteHash(await m.makeCard("link")))))}
          >
            {t("account.invite.make")}
          </button>
        )}
      </div>
      <Links m={m} />
    </Page>
  );
}

function Links({ m }: { m: Messenger }) {
  useChanges();
  const { busy, problem, run } = useAction();
  const links = (m.me?.cards ?? []).filter((c): c is MyCard => c.kind === "link");
  if (links.length === 0) return null;
  return (
    <section class="msg-card">
      <h4 class="entity-section-title">{t("account.invite.open")}</h4>
      <Problem text={problem} />
      {links.map((c) => (
        <div key={c.id} class="msg-row">
          <span class="msg-row-text">{t("account.invite.until", { made: clockWords(c.createdAt), time: clockWords(c.expiresAt) })}</span>
          <button type="button" class="soc-btn soc-btn-sm" disabled={busy} onClick={() => run(() => m.cancelCard(c.id))}>
            {t("account.invite.cancel")}
          </button>
        </div>
      ))}
    </section>
  );
}

// ---- A conversation --------------------------------------------------------------------------------------------------

function Chat({ m, party }: { m: Messenger; party: string }) {
  useChanges();
  const friend = m.friends.find((f) => f.party === party);
  const name = m.nameOf(party);
  const items = m.conversation(party);
  const [menu, setMenu] = useState(false);
  const [instead, setInstead] = useState<MessageItem | null>(null);
  const [planning, setPlanning] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const action = useAction("send");
  const last = `${items.length}|${items.at(-1)?.id}`;
  const open = sidebarOpen.value;
  const canWrite = !!friend && !friend.blocked && !m.me?.suspended;

  useEffect(() => void m.look(party).catch(() => {}), [party]);
  useEffect(() => {
    const read = () => {
      if (open && !document.hidden) void m.markRead(party);
    };
    read();
    document.addEventListener("visibilitychange", read);
    return () => document.removeEventListener("visibilitychange", read);
  }, [party, last, open]);
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [last]);

  const answer = (kind: "accept" | "decline", proposal: string) => action.run((over) => sendTo(party, { kind, proposal }, over));

  return (
    <Page
      title={
        <>
          {friend && <PresenceDot friend={friend} />}
          <span class="msg-title-name">{name}</span>
        </>
      }
      side={
        <button type="button" class="soc-btn soc-btn-sm soc-btn-ghost" id="chat-menu" aria-expanded={menu} aria-label={t("account.chat.more")} title={t("account.chat.more")} onClick={() => setMenu(!menu)}>
          <Icon name="more" size={16} />
        </button>
      }
    >
      {menu && <ChatMenu m={m} party={party} friend={friend} done={() => setMenu(false)} />}
      <div ref={list} class="msg-list" id="chat-list" aria-live="polite">
        {items.length === 0 && <p class="social-empty">{t("account.chat.empty", { name })}</p>}
        {items.map((i, n) => (
          <Line
            key={i.id}
            m={m}
            party={party}
            name={name}
            item={i}
            items={items}
            day={n === 0 || new Date(items[n - 1]!.at).toDateString() !== new Date(i.at).toDateString()}
            answer={canWrite && !m.held(party) ? answer : undefined}
            another={(p) => {
              setInstead(p);
              setPlanning(true);
            }}
          />
        ))}
      </div>
      <Problem text={action.problem} />
      {friend?.blocked && <p class="msg-note">{t("account.friend.blocked")}</p>}
      {!friend && m.loaded && <p class="msg-note">{t("account.friend.goneText", { name })}</p>}
      {canWrite && m.held(party) && (
        <div class="msg-strip is-warning" id="chat-held">
          <p class="msg-note is-strong">{t("account.code.changed", { name })}</p>
          <div class="entity-actions">
            <button type="button" class="soc-btn soc-btn-sm soc-btn-primary" onClick={() => go({ at: "code", party })}>
              {t("account.code.compareAgain")}
            </button>
            <button type="button" class="soc-btn soc-btn-sm" onClick={() => void m.goOn(party)}>
              {t("account.code.goOn")}
            </button>
          </div>
        </div>
      )}
      {canWrite && !m.held(party) && planning && (
        <Plan
          key={instead?.id ?? ""}
          instead={instead}
          close={() => {
            setPlanning(false);
            setInstead(null);
          }}
          send={(content, kept) => sendTo(party, content, kept)}
        />
      )}
      {canWrite && !m.held(party) && !planning && <Composer party={party} plan={() => setPlanning(true)} />}
    </Page>
  );
}

/** What was typed and not sent, for each person: it survives a look at another view. */
const drafts = signal<Readonly<Record<string, string>>>({});

function Composer({ party, plan }: { party: string; plan: () => void }) {
  const text = drafts.value[party] ?? "";
  const [problem, setProblem] = useState("");
  const over = charCount(text) > MAX_TEXT_CHARS;
  const write = (value: string) => void (drafts.value = { ...drafts.peek(), [party]: value });
  const submit = () => {
    const said = text.trim();
    if (!said || over) return;
    // The field is free at once for the next words.
    write("");
    setProblem("");
    let kept = false;
    sendTo(party, { kind: "text", text: said }, () => (kept = true)).catch((error: unknown) => {
      // A message that was kept stands in the conversation, and says there that it was not sent.
      if (kept) return;
      write([said, drafts.peek()[party]].filter(Boolean).join("\n"));
      setProblem(problemWords(error, "send"));
    });
  };
  return (
    <form
      class="msg-composer"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <Problem text={problem} />
      <textarea
        class="soc-textarea"
        id="chat-text"
        rows={2}
        enterkeyhint="send"
        value={text}
        placeholder={t("social.inbox.placeholder")}
        onInput={(e) => write(e.currentTarget.value)}
        onKeyDown={(e) => {
          // Enter also ends a word in Chinese or Japanese input: that Enter sends nothing. In Safari only its number, 229, says so.
          if (e.key !== "Enter" || e.shiftKey || e.isComposing || e.keyCode === 229) return;
          e.preventDefault();
          submit();
        }}
      />
      <div class="msg-row">
        <button type="button" class="soc-btn soc-btn-sm" id="chat-plan" onClick={plan}>
          <Icon name="clock" size={14} />
          <span>{t("account.plan.title")}</span>
        </button>
        {charCount(text) > MAX_TEXT_CHARS - 200 && <span class={`msg-note${over ? " is-over" : ""}`}>{t("account.count", { count: charCount(text), max: MAX_TEXT_CHARS })}</span>}
        <button type="submit" class="soc-btn soc-btn-sm soc-btn-primary" disabled={!text.trim() || over}>
          {t("social.actions.send")}
        </button>
      </div>
    </form>
  );
}

/** The value of a date-and-time field for a moment, in this device's time zone. */
function fieldTime(at: number): string {
  const d = new Date(at - new Date(at).getTimezoneOffset() * 60_000);
  return d.toISOString().slice(0, 16);
}

interface PlanProps {
  /** The suggestion that this one replaces. */
  instead: MessageItem | null;
  close(): void;
  send(content: Content, kept: () => void): Promise<void>;
}

function Plan({ instead, close, send }: PlanProps) {
  const before = instead?.content?.kind === "propose" ? instead.content : null;
  const [what, setWhat] = useState(before?.what ?? "");
  const [when, setWhen] = useState(before ? fieldTime(before.start) : "");
  const [where, setWhere] = useState(before?.place?.label ?? "");
  const { busy, problem, run } = useAction("send");
  const start = new Date(when).getTime();
  const past = Number.isFinite(start) && start < Date.now();
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    form.current?.scrollIntoView({ block: "nearest" });
    form.current?.querySelector("h4")?.focus({ preventScroll: true });
  }, []);
  return (
    <form
      ref={form}
      class="msg-composer"
      id="chat-plan-form"
      onSubmit={(e) => {
        e.preventDefault();
        const place = where.trim();
        run(() =>
          send(
            {
              kind: "propose",
              what: what.trim(),
              start,
              ...(place ? { place: { world: before?.place && before.place.label === place ? before.place.world : school.id, label: place } } : {}),
              ...(instead ? { replaces: instead.hash } : {}),
            },
            close,
          ),
        );
      }}
    >
      <h4 class="entity-section-title" tabIndex={-1}>{t(instead ? "account.plan.another" : "account.plan.title")}</h4>
      <label class="msg-field">
        <span class="studio-label">{t("account.plan.what")}</span>
        <input class="soc-input" name="what" maxLength={200} value={what} placeholder={t("account.plan.whatPlaceholder")} onInput={(e) => setWhat(e.currentTarget.value)} />
      </label>
      <label class="msg-field">
        <span class="studio-label">{t("account.plan.when")}</span>
        <input class="soc-input" name="when" type="datetime-local" value={when} onInput={(e) => setWhen(e.currentTarget.value)} />
        {past && <span class="msg-problem">{t("account.plan.past")}</span>}
      </label>
      <label class="msg-field">
        <span class="studio-label">{t("account.plan.where")}</span>
        <input class="soc-input" name="where" maxLength={120} value={where} onInput={(e) => setWhere(e.currentTarget.value)} />
      </label>
      <Problem text={problem} />
      <div class="entity-actions">
        <button type="submit" class="soc-btn soc-btn-sm soc-btn-primary" disabled={busy || !what.trim() || !Number.isFinite(start) || past}>
          {t("account.plan.send")}
        </button>
        <button type="button" class="soc-btn soc-btn-sm" onClick={close}>
          {t("social.actions.cancelPlacement")}
        </button>
      </div>
    </form>
  );
}

interface LineProps {
  m: Messenger;
  party: string;
  name: string;
  item: Item;
  items: Item[];
  day: boolean;
  answer?: (kind: "accept" | "decline", proposal: string) => void;
  another: (proposal: MessageItem) => void;
}

function Line({ m, party, name, item, items, day, answer, another }: LineProps) {
  useChanges();
  const date = day && <p class="msg-day">{dayWords(item.at)}</p>;
  if (item.kind === "devices") {
    return (
      <>
        {date}
        <p class="msg-notice">{t("account.chat.newDevice", { name, time: clockWords(item.at) })}</p>
      </>
    );
  }
  const c = item.content;
  let body: ComponentChildren;
  if (!c) body = <p class="msg-note">{t(`account.chat.unread.${item.unread ?? "damaged"}`)}</p>;
  else if (c.kind === "propose") body = <Proposal name={name} item={item} items={items} answer={answer} another={another} />;
  else if (c.kind === "accept" || c.kind === "decline") {
    const about = items.find((i): i is MessageItem => i.kind === "message" && i.hash === c.proposal);
    const what = about?.content?.kind === "propose" ? about.content.what : t("account.chat.aPlan");
    body = <p>{t(`account.chat.${c.kind}To`, { what })}</p>;
  } else body = <p class="msg-words">{c.kind === "done" ? (c.text ?? t("account.chat.done")) : c.text}</p>;
  return (
    <>
      {date}
      <div class={`thread-msg${item.mine ? " is-mine" : ""}${item.state === "failed" ? " is-failed" : ""}`} data-mine={item.mine}>
        {body}
        <div class="thread-msg-meta">
          <span>{clockWords(item.at, false)}</span>
          {item.mine && <span class="thread-msg-note">{t(`account.chat.state.${item.state ?? "sent"}`)}</span>}
        </div>
        {item.state === "failed" && (
          <>
            <p class="msg-problem">{t(`account.errors.${item.why ?? "OFFLINE"}`)}</p>
            <div class="entity-actions">
              <button type="button" class="soc-btn soc-btn-sm" onClick={() => void m.sendAgain(party, item.id).catch(() => {})}>
                {t("account.tryAgain")}
              </button>
              <button type="button" class="soc-btn soc-btn-sm soc-btn-ghost" onClick={() => void m.discard(party, item.id)}>
                {t("account.chat.discard")}
              </button>
            </div>
          </>
        )}
      </div>
    </>
  );
}

function Proposal({ name, item, items, answer, another }: { name: string; item: MessageItem; items: Item[]; answer?: LineProps["answer"]; another: LineProps["another"] }) {
  const c = item.content;
  if (c?.kind !== "propose") return null;
  const state = proposalState(items, item);
  const sent = item.seq !== undefined;
  return (
    <div class="msg-plan" data-plan={state}>
      <strong class="msg-words">{c.what}</strong>
      <span>{c.end ? t("account.plan.range", { start: clockWords(c.start), end: clockWords(c.end) }) : clockWords(c.start)}</span>
      {c.place && <span class="msg-words">{c.place.label}</span>}
      <span class="msg-plan-state">{state === "waiting" ? (item.mine ? t("account.plan.waitingFor", { name }) : t("account.plan.waitingYou")) : t(`account.plan.${state}`)}</span>
      {answer && sent && (state === "waiting" || state === "agreed") && (
        <div class="entity-actions">
          {state === "waiting" && !item.mine && (
            <button type="button" class="soc-btn soc-btn-sm soc-btn-primary" onClick={() => answer("accept", item.hash)}>
              {t("account.request.accept")}
            </button>
          )}
          <button type="button" class="soc-btn soc-btn-sm" onClick={() => answer("decline", item.hash)}>
            {t(state === "agreed" || item.mine ? "account.plan.callOff" : "account.request.decline")}
          </button>
          <button type="button" class="soc-btn soc-btn-sm" onClick={() => another(item)}>
            {t("account.plan.anotherButton")}
          </button>
        </div>
      )}
    </div>
  );
}

function ChatMenu({ m, party, friend, done }: { m: Messenger; party: string; friend?: Friend; done: () => void }) {
  useChanges();
  const { busy, problem, run } = useAction();
  const [ending, setEnding] = useState(false);
  const blocked = m.me?.blocks.some((b) => b.party === party) ?? false;
  return (
    <div class="msg-strip" id="chat-menu-items">
      <Problem text={problem} />
      <div class="entity-actions">
        {friend && (
          <button type="button" class="soc-btn soc-btn-sm" onClick={() => go({ at: "code", party })}>
            {t("account.code.title")}
          </button>
        )}
        <button type="button" class="soc-btn soc-btn-sm" onClick={() => go({ at: "report", party })}>
          {t("account.report.title")}
        </button>
        <button
          type="button"
          class="soc-btn soc-btn-sm"
          disabled={busy}
          onClick={() =>
            run(async () => {
              await (blocked ? m.unblock(party) : m.block(party));
              done();
            })
          }
        >
          {t(blocked ? "account.friend.unblock" : "account.request.block")}
        </button>
        {friend && (
          <button
            type="button"
            class={`soc-btn soc-btn-sm${ending ? " is-danger" : ""}`}
            disabled={busy}
            onClick={() => {
              if (!ending) return setEnding(true);
              run(async () => {
                await m.unfriend(party);
                done();
              });
            }}
          >
            {t(ending ? "account.friend.removeSure" : "account.friend.remove")}
          </button>
        )}
      </div>
      <p class="msg-note">{t("account.friend.blockNote")}</p>
    </div>
  );
}

// ---- Safety ----------------------------------------------------------------------------------------------------------

function SafetyCode({ m, party }: { m: Messenger; party: string }) {
  useChanges();
  const [code, setCode] = useState<string[]>([]);
  const { busy, problem, run } = useAction("code");
  const name = m.nameOf(party);
  const keys = (m.me?.devices ?? []).filter((d) => d.endedAt === undefined).map((d) => d.id).join();
  useEffect(() => run(async () => setCode(await m.safetyCode(party))), [party, keys]);
  return (
    <Page title={t("account.code.title")}>
      <div class="msg-card">
        <p class="msg-note">{t("account.code.text", { name })}</p>
        <Problem text={problem} />
        {(!m.confirmed || m.newDevices().length > 0) && <p class="msg-problem">{t("account.code.unconfirmed")}</p>}
        {code.length > 0 && (
          <div class="msg-digits" id="safety-code">
            {code.map((group, i) => (
              <span key={i}>{group}</span>
            ))}
          </div>
        )}
        {m.isCompared(party, code) && !m.held(party) ? (
          <p class="msg-note is-strong">{t("account.code.compared", { name })}</p>
        ) : (
          <button
            type="button"
            class="soc-btn soc-btn-primary"
            disabled={code.length === 0 || busy}
            onClick={() =>
              run(async () => {
                try {
                  await m.compare(party, code);
                  back();
                } catch (error) {
                  setCode(await m.safetyCode(party));
                  throw error;
                }
              })
            }
          >
            {t("account.code.same")}
          </button>
        )}
        <p class="msg-note">{t("account.code.different")}</p>
      </div>
    </Page>
  );
}

function Report({ m, party }: { m: Messenger; party: string }) {
  useChanges();
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [reason, setReason] = useState("");
  const [result, setResult] = useState<"sent" | "unverified" | null>(null);
  const { busy, problem, run } = useAction("report");
  const theirs = m
    .conversation(party)
    .filter((i): i is MessageItem => i.kind === "message" && !i.mine && !!i.messageKey)
    .slice(-100)
    .reverse();
  if (result) {
    return (
      <Page title={t("account.report.title")}>
        <p class="msg-text" role="status">{t(`account.report.${result}`)}</p>
      </Page>
    );
  }
  const toggle = (id: string) => {
    const next = new Set(chosen);
    if (!next.delete(id)) next.add(id);
    setChosen(next);
  };
  return (
    <Page title={t("account.report.title")}>
      <form
        class="msg-card"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => setResult((await m.report(party, reason.trim(), [...chosen])) ? "sent" : "unverified"));
        }}
      >
        <p class="msg-note">{t("account.report.text", { name: m.nameOf(party), max: LIMITS.messagesPerReport })}</p>
        {theirs.length === 0 && <p class="social-empty">{t("account.report.none")}</p>}
        <div class="msg-choices">
          {theirs.map((i) => (
            <label key={i.id} class="msg-tick">
              <input type="checkbox" checked={chosen.has(i.id)} disabled={!chosen.has(i.id) && chosen.size >= LIMITS.messagesPerReport} onChange={() => toggle(i.id)} />
              <span class="msg-words">{summary(i)}</span>
            </label>
          ))}
        </div>
        <label class="msg-field">
          <span class="studio-label">{t("account.report.reason")}</span>
          <textarea class="soc-textarea" rows={2} maxLength={LIMITS.reasonChars} value={reason} onInput={(e) => setReason(e.currentTarget.value)} />
        </label>
        <Problem text={problem} />
        <button type="submit" class="soc-btn soc-btn-primary" disabled={busy || chosen.size === 0 || !reason.trim()}>
          {t("account.report.send")}
        </button>
      </form>
    </Page>
  );
}

// ---- My account ------------------------------------------------------------------------------------------------------

function Account({ m }: { m: Messenger }) {
  useChanges();
  const me = m.me;
  const [name, setName] = useState(me?.name ?? "");
  const naming = useAction();
  const devices = useAction("device");
  const blocks = useAction();
  const ending = useAction();
  const [sure, setSure] = useState<"out" | "delete" | null>(null);
  if (!me) return <Page title={t("account.mine.title")}>{null}</Page>;
  const now = me.devices.filter((d) => d.endedAt === undefined);
  return (
    <Page title={t("account.mine.title")}>
      <form
        class="msg-card"
        onSubmit={(e) => {
          e.preventDefault();
          naming.run(() => m.rename(name.trim()));
        }}
      >
        {me.suspended ? <Problem text={t("account.mine.suspended")} /> : <NameField value={name} onInput={setName} />}
        <Problem text={naming.problem} />
        {!me.suspended && name.trim() !== me.name && (
          <button type="submit" class="soc-btn soc-btn-sm soc-btn-primary" disabled={naming.busy || !usable(name)}>
            {t("account.mine.save")}
          </button>
        )}
        <p class="msg-note">{t("account.mine.since", { provider: PROVIDERS[me.provider] ?? me.provider, time: clockWords(me.createdAt) })}</p>
        <p class="msg-note">{t("account.mine.today", { messages: me.today.messages, requests: me.today.requests, maxMessages: LIMITS.messagesPerDay, maxRequests: LIMITS.requestsPerDay })}</p>
      </form>

      {!me.suspended && (
        <label class="msg-card msg-tick">
          <input
            type="checkbox"
            id="account-walk-card"
            checked={walkCardOn.value}
            onChange={(e) => {
              setWalkCardOn(e.currentTarget.checked);
              if (inRoom.peek()) connectSocialVenue();
            }}
          />
          <span>{t("account.mine.walkCard")}</span>
        </label>
      )}

      <section class="msg-card" id="account-devices">
        <h4 class="entity-section-title">{t("account.device.title", { count: now.length, max: LIMITS.devices })}</h4>
        <Problem text={devices.problem} />
        {now.map((d) => (
          <div key={d.id} class="msg-row">
            <DeviceName label={d.label} addedAt={d.addedAt} here={d.id === m.deviceId} />
            {d.id !== m.deviceId && (
              <button type="button" class="soc-btn soc-btn-sm" disabled={devices.busy} onClick={() => devices.run(() => m.removeDevice(d.id))}>
                {t("account.device.remove")}
              </button>
            )}
          </div>
        ))}
      </section>

      {!me.suspended && <Links m={m} />}

      {!me.suspended && me.blocks.length > 0 && (
        <section class="msg-card">
          <h4 class="entity-section-title">{t("account.mine.blocks")}</h4>
          <Problem text={blocks.problem} />
          {me.blocks.map((b) => (
            <div key={b.party} class="msg-row">
              <span class="msg-row-text">{b.name}</span>
              <button type="button" class="soc-btn soc-btn-sm" disabled={blocks.busy} onClick={() => blocks.run(() => m.unblock(b.party))}>
                {t("account.friend.unblock")}
              </button>
            </div>
          ))}
        </section>
      )}

      <section class="msg-card">
        <button type="button" class="msg-link" onClick={() => go({ at: "privacy" })}>
          {t("account.privacy.title")}
        </button>
        <Problem text={ending.problem} />
        <button type="button" class="soc-btn soc-btn-sm" id="account-copy" disabled={ending.busy} onClick={() => ending.run(async () => saveFile(await m.copy()))}>
          {t("account.mine.copy")}
        </button>
        {sure === "out" ? (
          <div class="msg-strip is-warning">
            <p class="msg-note is-strong">{t("account.mine.outText")}</p>
            <Sure busy={ending.busy} yes={t("account.mine.out")} onYes={() => ending.run(signOut)} onNo={() => setSure(null)} />
          </div>
        ) : (
          <button type="button" class="soc-btn soc-btn-sm" id="account-out" onClick={() => setSure("out")}>
            {t("account.mine.out")}
          </button>
        )}
        {sure === "delete" ? (
          <div class="msg-strip is-warning" id="account-delete-text">
            <p class="msg-note is-strong">{t("account.mine.deleteText", { provider: PROVIDERS[me.provider] ?? me.provider, until: clockWords(nextUtcDay()) })}</p>
            <Sure busy={ending.busy} yes={t("account.mine.deleteYes")} onYes={() => ending.run(deleteAccount)} onNo={() => setSure(null)} />
          </div>
        ) : (
          <button type="button" class="soc-btn soc-btn-sm is-danger" id="account-delete" onClick={() => setSure("delete")}>
            {t("account.mine.delete")}
          </button>
        )}
      </section>
    </Page>
  );
}

function Sure({ busy, yes, onYes, onNo }: { busy: boolean; yes: string; onYes: () => void; onNo: () => void }) {
  return (
    <div class="entity-actions">
      <button type="button" class="soc-btn soc-btn-sm is-danger" data-sure disabled={busy} onClick={onYes}>
        {yes}
      </button>
      <button type="button" class="soc-btn soc-btn-sm" onClick={onNo}>
        {t("social.actions.cancelPlacement")}
      </button>
    </div>
  );
}

/** Gives the visitor a file of their own record. */
function saveFile(record: unknown): void {
  const url = URL.createObjectURL(new Blob([JSON.stringify(record, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "campus-world-account.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
