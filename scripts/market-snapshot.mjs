import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { priceTurn } from '../lib/opportunity-data.js';

export const ASSETS = Object.freeze(['SPY','QQQ','GLD','DBC']);
const month = (date, offset = 0) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + offset, 1)).toISOString().slice(0,7);
export const completedMonth = (now = new Date()) => month(now, -1);

export function assembleMarketSnapshot(raw, cutoff, source) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(cutoff)) throw new Error('Invalid completed-market month');
  const prices = Object.fromEntries(ASSETS.map(asset => {
    const row = raw?.[asset]?.chart?.result?.[0];
    const stamps = row?.timestamp;
    const adjusted = row?.indicators?.adjclose?.[0]?.adjclose;
    if (row?.meta?.symbol !== asset || !Array.isArray(stamps) || !Array.isArray(adjusted) ||
        stamps.length < 100 || stamps.length !== adjusted.length || stamps.some(t => !Number.isSafeInteger(t) || t <= 0))
      throw new Error(`${asset}: malformed adjusted-close input`);
    const ym = t => month(new Date(t * 1000));
    // A row at the start of target month can be partial. Require source evidence from a later month.
    if (![...stamps,row.meta.regularMarketTime].some(t => Number.isSafeInteger(t) && t > 0 && ym(t) > cutoff))
      throw new Error(`${asset}: source capture predates end of ${cutoff}`);
    const map = new Map();
    stamps.forEach((stamp, i) => {
      const key = ym(stamp);
      if (key > cutoff) return;
      if (map.has(key)) throw new Error(`${asset}: duplicate completed-month bar ${key}`);
      const v = adjusted[i];
      map.set(key, Number.isFinite(v) && v > 0 ? v : null);
    });
    const date = new Date(`${cutoff}-01T00:00:00Z`);
    for (let offset=-12; offset<=0; offset++) if (map.get(month(date,offset)) == null)
      throw new Error(`${asset}: missing adjusted bar ${month(date,offset)}`);
    const months=Object.freeze([...map.keys()].filter(m=>map.get(m)!==null).sort());
    if (months.length < 100) throw new Error(`${asset}: fewer than 100 adjusted bars`);
    return [asset,Object.freeze({months,values:Object.freeze(months.map(m=>map.get(m))),as_of:cutoff})];
  }));
  const input_sha256=createHash('sha256').update(JSON.stringify({cutoff,prices})).digest('hex');
  return Object.freeze({month:cutoff,source,input_sha256,prices:Object.freeze(prices)});
}

export function snapshotConfirmation(snapshot) {
  const turns=Object.fromEntries(ASSETS.map(a=>[a,priceTurn(snapshot.prices[a])]));
  if (ASSETS.some(a=>!turns[a].available || turns[a].as_of!==snapshot.month)) throw new Error('Incomplete market confirmation');
  const assets_positive=Object.fromEntries(ASSETS.map(a=>[a,turns[a].pass]));
  const positive=Object.values(assets_positive).filter(Boolean).length;
  return {available:4,total:4,positive,score_0_2:positive>=3?2:positive===2?1:0,basis:'completed-month price turn across SPY/QQQ/GLD/DBC',as_of:snapshot.month,source:snapshot.source,input_sha256:snapshot.input_sha256,assets_positive};
}

export async function loadMarketSnapshot(root, {now=new Date(),fetcher=fetch}={}) {
  const cutoff=completedMonth(now);
  const collect=async read=>Object.fromEntries(await Promise.all(ASSETS.map(async a=>[a,await read(a)])));
  let archiveError;
  try {
    const raw=await collect(async a=>JSON.parse(await readFile(join(root,`research/global-money-v2/transfer/latest/raw/${a}-yahoo-monthly.json`),'utf8')));
    return assembleMarketSnapshot(raw,cutoff,'VERIFIED_REPOSITORY_YAHOO_ADJUSTED_CLOSE');
  } catch(e) { archiveError=e.message; }
  try {
    const raw=await collect(async a=>{
      const response=await fetcher(`https://query1.finance.yahoo.com/v8/finance/chart/${a}?range=max&interval=1mo&events=history`,{headers:{'User-Agent':'Mozilla/5.0'},signal:AbortSignal.timeout(15000)});
      if (!response.ok) throw new Error(`Yahoo ${a} HTTP ${response.status}`);
      return response.json();
    });
    return assembleMarketSnapshot(raw,cutoff,'VERIFIED_BUILD_YAHOO_ADJUSTED_CLOSE');
  } catch(e) { throw new Error(`Market snapshot ${cutoff} unavailable; retain last published report. Archive: ${archiveError}; refresh: ${e.message}`); }
}
