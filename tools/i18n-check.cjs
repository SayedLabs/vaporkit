// Lists Vaporkit's English texts that a language file does not translate yet.
// Use: npm i --no-save typescript@5, then: node tools/i18n-check.cjs ar
// Some lines are code or names that need no translation; read the list, don't aim for zero.
const ts=require('typescript');const fs=require('fs'),path=require('path');process.chdir(path.join(__dirname,'..'));
const out=new Map();
const walk=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?(e.name==='node_modules'||e.name==='lang'?[]:walk(path.join(d,e.name))):/\.tsx?$/.test(e.name)?[path.join(d,e.name)]:[]);
const ent=s=>s.replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&#39;/g,"'").replace(/&quot;/g,'"').replace(/&middot;/g,'·');
const add=(s,f)=>{s=ent(s).replace(/\s+/g,' ').trim();s=s.replace(/^(\{\d+\}\s*)+$/,'');
 // renumber
 let n=0;s=s.replace(/\{\d+\}/g,()=>`{${n++}}`);
 const bare=s.replace(/\{\d+\}/g,'');if(!/[A-Za-z]{2}/.test(bare))return;if(!out.has(s))out.set(s,new Set());out.get(s).add(f)};
const looks=s=>{if(/^[^ ]*[/][^ ]*$|^\.|^[\w.{}-]+$|minmax|:not/.test(s)&&!/^[A-Z]?[a-z]+$/.test(s)) return false;const b=s.replace(/\{\d+\}/g,' ').replace(/^[^A-Za-z]+/,'').trim();return /^[A-Z“"(].*[a-z]/.test(b)&&!/^[A-Z][a-z]+[A-Z]\w+$/.test(b)||/^[a-z]+ [a-z ,.’'-]+$/.test(b)||!/[=;<]|--|px\b|\b(solid|flex|grid|transparent|inherit|sans-serif)\b/.test(s)&&((b.match(/(^|[^\w-])[A-Za-z]{2,}(?![\w-])/g)||[]).length>1||/\{\d+\}/.test(s)&&/(^| )[a-z]{3,}($|[ .,)])/.test(b))};
const codey=t=>/\b(var|calc|rgba?|url|function|return)\(|[a-z-]+:[^ ].*;|https?:\/\/|=>|px\b|^\s*[.#][\w-]+|[{][^\d]|^M\d|^\w+=|\bprototype\b|\\/.test(t);
const skipCall=/^(diag|log|warn|error|debug|info|querySelector|querySelectorAll|closest|matches|getElementById|test|match|includes|startsWith|addEventListener|GetExistingPopup|import|getPropertyValue)$/;
const htmlText=(t,f)=>{for(const m of ('>'+t+'<').matchAll(/>([^<>]+)(?=<)/g))if(!/[{}](?!\d)|;\s*$/.test(m[1].replace(/\{\d+\}/g,''))&&!codey(m[1]))add(m[1],f);for(const m of t.matchAll(/(?:title|placeholder|aria-label)="([^"]+)"/g))add(m[1],f)};
for(const f of [...walk('features'),...walk('frontend'),...walk('webview')]){
 const src=fs.readFileSync(f,'utf8');
 const sf=ts.createSourceFile(f,src,99,true,f.endsWith('x')?ts.ScriptKind.TSX:ts.ScriptKind.TS);
 const text=(t)=>{ if(/<\/?[a-z]/i.test(t)||/="/.test(t))htmlText(t,f); else if(looks(t.trim())&&!codey(t))add(t,f)};
 const v=n=>{ if(ts.isImportDeclaration(n)||ts.isTypeNode(n))return;
  if(ts.isCallExpression(n)){const nm=ts.isPropertyAccessExpression(n.expression)?n.expression.name.text:ts.isIdentifier(n.expression)?n.expression.text:'';if(skipCall.test(nm)){n.arguments.forEach(a=>{if(!ts.isStringLiteralLike(a)&&!ts.isTemplateExpression(a))v(a)});v(n.expression);return}}
  if(ts.isJsxText(n))add(n.text,f);
  else if(ts.isJsxAttribute(n)&&n.initializer&&ts.isStringLiteral(n.initializer)){if(/^(label|description|title|placeholder|aria-label|personLabel|empty|text)$/.test(n.name.getText()))add(n.initializer.text,f);return}
  else if(ts.isStringLiteralLike(n))text(n.text);
  else if(ts.isTemplateExpression(n)){let t=n.head.text;n.templateSpans.forEach((s,i)=>t+=`{${i}}`+s.literal.text);text(t)}
  ts.forEachChild(n,v)};v(sf)}
module.exports=out;
if(require.main===module){
 const lang=process.argv[2]||'ar';
 const have=new Set([...fs.readFileSync(`frontend/suite/lang/${lang}.ts`,'utf8').matchAll(/^\t("(?:[^"\\]|\\.)*"): /gm)].map(m=>JSON.parse(m[1])));
 const miss=[...out.keys()].filter(k=>!have.has(k));
 console.log(miss.join('\n'));console.log(`\n${out.size-miss.length} of ${out.size} translated to ${lang}`);
}
