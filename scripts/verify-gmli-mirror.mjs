import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
const cfg=JSON.parse(await readFile(new URL('../vercel.json',import.meta.url)));
const canonical='https://garrincha077.github.io/NUEVO/api/';
const mirror='https://gmli-fred-dashboard.vercel.app';
const prod=process.argv.includes('--production');
const staged=process.argv.includes('--candidate') ? process.env.GMLI_CANDIDATE_URL : null;
if (process.argv.includes('--candidate')) assert.match(staged || '',/^https:\/\/gmli-fred-dashboard-[a-z0-9-]+\.vercel\.app\/?$/,'Unexpected candidate deployment URL');
const checkedOrigin=prod ? mirror : staged;
const entry=checkedOrigin && new URL(checkedOrigin).origin;
const aliases=['report','radar','history'].map(name=>({source:`/api/${name}`,destination:`${canonical}${name}.json`}));
function candidateBytes(url) {
  assert.ok(process.env.VERCEL_TOKEN,'Vercel CLI authentication missing');
  return execFileSync('vercel',['curl',url,'--token',process.env.VERCEL_TOKEN,'--','--fail','--silent','--show-error','--max-time','15'],{stdio:['ignore','pipe','ignore'],timeout:20000,maxBuffer:16*1024*1024});
}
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
for (const {source,destination} of [...cfg.rewrites,...aliases]) {
  assert.ok(destination.startsWith(canonical) && new URL(destination).origin===new URL(canonical).origin,'Unexpected origin');
  if (!jobs.has(destination)) jobs.set(destination,bytes(destination));
  const canonicalBytes=await jobs.get(destination);
  if (entry) assert.deepEqual(staged ? candidateBytes(entry+source) : await bytes(entry+source),canonicalBytes,`Mirror parity failure: ${source}`);
}
if (entry) {
  const html=(staged ? candidateBytes(entry+'/') : await bytes(entry+'/')).toString('utf8');
  assert.match(html,/Money Core:.*podaci dostupni/,'Wrong dashboard index');
  for (const raw of ['report','radar','history']) assert.ok(html.includes(`./api/${raw}.json`),'Wrong dashboard API base path');
}
const finalReport=JSON.parse(await bytes(canonical+'report.json'));
assert.equal(finalReport.generated_at,coreReport.generated_at,'Snapshot changed during verification');
console.log(JSON.stringify({status:prod?'PASS_GMLI_PUBLIC_MIRROR_PARITY':staged?'PASS_GMLI_CANDIDATE_PARITY':'PASS_GMLI_CANONICAL_PREFLIGHT',published,money_available_date:coreDate,generated_at:coreReport.generated_at}));
