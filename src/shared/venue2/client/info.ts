// What a Venue server says about itself. The page asks this before it loads anything else of accounts.

export interface ServerInfo {
  protocol: string;
  /** The providers a visitor can sign in with. None: this server has no accounts. */
  accounts: string[];
}

/** Null when it does not answer as a Venue server. */
export async function serverInfo(server: string, fetcher: typeof fetch = (input, init) => fetch(input, init)): Promise<ServerInfo | null> {
  try {
    const said = (await (await fetcher(`${new URL(server).origin}/health`, { credentials: "omit" })).json()) as Record<string, unknown>;
    if (typeof said?.protocol !== "string") return null;
    return { protocol: said.protocol, accounts: Array.isArray(said.accounts) ? said.accounts.filter((a) => typeof a === "string") : [] };
  } catch {
    return null;
  }
}
