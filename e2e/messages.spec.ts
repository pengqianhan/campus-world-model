// Friends and private messages in the browser, against a Venue server of this test's own: signing in, a friend by an
// invitation link and one met on a walk, and what the page says when the server has no accounts or is of another version.
// Google's and GitHub's pages are stand-ins (tests/venue2-client.ts); the server's side of the login is the real one.
import { type Browser, type BrowserContext, type Locator, type Page, expect, test } from "@playwright/test";
import { openLocalDb } from "../scripts/venue/db.ts";
import { createVenueServer } from "../scripts/venue/server.ts";
import type { Db } from "../src/shared/venue2/server/db.ts";
import { APPS, Providers } from "../tests/venue2-client.ts";
import { holdRoomNotice, open, shot } from "./helpers.ts";

const PREVIEW = "light=day&time=preview&date=2026-03-20&t=15:00";
const DESKTOP = { viewport: { width: 1100, height: 720 } };
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

class People {
  readonly url: string;
  private readonly browser: Browser;
  private readonly providers: Providers;
  readonly db: Db;
  readonly contexts: BrowserContext[] = [];

  constructor(browser: Browser, url: string, providers: Providers, db: Db) {
    this.db = db;
    this.browser = browser;
    this.url = url;
    this.providers = providers;
  }

  /** A browser of somebody whose number at GitHub is `subject`. */
  async page(subject: string, options: typeof DESKTOP | typeof PHONE): Promise<Page> {
    const context = await this.browser.newContext(options);
    this.contexts.push(context);
    await context.addInitScript((url) => {
      if (location.origin.startsWith("http")) localStorage.setItem("campus-venue:url", url);
    }, this.url);
    // The visitor says yes at GitHub's page, which sends them back to the server.
    await context.route("https://github.com/login/oauth/authorize**", (route) =>
      route.fulfill({ contentType: "text/html", body: `<script>location.replace(${JSON.stringify(this.providers.approve(route.request().url(), subject))})</script>` }),
    );
    return context.newPage();
  }
}

/** Runs with a server that has accounts, for pages at `baseURL`. */
async function withAccounts(browser: Browser, baseURL: string, run: (people: People) => Promise<void>): Promise<void> {
  const providers = new Providers();
  providers.now = () => Date.now();
  const db = openLocalDb();
  const login = { secret: "a secret for the tests, 32 characters or more", apps: { github: APPS.github }, sites: [new URL(baseURL).origin] };
  const server = createVenueServer({ host: "127.0.0.1", port: 0, accounts: { db, login, fetch: providers.fetch } });
  const { url } = await server.listen();
  const people = new People(browser, url, providers, db);
  try {
    await run(people);
  } finally {
    for (const context of people.contexts) await context.close();
    await server.close();
    db.close();
  }
}

const panel = (page: Page): Locator => page.locator("#social-sidebar");
async function openMessages(page: Page): Promise<void> {
  if (!(await panel(page).isVisible())) await page.locator("#social-toggle").click();
  await panel(page).locator('[data-tab="messages"]').click();
}
async function signIn(page: Page, name: string): Promise<void> {
  const login = page.locator("#account-login");
  await login.locator("#account-name").fill(name);
  const go = login.locator('[data-provider="github"]');
  await expect(go).toBeDisabled();
  await login.locator("#account-age").check();
  await go.click();
  // The list, or the request that an invitation asked for. The login is also gone while the page is at GitHub.
  // Who signs in from a walk leaves it, comes back and has it built anew: on CI's software drawing over 30 s.
  await expect(page.locator("#account-open, #account-ask-text").first()).toBeVisible({ timeout: 120_000 });
}
async function write(page: Page, text: string): Promise<void> {
  await page.locator("#chat-text").fill(text);
  await page.locator("#chat-text").press("Enter");
}
const line = (page: Page, text: string): Locator => page.locator("#chat-list .thread-msg", { hasText: text });
async function offerPlan(page: Page, what: string): Promise<void> {
  await page.locator("#chat-plan").click();
  const plan = page.locator("#chat-plan-form");
  await plan.locator('[name="what"]').fill(what);
  await plan.locator('[name="when"]').fill("2030-05-06T14:30");
  await plan.locator('button[type="submit"]').click();
  await expect(page.locator("#chat-list [data-plan]", { hasText: what })).toBeVisible();
}
/** Nothing of the panel hangs over its edge. */
async function expectNoOverflow(page: Page): Promise<void> {
  const body = await panel(page).locator(".social-body").evaluate((el) => [el.scrollWidth, el.clientWidth]);
  expect(body[0]).toBeLessThanOrEqual(body[1]!);
}

test("two people sign in, become friends by a link, write, agree on a time, and compare the safety code", async ({ browser, baseURL }) => {
  test.slow();
  await withAccounts(browser, baseURL!, async (people) => {
    const alex = await people.page("1001", DESKTOP);
    const kiri = await people.page("1002", PHONE);

    await open(alex, `?${PREVIEW}`);
    await openMessages(alex);
    await expect(alex.locator("#account-login")).toBeVisible();
    await shot(alex, "messages-login");
    await signIn(alex, "Alex");
    await expect(panel(alex)).toContainText("No friends yet");
    // The code that ended the login is gone from the address.
    expect(new URL(alex.url()).hash).toBe("");
    await alex.locator("#account-invite").click();
    await alex.locator("#account-invite-make").click();
    const link = await alex.locator("#account-invite-link").inputValue();
    expect(link).toMatch(/#add=/);
    await shot(alex, "messages-invite");

    // The invitation waits through the login of who opens it, on a phone and in Chinese.
    await kiri.goto(link.replace("#", `?lang=zh&${PREVIEW}#`));
    await expect(kiri.locator("#account-login")).toContainText("邀请链接");
    expect(kiri.url()).not.toContain("#add");
    await kiri.locator("#account-login").scrollIntoViewIfNeeded();
    await shot(kiri, "messages-login-phone");
    await signIn(kiri, "Kiri 小林");
    await kiri.locator("#account-ask-text").fill("我们在图书馆见过");
    await expectNoOverflow(kiri);
    await kiri.getByRole("button", { name: "发送申请" }).click();
    await expect(panel(kiri)).toContainText("已发送");

    // The request is there without a reload, and counts on the Social button.
    await expect(alex.locator("#social-toggle .soc-unread")).toHaveText("1");
    await openMessages(alex);
    await alex.locator(".msg-head button").first().click();
    const request = alex.locator('[data-request="Kiri 小林"]');
    await expect(request).toContainText("我们在图书馆见过");
    await shot(alex, "messages-request");
    await request.getByRole("button", { name: "Accept" }).click();
    await alex.locator('[data-friend="Kiri 小林"]').click();
    await expect(alex.locator("#chat-list")).toContainText("Only you and Kiri 小林 can read");
    await write(alex, "Kia ora! <b>Library</b> tomorrow?");
    await expect(line(alex, "Library")).toContainText("Sent");

    // Kiri's list has the friend and what is unread; opening the talk makes it read.
    await kiri.getByRole("button", { name: "返回" }).last().click();
    const friend = kiri.locator('[data-friend="Alex"]');
    await expect(friend.locator(".soc-unread")).toHaveText("1");
    await shot(kiri, "messages-list-phone");
    await friend.click();
    await expect(line(kiri, "<b>Library</b> tomorrow?")).toBeVisible();
    await expect(kiri.locator(".social-tab .soc-unread")).toHaveCount(0);
    await write(kiri, "好的，几点？");
    await expect(line(alex, "好的，几点？")).toHaveAttribute("data-mine", "false");

    // A time that both say yes to.
    await alex.locator("#chat-plan").click();
    const plan = alex.locator("#chat-plan-form");
    await plan.locator('[name="what"]').fill("Study together");
    await plan.locator('[name="when"]').fill("2030-05-06T14:30");
    await plan.locator('[name="where"]').fill("General Library, level 2");
    await plan.locator('button[type="submit"]').click();
    await expect(alex.locator('[data-plan="waiting"]')).toContainText("Waiting for Kiri 小林");
    const offer = kiri.locator('[data-plan="waiting"]');
    await expect(offer).toContainText("General Library, level 2");
    await shot(kiri, "messages-plan-phone");
    await offer.getByRole("button", { name: "接受" }).click();
    await expect(kiri.locator('[data-plan="agreed"]')).toBeVisible();
    await expect(alex.locator('[data-plan="agreed"]')).toContainText("Agreed");
    await expectNoOverflow(kiri);
    await shot(alex, "messages-chat");

    // The whole form can be reached on a phone, by a finger and not only by a script.
    await kiri.locator("#chat-plan").click();
    // The page itself brings the form into view, which works in a box that no finger can scroll too.
    await panel(kiri).locator(".social-body").evaluate((el) => (el.scrollTop = 0));
    await kiri.locator("#chat-plan-form h4").hover();
    await kiri.mouse.wheel(0, 2000);
    const bottom = async (part: Locator) => part.evaluate((el) => el.getBoundingClientRect().bottom);
    await expect
      .poll(async () => (await bottom(kiri.locator('#chat-plan-form button[type="submit"]'))) <= (await bottom(panel(kiri).locator(".social-body"))))
      .toBe(true);
    await shot(kiri, "messages-plan-form-phone");
    await kiri.locator("#chat-plan-form").getByRole("button", { name: "取消" }).click();

    // The same 60 digits on both sides.
    const digits = async (page: Page): Promise<string> => {
      await page.locator("#chat-menu").click();
      await page.locator("#chat-menu-items button").first().click();
      await expect(page.locator("#safety-code span")).toHaveCount(12);
      return page.locator("#safety-code").innerText();
    };
    const [hers, his] = [await digits(kiri), await digits(alex)];
    expect(hers.replace(/\D/g, "")).toHaveLength(60);
    expect(hers).toBe(his);
    await shot(kiri, "messages-code-phone");

    // All of it is still there after a reload, with nobody signing in again.
    await alex.reload();
    await openMessages(alex);
    await alex.locator('[data-friend="Kiri 小林"]').click();
    await expect(line(alex, "好的，几点？")).toBeVisible();
    await expect(alex.locator('[data-plan="agreed"]')).toBeVisible();

    // What the page says about it, and the way out.
    await alex.locator(".msg-head button").first().click();
    await alex.locator("#account-open").click();
    await expect(alex.locator("#account-devices")).toContainText("This device");
    await shot(alex, "messages-account");
    await alex.locator("#account-delete").click();
    await expect(alex.locator("#account-delete-text")).toContainText("makes no new account here until");
    await alex.locator("#account-delete-text [data-sure]").click();
    await expect(alex.locator("#account-login")).toContainText("Your account is deleted");
    await alex.locator("#account-privacy").click();
    await expect(alex.locator("#account-privacy-page")).toContainText("Your network address");
    await shot(alex, "messages-privacy");
    // Kiri has the messages, and can write no more.
    await kiri.getByRole("button", { name: "返回" }).last().click();
    await expect(line(kiri, "tomorrow?")).toBeVisible();
    await expect(kiri.locator("#chat-text")).toHaveCount(0);
  });
});

test("a second device, a safety code that no longer holds, a report, a block, and signing out", async ({ browser, baseURL }) => {
  test.slow();
  await withAccounts(browser, baseURL!, async (people) => {
    const alex = await people.page("3001", DESKTOP);
    const kiri = await people.page("3002", DESKTOP);
    for (const [page, name] of [[alex, "Alex"], [kiri, "Kiri"]] as const) {
      await open(page, `?${PREVIEW}`);
      await openMessages(page);
      await signIn(page, name);
    }
    const invite = async (): Promise<string> => {
      await alex.locator("#account-invite").click();
      await alex.locator("#account-invite-make").click();
      const link = await alex.locator("#account-invite-link").inputValue();
      await alex.locator(".msg-head button").first().click();
      return link;
    };
    await kiri.goto(await invite());
    await kiri.locator("#account-ask-text").fill("Hi");
    await kiri.getByRole("button", { name: "Send the request" }).click();
    await expect(panel(kiri)).toContainText("You see them in your list when they accept");
    // Another link in the same tab is another request, and one that was cut off says so.
    await kiri.evaluate((hash) => (location.hash = hash), new URL(await invite()).hash);
    await expect(kiri.locator("#account-ask-text")).toHaveValue("");
    await kiri.evaluate(() => (location.hash = "#add=a_short"));
    await expect(panel(kiri).getByRole("alert")).toContainText("This invitation link is not complete");
    await alex.locator('[data-request="Kiri"]').getByRole("button", { name: "Accept" }).click();
    await alex.locator('[data-friend="Kiri"]').click();
    await alex.locator("#chat-menu").click();
    await alex.getByRole("button", { name: "Safety code" }).click();
    await alex.getByRole("button", { name: "They are the same" }).click();
    await write(alex, "Before the phone");
    await expect(line(alex, "Before the phone")).toContainText("Sent");

    // Words that could not even be sealed come back to the field, before what was typed since.
    await alex.evaluate(() => {
      const real = crypto.subtle.encrypt.bind(crypto.subtle);
      let calls = 0;
      crypto.subtle.encrypt = async (...a: Parameters<typeof real>) => {
        // Slow, as on an old phone: the second message is written before the first is sealed.
        if (calls < 5) await new Promise((resolve) => setTimeout(resolve, 400));
        if (calls++ === 0) throw new Error("no");
        return real(...a);
      };
    });
    await write(alex, "Come back");
    await alex.locator("#chat-text").fill("and more");
    await expect(alex.locator("#chat-text")).toHaveValue("Come back\nand more");
    await expect(panel(alex).getByRole("alert")).toBeVisible();
    // Two messages one right after the other both go out. An Enter that ends a word in Safari's Chinese input sends nothing.
    await alex.locator("#chat-text").fill("你好");
    await alex.locator("#chat-text").evaluate((el) => el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", keyCode: 229, bubbles: true, cancelable: true })));
    await expect(alex.locator("#chat-text")).toHaveValue("你好");
    await write(alex, "First thing");
    await write(alex, "Second thing");
    for (const text of ["First thing", "Second thing"]) await expect(line(alex, text)).toContainText("Sent");
    await expect(line(alex, "你好")).toHaveCount(0);

    // Without a connection the message stays, says why, and goes out at the next try.
    await alex.route("**/api/v2/messages", (route) => route.abort());
    await write(alex, "Can you hear me?");
    await expect(line(alex, "Can you hear me?")).toContainText("The server did not answer");
    await kiri.getByRole("button", { name: "Back" }).last().click();
    await kiri.locator('[data-friend="Alex"]').click();
    await write(kiri, "Yes?");
    // What arrives above it is read, since it is on the screen.
    await expect(line(alex, "Yes?")).toBeVisible();
    await expect(alex.locator("#social-toggle .soc-unread")).toHaveCount(0);
    await alex.unroute("**/api/v2/messages");
    await alex.getByRole("button", { name: "Try again" }).click();
    await expect(line(alex, "Can you hear me?")).toContainText("Sent");
    await expect(panel(alex)).not.toContainText("The server did not answer");

    // "Another time" is about the suggestion whose button it was.
    await offerPlan(alex, "Coffee");
    await offerPlan(alex, "Exam revision");
    for (const what of ["Coffee", "Exam revision"]) {
      await alex.locator("#chat-list [data-plan]", { hasText: what }).getByRole("button", { name: "Another time" }).click();
      await expect(alex.locator('#chat-plan-form [name="what"]')).toHaveValue(what);
    }
    await alex.locator("#chat-plan-form").getByRole("button", { name: "Cancel" }).click();

    // Kiri's phone waits for a yes on the first device, and Alex's page for one before it sends on.
    const phone = await people.page("3002", PHONE);
    await open(phone, `?${PREVIEW}`);
    await openMessages(phone);
    await signIn(phone, "Kiri");
    await expect(panel(phone)).toContainText("This device is new.");
    await shot(phone, "messages-new-device-phone");
    await kiri.getByRole("button", { name: "Back" }).last().click();
    await expect(panel(kiri)).toContainText("New device on your account");
    await shot(kiri, "messages-new-device");
    await kiri.getByRole("button", { name: "Yes, it is mine" }).click();
    await expect(panel(kiri)).not.toContainText("New device on your account");
    await expect(panel(phone)).not.toContainText("This device is new.");
    await expect(alex.locator("#chat-held")).toContainText("Nothing is sent until you decide");
    await expect(alex.locator("#chat-text")).toHaveCount(0);
    await expect(alex.locator("#chat-list")).toContainText("Kiri's devices changed");
    await shot(alex, "messages-held");
    await alex.getByRole("button", { name: "Send without comparing" }).click();
    await write(alex, "Something rude");
    await phone.locator('[data-friend="Alex"]').click();
    await expect(line(phone, "Something rude")).toBeVisible();
    // What came before the phone was there is not on it.
    await expect(line(phone, "Before the phone")).toHaveCount(0);

    await kiri.locator('[data-friend="Alex"]').click();
    await kiri.locator("#chat-menu").click();
    await kiri.getByRole("button", { name: "Report" }).click();
    const report = panel(kiri).locator("form");
    await expect(report.getByRole("button", { name: "Send the report" })).toBeDisabled();
    await report.locator("label", { hasText: "Something rude" }).locator("input").check();
    await report.locator("textarea").fill("Rude words");
    await shot(kiri, "messages-report");
    await report.getByRole("button", { name: "Send the report" }).click();
    await expect(panel(kiri)).toContainText("The messages were checked");
    await kiri.getByRole("button", { name: "Back" }).last().click();
    await kiri.locator("#chat-menu").click();
    await kiri.getByRole("button", { name: "Block", exact: true }).click();
    await expect(panel(kiri)).toContainText("You blocked this person.");
    // Alex is not told: the message looks sent, and never arrives, also when Kiri takes the block back.
    await write(alex, "Are you there?");
    await expect(line(alex, "Are you there?")).toContainText("Sent");
    await kiri.locator("#chat-menu").click();
    await kiri.getByRole("button", { name: "Unblock", exact: true }).click();
    await expect(panel(kiri)).not.toContainText("You blocked this person.");
    await write(alex, "Sorry about that");
    await expect(line(kiri, "Sorry about that")).toBeVisible();
    await expect(line(kiri, "Are you there?")).toHaveCount(0);

    await phone.getByRole("button", { name: "Back" }).last().click();
    await phone.locator("#account-open").click();
    await expectNoOverflow(phone);
    await phone.locator("#account-out").click();
    await phone.locator("[data-sure]").click();
    await expect(phone.locator("#account-login")).toContainText("the messages in this browser are deleted");
    await phone.reload();
    await openMessages(phone);
    await expect(phone.locator("#account-login")).toBeVisible();
    await expect(panel(phone)).not.toContainText("Messages from an earlier login");

    // Who is suspended can still sign out, and is told no other reason.
    await people.db.batch([{ sql: "INSERT INTO suspended (provider, sub_hash, at) SELECT provider, sub_hash, 1 FROM accounts WHERE name = 'Alex'", params: [] }]);
    await alex.reload();
    await openMessages(alex);
    await expect(panel(alex)).toContainText("suspended this account");
    await expect(panel(alex)).not.toContainText("Connecting");
    await alex.locator("#account-open").click();
    await expect(alex.locator("#account-name")).toHaveCount(0);
    await shot(alex, "messages-suspended");
    await alex.locator("#account-out").click();
    await alex.locator("[data-sure]").click();
    await expect(alex.locator("#account-login")).toContainText("the messages in this browser are deleted");
  });
});

test("a walker who is signed in can be asked to be friends, and one who is not sees that they can sign in for it", async ({ browser, baseURL }) => {
  test.slow();
  await withAccounts(browser, baseURL!, async (people) => {
    const alex = await people.page("2001", DESKTOP);
    const kiri = await people.page("2002", DESKTOP);
    // Both maps are drawn before anybody walks: a walk draws all the time, and in software it holds up the other page.
    await open(alex, `?${PREVIEW}`);
    await open(kiri, `?${PREVIEW}`);
    await openMessages(alex);
    await signIn(alex, "Alex");
    await expect(panel(alex)).toContainText("No friends yet");
    await alex.locator("#view-mode-walk").click();
    await expect(alex.locator("#identity-capsule .capsule-live-dot")).toBeVisible();

    await kiri.locator("#view-mode-walk").click();
    await expect(kiri.locator("#walk-loader")).toHaveCount(0, { timeout: 60_000 });
    const walker = panel(kiri).locator(".social-list-card", { hasText: "Visitor" });
    await walker.click();

    // What is said aloud near them is in the card, and the feed says how many hear.
    await alex.locator('[data-tab="feed"]').click();
    await expect(alex.locator("#social-post-reach")).toContainText("1 nearby can hear you");
    await panel(alex).locator(".social-composer textarea").fill("Anyone for coffee?");
    await panel(alex).locator(".social-composer-submit").click();
    await expect(kiri.locator("#entity-aloud")).toContainText("Anyone for coffee?");
    await expect(kiri.locator(".entity-reply-form")).toHaveCount(0);
    await shot(kiri, "messages-walker-card");

    // The card waits through the login; Alex's page knows only now who asks.
    await kiri.locator("#entity-add-friend").click();
    await expect(kiri.locator("#account-login")).toContainText("Sign in to ask");
    await signIn(kiri, "Kiri");
    await kiri.locator("#account-ask-text").fill("We just met at the Clock Tower");
    await kiri.getByRole("button", { name: "Send the request" }).click();
    await expect(panel(kiri)).toContainText("You see them in your list when they accept");
    // Until the yes, a walker's account name is not shown to who asks.
    await expect(panel(kiri)).not.toContainText("Alex");
    await alex.locator('[data-tab="messages"]').click();
    await alex.locator('[data-request="Kiri"]').getByRole("button", { name: "Accept" }).click();
    await kiri.getByRole("button", { name: "Back" }).last().click();
    await expect(kiri.locator('[data-friend="Alex"]')).toBeVisible();
  });
});

test("the page says what is wrong when the room is of version 1, and offers no messages without accounts", async ({ page }) => {
  await holdRoomNotice(page);
  await page.addInitScript(() => {
    if (location.origin.startsWith("http")) localStorage.setItem("campus-venue:url", "https://venue.example");
  });
  // What the Worker of version 1 answers: its /health names no protocol of version 2, and it does not know the join.
  await page.route("https://venue.example/health", (route) => route.fulfill({ json: { ok: true, protocol: "world-venue/1", rooms: {} }, headers: { "Access-Control-Allow-Origin": "*" } }));
  let joins = 0;
  await page.routeWebSocket(/venue\.example\/ws/, (ws) => {
    ws.onMessage(() => {
      joins++;
      ws.send(JSON.stringify({ type: "error", code: "INVALID_MESSAGE", message: "Unsupported protocol." }));
    });
  });
  await open(page, `?${PREVIEW}`);
  if (!(await panel(page).isVisible())) await page.locator("#social-toggle").click();
  await expect(panel(page).locator(".social-tab")).toHaveCount(2);
  await page.locator("#view-mode-walk").click();
  await expect(page.locator("#social-room-problem")).toContainText("different versions");
  await expect(page.locator("#walk-loader")).toHaveCount(0, { timeout: 60_000 });
  await expect(page.locator("#room-notice")).toContainText("different versions");
  // The walk goes on alone, and the page does not ask again and again.
  await expect(page.locator("#walker-panel")).toBeVisible();
  await page.waitForTimeout(3000);
  expect(joins).toBe(1);
  await expect(panel(page).locator(".social-tab")).toHaveCount(2);
  await shot(page, "messages-version-problem");
});
