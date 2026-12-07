import test from 'node:test';
import assert from 'node:assert/strict';
import { ASSETS, assembleMarketSnapshot, completedMonth, loadMarketSnapshot, snapshotConfirmation } from './market-snapshot.mjs';
import { buildContextHistoryFromInputs } from './context-history-core.mjs';

const cutoff='2026-11';
const stamp=(y,m,d=1)=>Date.UTC(y,m-1,d)/1000;
const fixture=()=>Object.fromEntries(ASSETS.map(a=>[a,{chart:{result:[{
  meta:{symbol:a,regularMarketTime:stamp(2026,12,4)},
  timestamp:Array.from({length:145},(_,i)=>stamp(2014,12+i)),
  indicators:{adjclose:[{adjclose:Array(145).fill(100)}],quote:[{close:Array(145).fill(999)}]}
}]}}]));
const rawAsset = (r,a) => r[a].chart.result[0];
function history(s) {
  const csv='observation_month,available_date,score,effective_score\n2026-10,2026-11-30,50,50';
  const date={available_date:'2026-11-30'};
  return buildContextHistoryFromInputs({regime:{current_research_inference:{funding:date,fiscal:date}},data_health:{items:[{key:'market_structure',available_date:s.month}]}},{funding_csv:csv,fiscal_csv:csv,market_snapshot:s}).market_confirmation;
}
test('UTC month and partial current month excluded, history and report share exact four positives',()=>{
  const r=fixture();
  const a=rawAsset(r,'SPY');a.indicators.adjclose[0].adjclose[143]=150;a.indicators.adjclose[0].adjclose[144]=900;
  const s=assembleMarketSnapshot(r,cutoff,'TEST');
  const actual=snapshotConfirmation(s), h=history(s);
  assert.equal(completedMonth(new Date('2027-01-01T00:00:00Z')),'2026-12');
  assert.equal(s.prices.SPY.values.at(-1),150);
  assert.equal(actual.positive,1);
  assert.equal(actual.score_0_2,0);
  assert.deepEqual(actual.assets_positive,h.rows.at(-1).assets_positive);
  assert.equal(h.input_sha256,actual.input_sha256);
  assert.equal(h.rows.at(-1).month,actual.as_of);
});
test('same-month revision changes digest; rebuilding both stays coherent',()=>{
  const r=fixture();
  const first=assembleMarketSnapshot(r,cutoff,'TEST');
  rawAsset(r,'GLD').indicators.adjclose[0].adjclose[143]=190;
  const next=assembleMarketSnapshot(r,cutoff,'TEST');
  assert.notEqual(first.input_sha256,next.input_sha256);
  assert.equal(snapshotConfirmation(next).positive,history(next).rows.at(-1).positive);
});
test('missing asset, wrong symbol and raw-close-only fail closed',()=>{
  let r=fixture();delete r.SPY;
  assert.throws(()=>assembleMarketSnapshot(r,cutoff,'TEST'),/SPY/);
  r=fixture();rawAsset(r,'QQQ').meta.symbol='SPY';
  assert.throws(()=>assembleMarketSnapshot(r,cutoff,'TEST'),/QQQ/);
  r=fixture();rawAsset(r,'DBC').indicators.adjclose[0].adjclose[143]=null;
  assert.throws(()=>assembleMarketSnapshot(r,cutoff,'TEST'),/missing adjusted bar 2026-11/);
});
test('rejects mismatched months and archive captured before target month completed',()=>{
  const r=fixture();const x=rawAsset(r,'GLD');
  x.timestamp.splice(143,1);x.indicators.adjclose[0].adjclose.splice(143,1);
  assert.throws(()=>assembleMarketSnapshot(r,cutoff,'TEST'),/GLD: missing adjusted bar 2026-11/);
  const old=fixture();const y=rawAsset(old,'GLD');
  y.timestamp[144]=stamp(2026,11,27);y.meta.regularMarketTime=stamp(2026,11,27);
  assert.throws(()=>assembleMarketSnapshot(old,cutoff,'TEST'),/GLD: source capture predates end/);
});
test('source error explicitly preserves last approved publication',async()=>{
  await assert.rejects(loadMarketSnapshot('/definitely-not-an-archive',{now:new Date('2026-12-07'),fetcher:async()=>({ok:false,status:429})}),/retain last published report.*HTTP 429/);
});

import { H41_FRED_URL, parseWednesdayMirror, resolveWednesdayPair } from './h41-wednesday-mirror.mjs';
test('H.4.1 falls back only to the same aligned Wednesday-level series',async()=>{
  const csv=['observation_date,WALCL,WRBWFRBL',...Array.from({length:105},(_,i)=>new Date(Date.UTC(2024,11,4+7*i)).toISOString().slice(0,10)+',6737773,2911233')].join('\n');
  const pair=await resolveWednesdayPair(async()=>{throw new Error('H.4.1 header not found');},async url=>{assert.equal(url,H41_FRED_URL);return csv;});
  assert.equal(pair.reserves.at(-1).value,2911233);
  assert.match(pair.source,/Wednesday levels/);
  assert.throws(()=>parseWednesdayMirror(csv.replace('WRBWFRBL','WRESBAL')),/Unverified/);
  assert.throws(()=>parseWednesdayMirror(csv.replace('2024-12-04','2024-12-05')),/Invalid H.4.1 Wednesday date/);
});
