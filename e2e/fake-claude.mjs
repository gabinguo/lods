#!/usr/bin/env node
import { readFileSync } from 'node:fs'
const input = readFileSync(0,'utf8'); const say=(o)=>console.log(JSON.stringify(o)); const w=(ms)=>new Promise(r=>setTimeout(r,ms))
if (input.includes('"initialize"')) { say({type:'control_response',response:{response:{models:[{value:'default',displayName:'Default',resolvedModel:'opus',description:'d'},{value:'opus',displayName:'Opus 5.6',resolvedModel:'opus',description:'most capable'},{value:'sonnet',displayName:'Sonnet 5.6',resolvedModel:'s',description:'fast'}]}}}); process.exit() }
say({type:'system',subtype:'init',session_id:'11111111-2222-3333-4444-555555555555'}); await w(600)
say({type:'assistant',message:{content:[{type:'tool_use',name:'Read',input:{file_path:process.cwd()+'/src/server.ts'}}]}}); await w(600)
say({type:'stream_event',event:{type:'content_block_start',content_block:{type:'text'}}})
for (const t of ['The riskiest part is ','error handling. See `src/server.ts:120` ','and `src/ui/App.tsx:40`.\n\n','- first point\n- second point\n\n```ts\nconst a = 1\n```\n']) { say({type:'stream_event',event:{type:'content_block_delta',delta:{type:'text_delta',text:t}}}); await w(250) }
say({type:'result',is_error:false})
