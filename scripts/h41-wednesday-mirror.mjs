// FRED mirrors Board H.4.1 Wednesday-level series in USD millions:
// RESPPA_N.WW -> WALCL; RESH4R_N.WW -> WRBWFRBL (not weekly-average WRESBAL).
export const H41_FRED_URL='https://fred.stlouisfed.org/graph/fredgraph.csv?id=WALCL,WRBWFRBL';

export function parseWednesdayMirror(csv) {
  const [header,...lines]=csv.trim().split(/\r?\n/);
  if (!/^(?:observation_date|DATE),WALCL,WRBWFRBL$/.test(header)) throw new Error('Unverified H.4.1 FRED series');
  const assets=[], reserves=[];
  let previous='';
  for (const line of lines) {
    const cells=line.split(',');
    const [date,a,r]=cells;
    const time = new Date(`${date}T00:00:00Z`);
    if (cells.length!==3 || !/^\d{4}-\d{2}-\d{2}$/.test(date) || time.getUTCDay()!==3 ||
        time.toISOString().slice(0,10)!==date || date<=previous) throw new Error('Invalid H.4.1 Wednesday date');
    previous=date;
    if ([a,r].some(v=>v==='' || v==='.')) continue;
    if (![a,r].every(v=>/^\d+$/.test(v)&&Number.isSafeInteger(Number(v))&&Number(v)>0)) throw new Error('Invalid H.4.1 Wednesday amount');
    assets.push({date,value:Number(a)});
    reserves.push({date,value:Number(r)});
  }
  if (assets.length<100 || assets.at(-1)?.date!==previous) throw new Error('Insufficient aligned H.4.1 Wednesday coverage');
  return {assets,reserves,source:'Federal Reserve H.4.1 Wednesday levels via official FRED (WALCL, WRBWFRBL)'};
}

export async function resolveWednesdayPair(primary, fetchText) {
  try {
    return {...await primary(),source:'Federal Reserve H.4.1 Data Download Program'};
  } catch (original) {
    try { return parseWednesdayMirror(await fetchText(H41_FRED_URL,15000)); }
    catch (fallback) { throw new Error(`H.4.1 Wednesday sources unavailable: ${original.message}; official FRED mirror: ${fallback.message}`); }
  }
}
