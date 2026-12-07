import fs from 'node:fs/promises';
import path from 'node:path';
import { buildContextHistoryFromInputs } from './context-history-core.mjs';

export async function buildContextHistory(root, report, marketSnapshot) {
  const [fundingCsv, fiscalCsv] = await Promise.all([
    fs.readFile(path.join(root, 'research/funding-v2/latest/history.csv'), 'utf8'),
    fs.readFile(path.join(root, 'research/fiscal-v2/latest/history.csv'), 'utf8')
  ]);
  return buildContextHistoryFromInputs(report,{funding_csv:fundingCsv,fiscal_csv:fiscalCsv,market_snapshot:marketSnapshot});
}
