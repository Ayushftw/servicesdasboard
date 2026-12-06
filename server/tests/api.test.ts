import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import { createApp } from '../src/app.js'

describe('dashboard API',()=>{
 let server:Server
 let base:string
 beforeAll(async()=>{server=createApp().listen(0,'127.0.0.1');await new Promise<void>(resolve=>server.once('listening',resolve));base=`http://127.0.0.1:${(server.address() as AddressInfo).port}`})
 afterAll(async()=>{await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()))})
 it('serves health and calculated dashboard data',async()=>{const health=await fetch(`${base}/api/health`);expect(health.status).toBe(200);expect(await health.json()).toEqual({status:'ok'});const res=await fetch(`${base}/api/dashboard`);const body=await res.json() as any;expect(res.status).toBe(200);expect(body.summary.totalRequests).toBe(44229319);expect(body.insights[0].service).toBe('search')})
 it('applies service and inclusive date filters through the API',async()=>{const res=await fetch(`${base}/api/dashboard?service=search&startDate=2026-10-24&endDate=2026-10-30`);const body=await res.json() as any;expect(res.status).toBe(200);expect(body.metadata.selectedService).toBe('search');expect(body.observations.every((r:any)=>r.service==='search')).toBe(true);expect(body.dailyTrends).toHaveLength(7)})
 it('rejects malformed dates, reversed periods, and unknown services',async()=>{for(const query of ['?startDate=2026-02-30','?startDate=2026-10-20&endDate=2026-10-01','?service=not-a-service'])expect((await fetch(`${base}/api/dashboard${query}`)).status).toBe(400)})
})
