import { defaultFetch, type FetchLike } from "../http.ts";

const API = "https://api.github.com/gists";
const REQUEST_TIMEOUT_MS = 30000;

/** A gist call failed. The message names the call and the HTTP status only, never the gist or the token. */
export class GistError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GistError";
  }
}

interface GistFileInfo {
  content?: string;
  truncated?: boolean;
  raw_url?: string;
}

/** One existing gist, read and updated through the API with a token allowed to write gists. */
export class Gist {
  private readonly token: string;
  private readonly id: string;
  private readonly fetchFn: FetchLike;

  constructor(token: string, id: string, fetchFn: FetchLike = defaultFetch) {
    this.token = token;
    this.id = id;
    this.fetchFn = fetchFn;
  }

  /** A request whose failure, whatever its cause, is a GistError naming `what` and never the URL. */
  private async request(what: string, url: string, init: RequestInit = {}): Promise<Response> {
    let response: Response;
    try {
      response = await this.fetchFn(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    } catch (e) {
      throw new GistError(`${what}: ${e instanceof Error ? e.name : "request failed"}`);
    }
    if (!response.ok) throw new GistError(`${what}: HTTP ${response.status}`);
    return response;
  }

  /** The body of a response; one cut short or not JSON is a GistError too. */
  private async read<T>(what: string, response: Response, body: (r: Response) => Promise<T>): Promise<T> {
    try {
      return await body(response);
    } catch (e) {
      throw new GistError(`${what}: ${e instanceof SyntaxError ? "not JSON" : "body unreadable"}`);
    }
  }

  private async call(method: "GET" | "PATCH", body?: string): Promise<unknown> {
    const what = `gist ${method}`;
    const response = await this.request(what, `${API}/${encodeURIComponent(this.id)}`, {
      method,
      headers: {
        Authorization: `Bearer ${this.token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "fixtical",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      ...(body ? { body } : {}),
    });
    return await this.read(what, response, (r) => r.json());
  }

  /** The gist's files by name. */
  async files(): Promise<Map<string, string>> {
    const data = (await this.call("GET")) as { files?: Record<string, GistFileInfo> };
    const files = new Map<string, string>();
    for (const [name, file] of Object.entries(data.files ?? {})) {
      // Large files come truncated; their raw URL serves the whole content.
      if (file.truncated && file.raw_url) {
        const raw = await this.request("gist file", file.raw_url);
        files.set(name, await this.read("gist file", raw, (r) => r.text()));
      } else {
        files.set(name, file.content ?? "");
      }
    }
    return files;
  }

  async update(files: Record<string, string>): Promise<void> {
    const body = Object.fromEntries(Object.entries(files).map(([name, content]) => [name, { content }]));
    await this.call("PATCH", JSON.stringify({ files: body }));
  }
}
