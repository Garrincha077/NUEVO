import { canonicalPagesResponse, IS_VERCEL } from '../lib/pages-mirror.js';
import { buildRadar } from '../lib/radar-engine.js';
export default async function handler(req,res){
  if (IS_VERCEL) return canonicalPagesResponse('radar',res);
  res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Cache-Control','public, max-age=0, must-revalidate');try{return res.status(200).json(await buildRadar());}catch(e){return res.status(500).json({error:e.message,endpoint:'/api/radar'});}}
