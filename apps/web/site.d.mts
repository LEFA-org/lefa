export const SITE_HEADER: 'x-lefa-site';
export function siteOfHost(host: string | null | undefined, betaUrl: string | null | undefined): 'main' | 'beta';
export function withSiteCache(res: Response, site: 'main' | 'beta', servicePhase: string | undefined): Response;
