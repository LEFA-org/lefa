import { tokenUser } from '@api/lib/tokens';

export const json = (body: unknown, status = 200) => Response.json(body, { status });
export const problem = (status: number, message: string) => json({ error: message }, status);

export async function authed(req: Request): Promise<string | Response> {
  return (await tokenUser(req)) ?? problem(401, 'Missing or invalid token. Create one in Lefa → Settings → Connections.');
}
