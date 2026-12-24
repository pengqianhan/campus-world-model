// The numbers of docs/venue-protocol-v2.md, section 10, that the server keeps to and the page tells.

const DAY = 24 * 60 * 60_000;

export const LIMITS = {
  devices: 5,
  messagesPerDay: 500,
  requestsPerDay: 20,
  reportsPerDay: 10,
  messagesPerReport: 20,
  reasonChars: 500,
  labelChars: 40,
  liveCards: 50,
  loginsPerMinute: 12,
  /**
   * Signed requests of an account: so many at once, and the store of them fills up again at so many a day. Like the
   * logins it is counted in memory, so the count starts again when the host has slept: it slows a flood and is no quota.
   */
  callsAtOnce: 1000,
  callsPerDay: 10_000,
  /** Live connections of one device. */
  connections: 10,
  /** How long the server keeps a sealed message, a request, and a key that ended. The one place that says so. */
  keepMs: 7 * DAY,
  walkCardMs: DAY,
  linkCardMs: 7 * DAY,
  reportKeepMs: 30 * DAY,
  page: 100,
} as const;
