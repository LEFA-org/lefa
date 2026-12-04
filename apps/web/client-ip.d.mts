export function clientIp(socketAddr: string | null | undefined, headers: { get(name: string): string | null }): string;
export function withClientIp(socketAddr: string | null | undefined, headers: Headers): Headers;
