// Offline real SDK extension discovery. No model, server, install or live config.
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
const sdkDir=process.argv[2];
if(!sdkDir) throw new Error('Pass the installed pi-coding-agent package directory');
const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'relay-sdk-'));
process.env.PI_CODING_AGENT_DIR=path.join(scratch,'agent');
process.env.PI_OFFLINE='1';
globalThis.fetch=async()=>{throw new Error('Network disabled');};
try{
 const cwd=path.join(scratch,'project');fs.mkdirSync(cwd);
 fs.mkdirSync(path.join(process.env.PI_CODING_AGENT_DIR,'personas'),{recursive:true});
 fs.writeFileSync(path.join(process.env.PI_CODING_AGENT_DIR,'personas','转述者-v3.md'),'SDK prompt fixture');
 const sdk=await import(pathToFileURL(path.join(path.resolve(sdkDir),'dist','index.js')).href);
 const pkg=fileURLToPath(new URL('../',import.meta.url));
 const loader=new sdk.DefaultResourceLoader({cwd,agentDir:process.env.PI_CODING_AGENT_DIR,
 settingsManager:sdk.SettingsManager.inMemory({packages:[pkg]}),
 noContextFiles:true,noSkills:true,noPromptTemplates:true,noThemes:true});
 await loader.reload();
 const {extensions,errors}=loader.getExtensions();assert.deepEqual(errors,[]);
 const ext=extensions.find(x=>x.commands.has('relay'));assert.ok(ext,'/relay registered');
 const notifications=[];const rows=[];const options={sections:{other:'keep'}};
 const ctx={cwd,hasUI:false,sessionManager:{getBranch:()=>rows,getSessionId:()=> 'sdk-parent'},
 getSystemPromptOptions:()=>options,ui:{notify:s=>notifications.push(s),setStatus:()=>{}}};
 for(const fn of ext.handlers.get('session_start')??[])await fn({},ctx);
 await ext.commands.get('relay').handler('on',ctx);
 // appendEntry is inert until SDK runtime binding; for loading we only inspect in-memory enablement.
 for(const fn of ext.handlers.get('before_agent_start')??[])await fn({prompt:'ordinary',systemPromptOptions:options},ctx);
 assert.equal(options.sections.relay,'SDK prompt fixture');
 const hook=ext.handlers.get('tool_call')[0];
 const writeEvent={toolName:'write',input:{path:'项目记录/子目录/方案.md',content:'isolated record'}};
 assert.equal((await hook(writeEvent,ctx))?.block,undefined);
 const nativeWrite=sdk.createWriteToolDefinition(cwd);
 await nativeWrite.execute('offline-check',writeEvent.input,undefined,undefined,ctx);
 assert.equal(fs.readFileSync(path.join(cwd,'项目记录','子目录','方案.md'),'utf8'),'isolated record');
 assert.equal((await hook({toolName:'write',input:{path:'src/app.ts'}},ctx))?.block,true);
 assert.equal(fs.existsSync(path.join(cwd,'src','app.ts')),false);
 const encoded={toolName:'write',input:{path:pathToFileURL(path.join(cwd,'项目记录','note\u00a0.md')).href,content:'normalized record'}};
 assert.equal((await hook(encoded,ctx))?.block,undefined);
 await nativeWrite.execute('offline-unicode-check',encoded.input,undefined,undefined,ctx);
 assert.equal(fs.readFileSync(path.join(cwd,'项目记录','note .md'),'utf8'),'normalized record');
 assert.equal(fs.existsSync(path.join(cwd,'项目记录','note\u00a0.md')),false);
 await ext.commands.get('relay').handler('status',ctx);
 assert.ok(notifications.some(s=>s.includes('1.1.1')));
 await ext.commands.get('relay').handler('off',ctx);
 assert.equal(options.sections.relay,undefined);assert.equal(options.sections.other,'keep');
 console.log('PASS real SDK discovery, /relay, prompt, write gate, native temp-file write/readback, status and off; no model called');
}finally{fs.rmSync(scratch,{recursive:true,force:true});}
