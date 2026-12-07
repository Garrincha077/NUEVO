const ORIGIN = 'https://garrincha077.github.io/NUEVO/api/';
export const IS_VERCEL = process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV);
const PATHS = new Set(['report','radar','history']);

// These existing function paths take precedence over external rewrites in Vercel.
// Resolve them from exactly the same guarded dataset as the dashboard's .json paths.
export async function canonicalPagesResponse(name, res, fetcher = fetch) {
  res.setHeader('Access-Control-Allow-Origin','*');
  res.setHeader('Cache-Control','public, max-age=0, must-revalidate');
  try {
    if (!PATHS.has(name)) throw new Error('Unsupported canonical route');
    const upstream = await fetcher(`${ORIGIN}${name}.json`,{signal:AbortSignal.timeout(10000),redirect:'error'});
    if (upstream.status !== 200 || !upstream.headers.get('Content-Type')?.toLowerCase().includes('application/json')) {
      throw new Error('Canonical snapshot unavailable');
    }
    const body = await upstream.text();
    JSON.parse(body);
    res.setHeader('Content-Type','application/json; charset=utf-8');
    return res.status(200).send(body);
  } catch {
    // Don't silently replace it with a differently dated data vintage.
    return res.status(503).json({error:'Verified GitHub Pages snapshot unavailable',endpoint:`/api/${name}`});
  }
}
