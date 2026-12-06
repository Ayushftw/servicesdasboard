import express from 'express'
import { buildDashboard, normalizeData, REGIONS, SERVICES } from './analytics.js'
import type { RawUsageRecord } from './types.js'
import fs from 'node:fs'
import path from 'node:path'

export function createApp(sourcePath=path.resolve(process.cwd(),'data/service-usage.json')){
 let data
 try{data=normalizeData(JSON.parse(fs.readFileSync(sourcePath,'utf8')) as RawUsageRecord[])}catch{throw new Error(`Unable to load service usage data from ${sourcePath}`)}
 const app=express();app.use(express.json())
 app.get('/api/health',(_req,res)=>res.json({status:'ok'}))
 app.get('/api/dashboard',(req,res)=>{
  const {service,region,startDate,endDate}=req.query as Record<string,string|undefined>
  const validDate=(v:string)=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(`${v}T00:00:00Z`))&&new Date(`${v}T00:00:00Z`).toISOString().slice(0,10)===v
  if(startDate&&!validDate(startDate)||endDate&&!validDate(endDate))return res.status(400).json({error:'Dates must use a valid YYYY-MM-DD calendar date.'})
  if(startDate&&endDate&&startDate>endDate)return res.status(400).json({error:'startDate must be on or before endDate.'})
  if(service&&!SERVICES.includes(service))return res.status(400).json({error:`Unknown service. Choose one of: ${SERVICES.join(', ')}.`})
  if(region&&!REGIONS.includes(region))return res.status(400).json({error:`Unknown region. Choose one of: ${REGIONS.join(', ')}.`})
  res.json(buildDashboard(data,{service,region,startDate,endDate}))
 })
 const builtClient=path.resolve(process.cwd(),'dist')
 if(fs.existsSync(path.join(builtClient,'index.html')))app.use(express.static(builtClient))
 app.use((_req,res)=>res.status(404).json({error:'Not found'}))
 return app
}
