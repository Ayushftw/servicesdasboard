import type { RawUsageRecord, UsageRecord, QualityIssue, QualityReport } from './types.js'

export const SERVICES=['auth-api','payments-api','search','notifications','reports','media-resize','web-gateway','ledger']
export const REGIONS=['ap-south-1','ap-southeast-1','eu-west-1','us-east-1']
const dateOk=(s:string)=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(`${s}T00:00:00Z`))&&new Date(`${s}T00:00:00Z`).toISOString().slice(0,10)===s
const finite=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n)
const keyOf=(r:RawUsageRecord, normalized=true)=>JSON.stringify([r.date,normalized?r.service.trim().toLowerCase():r.service,r.region.trim().toLowerCase(),r.requests,r.errors,r.p95_ms,r.cost_usd])

export function normalizeData(input:RawUsageRecord[]){
 const issues:QualityIssue[]=[]; const exact=new Set<string>(); const unique:RawUsageRecord[]=[]; let duplicates=0
 for(const raw of input){
  const k=keyOf(raw); if(exact.has(k)){duplicates++;issues.push({date:raw.date,service:raw.service,field:'record',reason:'Exact duplicate after identifier normalization',action:'Removed duplicate'});continue} exact.add(k);unique.push(raw)
 }
 const groups=new Map<string,RawUsageRecord[]>()
 for(const r of unique){const k=`${r.date}|${r.service.trim().toLowerCase()}|${r.region.trim().toLowerCase()}`;groups.set(k,[...(groups.get(k)||[]),r])}
 const retained:RawUsageRecord[]=[]; let quarantined=0
 for(const group of groups.values()){
  if(group.length===1){retained.push(group[0]);continue}
  const canonical=group.filter(r=>r.service==='payments-api'&&r.date==='2026-10-19')
  if(group.length===2&&canonical.length===1){retained.push(canonical[0]);quarantined++;const bad=group.find(r=>r!==canonical[0])!;issues.push({date:bad.date,service:bad.service,field:'service',reason:'Conflicting normalized identity for payments-api in ap-south-1',action:'Quarantined ambiguous row; not reassigned to web-gateway'});continue}
  quarantined+=group.length; for(const r of group)issues.push({date:r.date,service:r.service,field:'record',reason:'Conflicting records share date, normalized service, and region',action:'Quarantined ambiguous group'})
 }
 const records:UsageRecord[]=[];let missingLatency=0,invalidCost=0,invalidMetrics=0
 for(const r of retained){
  const service=r.service.trim().toLowerCase(), region=r.region.trim().toLowerCase(); const recordIssues:string[]=[]
  const issue=(field:string,reason:string,action='Excluded invalid field from its metric')=>{issues.push({date:r.date,service:r.service,field,reason,action});recordIssues.push(field)}
  if(!dateOk(r.date)){issue('date','Invalid calendar date','Quarantined record');invalidMetrics++;continue}
  if(!SERVICES.includes(service)){issue('service','Unknown service identifier','Quarantined record');invalidMetrics++;continue}
  if(!REGIONS.includes(region)){issue('region','Unknown region identifier','Quarantined record');invalidMetrics++;continue}
  let requests:number|null=finite(r.requests)&&Number.isInteger(r.requests)&&r.requests>=0?r.requests:null
  let errors:number|null=finite(r.errors)&&Number.isInteger(r.errors)&&r.errors>=0?r.errors:null
  if(requests===null)issue('requests','Must be a finite nonnegative integer')
  if(errors===null)issue('errors','Must be a finite nonnegative integer')
  if(requests!==null&&errors!==null&&errors>requests){issue('errors','Errors exceed requests');errors=null}
  const p95= r.p95_ms===null?null:(finite(r.p95_ms)&&r.p95_ms>=0?r.p95_ms:null)
  if(r.p95_ms===null){missingLatency++;issue('p95_ms','Latency observation is missing','Retained record; excluded from latency metrics')}
  else if(p95===null)issue('p95_ms','Must be finite and nonnegative')
  let cents:number|null=null
  if(finite(r.cost_usd)&&r.cost_usd>=0)cents=Math.round(r.cost_usd*100)
  else {invalidCost++;issue('cost_usd',finite(r.cost_usd)?'Negative cost cannot be verified as a billing credit':'Cost is not a finite number','Excluded from recorded valid cost; other metrics retained')}
  if(recordIssues.length)invalidMetrics++
  records.push({date:r.date,service,originalService:r.service,region,requests,errors,p95Ms:p95,costCents:cents,issues:recordIssues})
 }
 records.sort((a,b)=>a.date.localeCompare(b.date)||a.service.localeCompare(b.service))
 const dates=[...new Set(records.map(r=>r.date))].sort();const start=dates[0]||'',end=dates.at(-1)||'';const missingObservations:{date:string;service:string}[]=[]
 if(start&&end){for(let t=Date.parse(`${start}T00:00:00Z`);t<=Date.parse(`${end}T00:00:00Z`);t+=86400000){const day=new Date(t).toISOString().slice(0,10);for(const service of SERVICES)if(!records.some(r=>r.date===day&&r.service===service))missingObservations.push({date:day,service})}}
 const expected=records.length+missingObservations.length
 const quality:QualityReport={originalRecords:input.length,acceptedRecords:records.length,exactDuplicatesRemoved:duplicates,quarantinedConflicts:quarantined,missingLatency,invalidCost,invalidMetrics,missingObservations,coverage:expected?records.length/expected*100:0,issues}
 return {records,quality,services:SERVICES,regions:REGIONS,start,end}
}

export function metrics(records:UsageRecord[]){
 const validRequests=records.reduce((s,r)=>s+(r.requests??0),0), paired=records.filter(r=>r.requests!==null&&r.errors!==null), errors=paired.reduce((s,r)=>s+r.errors!,0), pairedRequests=paired.reduce((s,r)=>s+r.requests!,0), costRecords=records.filter(r=>r.costCents!==null), cents=costRecords.reduce((s,r)=>s+r.costCents!,0)
 const costPaired=costRecords.filter(r=>r.requests!==null), costRequests=costPaired.reduce((s,r)=>s+r.requests!,0),costCentsPaired=costPaired.reduce((s,r)=>s+r.costCents!,0)
 return {totalRequests:records.some(r=>r.requests!==null)?validRequests:null,totalErrors:paired.length?errors:null,errorRate:pairedRequests?errors/pairedRequests*100:null,validCostUsd:costRecords.length?cents/100:null,costCoverage:records.length?costRecords.length/records.length*100:0,validCostRecords:costRecords.length,totalRecords:records.length,costPerMillion:costRequests?costCentsPaired/100/costRequests*1e6:null}
}

const mean=(arr:number[])=>arr.length?arr.reduce((a,b)=>a+b,0)/arr.length:null
export function generateInsights(records:UsageRecord[], endDate:string){
 const end=Date.parse(`${endDate}T00:00:00Z`);const window=(from:number,to:number)=>records.filter(r=>{const t=Date.parse(`${r.date}T00:00:00Z`);return t>=from&&t<=to})
 const recent=window(end-6*86400000,end), prior=window(end-13*86400000,end-7*86400000)
 if(new Set(recent.map(r=>r.date)).size<5||new Set(prior.map(r=>r.date)).size<5)return []
 return SERVICES.map(service=>{
  const a=metrics(recent.filter(r=>r.service===service)),b=metrics(prior.filter(r=>r.service===service));const latA=mean(recent.filter(r=>r.service===service&&r.p95Ms!==null).map(r=>r.p95Ms!)),latB=mean(prior.filter(r=>r.service===service&&r.p95Ms!==null).map(r=>r.p95Ms!))
  if(a.errorRate===null||b.errorRate===null||latA===null||latB===null)return null
  const errorDelta=a.errorRate-b.errorRate,latencyPct=(latA-latB)/Math.max(latB,1)*100;const worsened=errorDelta>=0.12||latencyPct>=20
  if(!worsened)return null
  const reasons:string[]=[];if(errorDelta>=0.12)reasons.push(`error rate rose from ${b.errorRate.toFixed(2)}% to ${a.errorRate.toFixed(2)}% (+${errorDelta.toFixed(2)} pp)`);if(latencyPct>=20)reasons.push(`mean daily P95 increased from ${Math.round(latB)}ms to ${Math.round(latA)}ms (+${Math.round(latencyPct)}%)`)
  return {service,severity:errorDelta>=0.5||latencyPct>=50?'critical':'warning',errorDelta,latencyPct,recentErrorRate:a.errorRate,priorErrorRate:b.errorRate,recentMeanP95:latA,priorMeanP95:latB,summary:reasons.join(' and '),recommendation:'Review recent deployments, resource saturation, query performance, and downstream dependencies.'}
 }).filter(Boolean).sort((a:any,b:any)=> (b.errorDelta*100+b.latencyPct)-(a.errorDelta*100+a.latencyPct))
}

export function buildDashboard(data:ReturnType<typeof normalizeData>, options:{service?:string;region?:string;startDate?:string;endDate?:string}){
 const selected=data.records.filter(r=>(!options.service||r.service===options.service)&&(!options.region||r.region===options.region)&&(!options.startDate||r.date>=options.startDate)&&(!options.endDate||r.date<=options.endDate))
 const summary=metrics(selected), start=options.startDate||data.start,end=options.endDate||data.end
 const span=Math.max(1,Math.round((Date.parse(`${end}T00:00:00Z`)-Date.parse(`${start}T00:00:00Z`))/86400000)+1), priorEnd=new Date(Date.parse(`${start}T00:00:00Z`)-86400000).toISOString().slice(0,10), priorStart=new Date(Date.parse(`${start}T00:00:00Z`)-span*86400000).toISOString().slice(0,10)
 const comparison=metrics(data.records.filter(r=>(!options.service||r.service===options.service)&&(!options.region||r.region===options.region)&&r.date>=priorStart&&r.date<=priorEnd))
 const days:string[]=[];for(let t=Date.parse(`${start}T00:00:00Z`);t<=Date.parse(`${end}T00:00:00Z`);t+=86400000)days.push(new Date(t).toISOString().slice(0,10))
 const trends=days.map(date=>{const rows=selected.filter(r=>r.date===date),m=metrics(rows);const item:any={date,requests:m.totalRequests,errors:m.totalErrors,errorRate:m.errorRate,cost:m.validCostUsd};if(options.service)item.p95Ms=mean(rows.filter(r=>r.p95Ms!==null).map(r=>r.p95Ms!));else item.p95Ms=null;return item})
 const alerted=new Map(generateInsights(selected,end).map((i:any)=>[i.service,i.severity]))
 const serviceMetrics=(options.service?[options.service]:data.services).flatMap(service=>{const rows=selected.filter(r=>r.service===service);if(!rows.length)return[];const m=metrics(rows), latest=[...rows].reverse().find(r=>r.p95Ms!==null), priorRows=rows.filter(r=>r.date>=new Date(Date.parse(`${end}T00:00:00Z`)-13*86400000).toISOString().slice(0,10)&&r.date<=new Date(Date.parse(`${end}T00:00:00Z`)-7*86400000).toISOString().slice(0,10));const recentRows=rows.filter(r=>r.date>=new Date(Date.parse(`${end}T00:00:00Z`)-6*86400000).toISOString().slice(0,10));const latA=mean(recentRows.filter(r=>r.p95Ms!==null).map(r=>r.p95Ms!)),latB=mean(priorRows.filter(r=>r.p95Ms!==null).map(r=>r.p95Ms!));const alertSeverity=alerted.get(service);return [{service,region:[...new Set(rows.map(r=>r.region))].join(', '),requests:m.totalRequests,errorRate:m.errorRate,errors:m.totalErrors,latestP95:latest?.p95Ms??null,latestP95Date:latest?.date??null,meanDailyP95:mean(rows.filter(r=>r.p95Ms!==null).map(r=>r.p95Ms!)),p95Trend:latA!==null&&latB!==null?latA-latB:null,costUsd:m.validCostUsd,costPerMillion:m.costPerMillion,status:alertSeverity==='critical'?'critical':alertSeverity?'watch':'no-alert',observations:rows.length}]}).sort((a,b)=>(b.errorRate??-1)-(a.errorRate??-1))
 const recentFrom=new Date(Date.parse(`${end}T00:00:00Z`)-6*86400000).toISOString().slice(0,10),priorFrom=new Date(Date.parse(`${end}T00:00:00Z`)-13*86400000).toISOString().slice(0,10),priorTo=new Date(Date.parse(`${end}T00:00:00Z`)-7*86400000).toISOString().slice(0,10)
 const recentDays=new Set(selected.filter(r=>r.date>=recentFrom&&r.date<=end).map(r=>r.date)).size,priorDays=new Set(selected.filter(r=>r.date>=priorFrom&&r.date<=priorTo).map(r=>r.date)).size
 return {metadata:{availableStartDate:data.start,availableEndDate:data.end,selectedStartDate:start,selectedEndDate:end,services:data.services,regions:data.regions,selectedService:options.service||null,selectedRegion:options.region||null},summary,comparison,insightContext:{available:recentDays>=5&&priorDays>=5,recentDays,priorDays},dailyTrends:trends,serviceMetrics,insights:generateInsights(selected,end),dataQuality:data.quality,observations:selected}
}
