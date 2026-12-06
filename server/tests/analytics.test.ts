import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { buildDashboard, generateInsights, metrics, normalizeData } from '../src/analytics.js'
import type { RawUsageRecord, UsageRecord } from '../src/types.js'

const source=JSON.parse(readFileSync(new URL('../../data/service-usage.json',import.meta.url),'utf8')) as RawUsageRecord[]
const cleaned=normalizeData(source)
const row=(date:string,service:string,requests:number,errors:number,p95_ms:number|null,cost_usd:number,region='ap-south-1'):RawUsageRecord=>({date,service,region,requests,errors,p95_ms,cost_usd})

describe('normalization and metrics',()=>{
 it('removes exact duplicate content but retains other data',()=>{const x=normalizeData([row('2026-01-01','auth-api',100,2,20,1),row('2026-01-01','auth-api',100,2,20,1)]);expect(x.quality.exactDuplicatesRemoved).toBe(1);expect(x.records).toHaveLength(1)})
 it('quarantines conflicting identity without inflating payments or renaming to gateway',()=>{expect(cleaned.quality.quarantinedConflicts).toBe(1);const day=cleaned.records.filter(r=>r.date==='2026-10-19');expect(day.find(r=>r.service==='payments-api')?.requests).toBe(95398);expect(day.some(r=>r.service==='web-gateway')).toBe(false)})
 it('keeps valid request metrics when latency is missing',()=>{const x=normalizeData([row('2026-01-01','auth-api',100,3,null,2)]);expect(x.records[0].requests).toBe(100);expect(x.records[0].p95Ms).toBeNull();expect(metrics(x.records).totalRequests).toBe(100)})
 it('excludes negative cost but retains other fields',()=>{const x=normalizeData([row('2026-01-01','auth-api',100,3,15,-1)]);expect(x.records[0].requests).toBe(100);expect(x.records[0].costCents).toBeNull();expect(metrics(x.records).validCostUsd).toBeNull()})
 it('calculates weighted error rate from valid request/error pairs',()=>{const x=[row('2026-01-01','auth-api',1000,10,20,1),row('2026-01-01','ledger',100,50,40,1)];const m=metrics(normalizeData(x).records);expect(m.errorRate).toBeCloseTo(60/1100*100)})
 it('uses inclusive date filters and returns only dates in range',()=>{const d=buildDashboard(cleaned,{startDate:'2026-10-02',endDate:'2026-10-03'});expect(d.dailyTrends.map(x=>x.date)).toEqual(['2026-10-02','2026-10-03']);expect(d.summary.totalRequests).toBeGreaterThan(0)})
 it('detects deterioration generically without a named-service rule',()=>{const records:UsageRecord[]=[];for(let i=1;i<=14;i++)for(const service of ['auth-api','ledger'])records.push({date:`2026-10-${String(i).padStart(2,'0')}`,service,originalService:service,region:'ap-south-1',requests:10000,errors:i<=7?10:service==='ledger'?100:10,p95Ms:i<=7?100:service==='ledger'?150:100,costCents:100,issues:[]});expect(generateInsights(records,'2026-10-14').map(x=>(x as any).service)).toContain('ledger')})
 it('matches dataset regression values and known exceptions',()=>{const m=metrics(cleaned.records);expect(cleaned.quality.originalRecords).toBe(241);expect(cleaned.quality.acceptedRecords).toBe(239);expect(cleaned.quality.exactDuplicatesRemoved).toBe(1);expect(cleaned.quality.quarantinedConflicts).toBe(1);expect(cleaned.records.filter(r=>r.p95Ms!==null)).toHaveLength(237);expect(cleaned.records.filter(r=>r.costCents!==null)).toHaveLength(238);expect(m.totalRequests).toBe(44229319);expect(m.totalErrors).toBe(167518);expect(m.validCostUsd).toBe(16713.25);expect(cleaned.quality.missingObservations).toHaveLength(1)})
 it('returns unavailable values for zero denominators',()=>{const x=normalizeData([row('2026-01-01','auth-api',0,0,10,0)]);expect(metrics(x.records).errorRate).toBeNull()})
})
