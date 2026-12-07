import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const cfg=JSON.parse(await readFile(new URL('../vercel.json',import.meta.url)));
const canonical='https://garrincha077.github.io/NUEVO/api/';
const mirror='https://gmli-fred-dashboard.vercel.app';
const prod=process.argv.includes('--production');
async function bytes(url) {
  const r=await fetch(url,{headers:{'Cache-Control':'no-cache'},signal:AbortSignal.timeout(15000),redirect:'error'});
  assert.equal(r.status,200,`Unverified response for ${url}`);
  return Buffer.from(await r.arrayBuffer());
}
const coreReport=JSON.parse(await bytes(canonical+'report.json'));
const published=coreReport?.meta?.publication;
assert.match(published?.source_commit || '',/^[a-f0-9]{40}$/,'Canonical commit missing');
if (process.env.GITHUB_SHA) assert.equal(published?.source_commit,process.env.GITHUB_SHA,'Wait for the requested commit on public Pages');
assert.match(published?.market_structure_sha256 || '',/^[a-f0-9]{64}$/,'Unverified market input');
const coreDate=coreReport?.regime?.engine_fact?.money?.available_date;
assert.match(coreDate || '',/^\d{4}-\d{2}-\d{2}$/,'Missing Money Core available date');
const jobs=new Map();
for (const {source,destination} of cfg.rewrites) {
  assert.ok(destination.startsWith(canonical) && new URL(destination).origin===new URL(canonical).origin,'Unexpected origin');
  if (!jobs.has(destination)) jobs.set(destination,bytes(destination));
  const canonicalBytes=await jobs.get(destination);
  if (prod) assert.deepEqual(await bytes(mirror+source),canonicalBytes,`Mirror parity failure: ${source}`);
}
const finalReport=JSON.parse(await bytes(canonical+'report.json'));
assert.equal(finalReport.generated_at,coreReport.generated_at,'Snapshot changed during verification');
console.log(JSON.stringify({status:prod?'PASS_GMLI_PUBLIC_MIRROR_PARITY':'PASS_GMLI_CANONICAL_PREFLIGHT',published,money_available_date:coreDate,generated_at:coreReport.generated_at}));
