// Minimal ambient types for Node.js built-ins used only by the standalone
// Node runtime (src/server-node.ts) and the local SQLite D1 adapter
// (src/adapters/sqlite-d1.ts), avoiding @types/node conflicts with Workers types.

declare module "node:sqlite" {
  export interface StatementSync {
    all(...params: unknown[]): Record<string, unknown>[];
    get(...params: unknown[]): Record<string, unknown> | undefined;
    run(...params: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint };
  }
  export class DatabaseSync {
    constructor(location: string);
    exec(sql: string): void;
    prepare(sql: string): StatementSync;
    close(): void;
  }
}

declare module "node:fs" {
  export function existsSync(path: string): boolean;
  export function mkdirSync(path: string, opts?: { recursive?: boolean }): void;
  export function readdirSync(path: string): string[];
  export function readFileSync(path: string, encoding: "utf8"): string;
  export function mkdtempSync(prefix: string): string;
  export function rmSync(path: string, opts?: { recursive?: boolean; force?: boolean }): void;
}

declare module "node:path" {
  export function dirname(p: string): string;
  export function join(...paths: string[]): string;
  export function resolve(...paths: string[]): string;
}

declare module "node:http" {
  export interface IncomingMessage {
    method?: string;
    url?: string;
    headers: Record<string, string | string[] | undefined>;
    [Symbol.asyncIterator](): AsyncIterableIterator<Uint8Array>;
  }
  export interface ServerResponse {
    statusCode: number;
    setHeader(name: string, value: string | string[]): void;
    end(chunk?: Uint8Array | string): void;
  }
  export interface Server {
    listen(port: number, host?: string, cb?: () => void): this;
    close(cb?: () => void): this;
  }
  export function createServer(
    listener: (req: IncomingMessage, res: ServerResponse) => void,
  ): Server;
}

declare const process: {
  env: Record<string, string | undefined>;
  cwd(): string;
  exit(code?: number): never;
  on(event: string, listener: (...args: unknown[]) => void): void;
};

declare module "node:tls" {
  export interface PeerCertificate {
    valid_to?: string;
    valid_from?: string;
  }
  export interface TLSSocket {
    getPeerCertificate(): PeerCertificate;
    setTimeout(timeout: number, callback?: () => void): this;
    once(event: string, listener: (...args: unknown[]) => void): this;
    destroy(): this;
  }
  export interface ConnectionOptions {
    host?: string;
    port?: number;
    servername?: string;
    rejectUnauthorized?: boolean;
  }
  export interface TlsServerOptions {
    key: string;
    cert: string;
  }
  export interface TlsServer {
    listen(port: number, host?: string, cb?: () => void): this;
    address(): { port: number } | string | null;
    close(cb?: () => void): this;
  }
  export function connect(options: ConnectionOptions, secureConnectListener?: () => void): TLSSocket;
  export function createServer(options: TlsServerOptions): TlsServer;
}

declare module "node:child_process" {
  export function execFileSync(file: string, args?: string[]): unknown;
}

declare module "node:os" {
  export function tmpdir(): string;
}
