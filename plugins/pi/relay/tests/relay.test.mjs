// Offline contract checks: temp files + mocked ExtensionAPI, no model/server calls.
import assert from 'node:assert/strict';
import { test, after } from 'node:test';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { stripTypeScriptTypes } from 'node:module';
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'relay-check-'));
after(() => fs.rmSync(scratch, {recursive:true,force:true}));
const agent = path.join(scratch, 'custom-agent');
const cwd = path.join(scratch, 'project');
fs.mkdirSync(path.join(agent, 'personas'), {recursive:true});
fs.mkdirSync(cwd);
fs.writeFileSync(path.join(agent, 'personas', '转述者-v3.md'), 'fixture prompt');
fs.writeFileSync(path.join(agent, 'seep-system.md'), 'fixture compatibility');
const source = fs.readFileSync(new URL('../index.ts', import.meta.url), 'utf8')
 .replace(/import \{ getAgentDir, type ExtensionAPI \} from "@earendil-works\/pi-coding-agent";/,
 `const getAgentDir = () => ${JSON.stringify(agent)};`);
const moduleUrl = 'data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(source)).toString('base64');
const { default: register } = await import(moduleUrl);
function fixture(entries = [], sid = 'parent') {
 const hooks = new Map(); const commands = new Map(); const messages = [];
 let rows = entries;
 const options = {sections:{other:'preserve'}};
 const ctx = {cwd, sessionManager:{getBranch:()=>rows,getSessionId:()=>sid},
 getSystemPromptOptions:()=>options,
 ui:{notify:(text)=>messages.push(text),setStatus:()=>{},select:async()=>undefined}};
 const pi={on:(name,fn)=>hooks.set(name,fn),registerCommand:(name,def)=>commands.set(name,def),
 appendEntry:(customType,data)=>rows.push({type:'custom',customType,data})};
 register(pi);
 const emit=(name,event={})=>hooks.get(name)?.(event,ctx);
 emit('session_start');
 return {ctx,options,messages,emit,setRows:(x)=>{rows=x;},command:(args)=>commands.get('relay').handler(args,ctx),
 write:(p, toolName='write')=>{const event={toolName,input:{path:p}};return {result:emit('tool_call',event),event};}};
}
const on = () => [{type:'custom',customType:'relay-lite:state',data:{on:true,prompt:null}}];
test('off leaves tools unchanged; on allows new nested Markdown and normalized @ paths', async()=>{
 const f=fixture(); assert.equal(f.write('src/app.ts').result,undefined);
 await f.command('on');
 for(const p of ['项目记录/方案.md','项目记录/子目录/计划.MD','@项目记录/带空格 方案.md']){
  const r=f.write(p); assert.equal(r.result,undefined); assert.ok(path.isAbsolute(r.event.input.path));
 }
 assert.equal(fs.existsSync(path.join(cwd,'项目记录')),false,'preflight must not create files');
});
test('renamed project-owner menu still toggles the existing relay mode',async()=>{
 const f=fixture(on());const titles=[];
 f.ctx.ui.select=async(title,items)=>{titles.push(title);return items[0];};
 await f.command('');assert.equal(f.write('src/app.ts').result,undefined);
 await f.command('');assert.equal(f.write('src/app.ts').result?.block,true);
 assert.ok(titles.every(x=>x==='项目负责人设置'));
 assert.ok(f.messages.some(x=>x.includes('项目负责人模式已开')));
});
test('root escape, sibling directory, non-Markdown and loaded instruction names are blocked',()=>{
 const f=fixture(on());
 for(const p of ['src/app.ts','README.md','项目记录-x/a.md','项目记录/../outside.md',
 '项目记录/tool.py','项目记录/AGENTS.md','项目记录/子目录/CLAUDE.MD','项目记录/SKILL.md']) {
  assert.equal(f.write(p).result?.block,true,p);
 }
 assert.equal(f.write('src/app.ts','bash').result,undefined,'bash policy remains unchanged');
});
test('path aliases use the checked target; file URLs inside records are accepted',()=>{
 const f=fixture(on());
 const p=path.join(cwd,'项目记录','url.md');
 assert.equal(f.write(pathToFileURL(p).href).event.input.path,p);
 assert.equal(f.write('项目记录/note.md','edit').result,undefined);
});
test('symlink/junction escape and dangling links cannot be used as record paths',()=>{
 const records=path.join(cwd,'项目记录');fs.mkdirSync(records,{recursive:true});
 const outside=path.join(scratch,'outside');fs.mkdirSync(outside);
 fs.symlinkSync(outside,path.join(records,'link'),process.platform==='win32'?'junction':'dir');
 const f=fixture(on());assert.equal(f.write('项目记录/link/note.md').result?.block,true);
 fs.symlinkSync(path.join(scratch,'missing'),path.join(records,'dangling'),process.platform==='win32'?'junction':'dir');
 assert.equal(f.write('项目记录/dangling/note.md').result?.block,true);
});
test('even internal record directory links do not provide alternate write names',()=>{
 const records=path.join(cwd,'项目记录');
 const nested=path.join(records,'nested');fs.mkdirSync(nested);
 fs.symlinkSync(nested,path.join(records,'internal'),process.platform==='win32'?'junction':'dir');
 assert.equal(fixture(on()).write('项目记录/internal/note.md').result?.block,true);
});
test('URL-decoded Unicode spaces are checked at the native tool final target',()=>{
 const f=fixture(on());const final=path.join(cwd,'项目记录','note .md');
 const url=pathToFileURL(path.join(cwd,'项目记录','note\u00a0.md')).href;
 assert.equal(f.write(url).event.input.path,final);
});
test('real target extension and hard links cannot change a non-record file',()=>{
 const records=path.join(cwd,'项目记录');
 const outside=path.join(scratch,'outside.md');fs.writeFileSync(outside,'keep');
 fs.linkSync(outside,path.join(records,'hard.md'));
 const f=fixture(on());assert.equal(f.write('项目记录/hard.md').result?.block,true);
 assert.equal(fs.readFileSync(outside,'utf8'),'keep');
});
test('a linked records root escaping the project is rejected',()=>{
 const otherCwd=path.join(scratch,'second-project');fs.mkdirSync(otherCwd);
 fs.symlinkSync(path.join(scratch,'outside'),path.join(otherCwd,'项目记录'),process.platform==='win32'?'junction':'dir');
 const f=fixture(on());f.ctx.cwd=otherCwd;
 assert.equal(f.write('项目记录/root.md').result?.block,true);
});
test('long main-session addendum is not mistaken for a child; only owned section is cleaned on off',async()=>{
 const f=fixture(on());const options={sections:{addendum:'x'.repeat(500),other:'keep'}};
 f.emit('before_agent_start',{prompt:'hello',systemPromptOptions:options});
 assert.equal(options.sections.relay,'fixture prompt');
 assert.equal(f.write('src/app.ts').result?.block,true);
 await f.command('off');assert.equal(options.sections.relay,undefined);
 assert.equal(options.sections.other,'keep');assert.equal(f.write('src/app.ts').result,undefined);
});
test('valid child metadata exempts child writes and removes inherited relay only',()=>{
 const child={type:'custom',customType:'pi-web:subagent',data:{version:1,parentSessionId:'parent',parentSessionPath:'/parent.jsonl'}};
 const f=fixture([...on(),child],'child');
 const options={sections:{relay:'inherited',other:'keep'}};
 f.emit('before_agent_start',{prompt:'ordinary task',systemPromptOptions:options});
 assert.equal(options.sections.relay,undefined);assert.equal(options.sections.other,'keep');
 assert.equal(options.sections.seep,undefined);assert.equal(f.write('src/app.ts').result,undefined);
});
test('child compatibility follows the first task, never a later lac prefix',()=>{
 const marker={type:'custom',customType:'pi-web:subagent',data:{version:1,parentSessionId:'parent',parentSessionPath:'/parent.jsonl'}};
 const ordinary=fixture([marker,{type:'message',message:{role:'user',content:[{type:'text',text:'ordinary first task'}]}}],'child');
 const later={sections:{}};ordinary.emit('before_agent_start',{prompt:'lac：later',systemPromptOptions:later});
 assert.equal(later.sections.seep,undefined);
 const first=fixture([marker],'child');const initial={sections:{}};
 first.emit('before_agent_start',{prompt:'lac：first',systemPromptOptions:initial});
 assert.equal(initial.sections.seep,'fixture compatibility');
 first.setRows([marker,{type:'message',message:{role:'user',content:[{type:'text',text:'lac：first'}]}}]);
 const resumed={sections:{}};first.emit('before_agent_start',{prompt:'continue',systemPromptOptions:resumed});
 assert.equal(resumed.sections.seep,'fixture compatibility');
});
test('invalid marker text does not grant child exemption',()=>{
 const f=fixture([...on(),{customType:'pi-web:subagent',data:{version:1}}]);
 assert.equal(f.write('src/app.ts').result?.block,true);
});
test('branch switching resets state and ignores abandoned entries',()=>{
 const f=fixture(on());assert.equal(f.write('outside.md').result?.block,true);
 f.setRows([]);f.emit('session_tree');assert.equal(f.write('outside.md').result,undefined);
 f.setRows(on());f.emit('session_tree');assert.equal(f.write('outside.md').result?.block,true);
 const separate=fixture();assert.equal(separate.write('outside.md').result,undefined);
});
test('status uses the actual AgentDir and does not depend on model or fixed profile names',async()=>{
 const f=fixture(on());await f.command('status');
 const text=f.messages.join('\n');assert.ok(text.includes(agent));assert.ok(text.includes('1.1.3'));
 assert.ok(!text.includes('GPT-6.1'));assert.ok(!text.includes('analyzer.md'));
});
test('bad restored prompt name falls back safely without reading an external file',()=>{
 const f=fixture([{type:'custom',customType:'relay-lite:state',data:{on:true,prompt:'../../external'}}]);
 const options={sections:{}};f.emit('before_agent_start',{prompt:'hello',systemPromptOptions:options});
 assert.equal(options.sections.relay,'fixture prompt');
});

test('running query identifies the exact task and preserves the native result',()=>{
 const f=fixture(on());const native={type:'text',text:'Wait budget exhausted; subagent A is running.'};
 const details={kind:'pi-web-subagent',sessionId:'A',description:'original test writer',status:'running'};
 const structured={sessionId:'A',status:'running'};
 const event={toolName:'get_subagent_result',input:{agent_id:'A'},details,content:[native],structuredContent:structured,isError:false};
 const patch=f.emit('tool_result',event);
 assert.ok(patch.content[0].text.includes('session=A'));
 assert.ok(patch.content[0].text.includes('original test writer'));
 assert.ok(patch.content[0].text.includes('本次观察=running'));
 assert.ok(patch.content[0].text.includes('尚未确认'));
 assert.equal(patch.content[1],native);assert.equal(patch.structuredContent,structured);
 assert.equal(patch.details,undefined);assert.equal(patch.isError,undefined);
 assert.equal(event.details,details);assert.equal(event.isError,false);
});
test('another task failure cannot relabel the queried running task',()=>{
 const f=fixture(on());
 const failure=f.emit('tool_result',{toolName:'get_subagent_result',input:{agent_id:'B'},content:[{type:'text',text:'transport error'}],
 details:{kind:'pi-web-subagent',sessionId:'B',description:'production writer',status:'failed'},isError:true});
 assert.ok(failure.content[0].text.includes('session=B'));assert.ok(failure.content[0].text.includes('本次观察=failed'));
 const running=f.emit('tool_result',{toolName:'get_subagent_result',input:{agent_id:'A'},content:[{type:'text',text:'still running'}],
 details:{kind:'pi-web-subagent',sessionId:'A',description:'test writer',status:'running'}});
 assert.ok(running.content[0].text.includes('session=A'));assert.ok(running.content[0].text.includes('本次观察=running'));
 assert.ok(!running.content[0].text.includes('production writer'));
});
test('missing or mismatched result metadata stays unknown without parsing error text',()=>{
 const f=fixture(on());
 for(const details of [undefined,{kind:'pi-web-subagent',sessionId:'B',description:'other task',status:'failed'}]){
  const patch=f.emit('tool_result',{toolName:'get_subagent_result',input:{agent_id:'A'},details,
   content:[{type:'text',text:'Subagent failed; other session B'}],isError:true});
  assert.ok(patch.content[0].text.includes('session=A'));assert.ok(patch.content[0].text.includes('本次观察=未确认'));
  assert.ok(!patch.content[0].text.includes('本次观察=failed'));assert.ok(!patch.content[0].text.includes('other task'));
 }
});
test('finished query is not described as proof that related background writes have stopped',()=>{
 const f=fixture(on());
 for(const status of ['completed','failed','aborted','interrupted']){
  const patch=f.emit('tool_result',{toolName:'get_subagent_result',input:{agent_id:'A'},content:[],
   details:{kind:'pi-web-subagent',sessionId:'A',description:'job',status}});
  assert.ok(patch.content[0].text.includes(`本次观察=${status}`));
  assert.ok(patch.content[0].text.includes('仍核对'));assert.ok(!patch.content[0].text.includes('已释放'));
 }
});
test('result annotation does not affect disabled relay, child sessions, or unrelated tools',()=>{
 const event={toolName:'get_subagent_result',input:{agent_id:'A'},content:[],details:{kind:'pi-web-subagent',sessionId:'A',status:'running'}};
 assert.equal(fixture().emit('tool_result',event),undefined);
 const marker={type:'custom',customType:'pi-web:subagent',data:{version:1,parentSessionId:'parent',parentSessionPath:'/parent.jsonl'}};
 assert.equal(fixture([...on(),marker],'child').emit('tool_result',event),undefined);
 assert.equal(fixture(on()).emit('tool_result',{...event,toolName:'read'}),undefined);
});
