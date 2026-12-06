import { createApp } from './app.js'
const port=Number(process.env.PORT)||4000
try{createApp().listen(port,()=>console.log(`OpsSight API listening on http://localhost:${port}`))}catch(error){console.error(error instanceof Error?error.message:'Unable to start API');process.exit(1)}
