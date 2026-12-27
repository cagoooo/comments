import fs from 'node:fs'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const topics=[]
for(const row of fs.readFileSync('scripts/examples.txt','utf8').trim().split(/\r?\n/)){
  if(row.includes('|')){
    const [slug,title,summary,before,step]=row.split('|')
    topics.push({slug,title,summary,before,step,items:[]})
  }else topics.at(-1).items.push(row)
}
const count=topics.flatMap(t=>t.items).length
assert.equal(new Set(topics.flatMap(t=>t.items)).size,count)
assert.equal(topics.length,12)
for(const t of topics){
  assert.match(t.slug,/^[a-z-]+$/)
  assert.equal(t.items.length,10)
  assert(!JSON.stringify(t).match(/[<>&]/))
}
const root='https://cagoooo.github.io/comments/'
const akai='https://cagoooo.github.io/Akai/'
const url=t=>root+'examples/'+(t?t.slug+'/':'')
const num=n=>String(n+1).padStart(2,'0')
const write=(path,text)=>fs.writeFileSync('public/'+path,text+'\n')
const dir='examples/'
const guide='先寫看見的行為，再肯定孩子的努力，最後給一個做得到的下一步'
const render=t=>{
 const prefix=t?'../':'./'
 const title=t?t.title+'評語範例 10 則':'國小成績單評語範例 120 則'
 const desc=t?'阿凱老師整理 10 則'+t.title+'期末評語，涵蓋'+t.summary+'，可直接複製後依孩子的實際表現改寫':'點石成金蜂提供 12 個主題的國小期末評語、畢業祝福與負面轉正向練習，免登入、免金鑰，可依教學情境選讀並複製'
 const ld={'@context':'https://schema.org','@type':'CollectionPage',name:title,url:url(t),description:desc,inLanguage:'zh-Hant-TW',author:{'@type':'Person',name:'阿凱老師',url:akai},mainEntity:{'@type':'ItemList',itemListElement:(t?t.items:topics).map((v,i)=>({'@type':'ListItem',position:i+1,name:t?v:v.title,url:t?url(t)+'#sample-'+(i+1):url(v)}))}}
 const next=t&&topics[(topics.indexOf(t)+1)%topics.length]
 const body=t?`
 <nav><a href="../">← 全部主題</a><a href="../#practice">負面轉正向練習</a></nav>
 <ol class="grid samples">${t.items.map((s,i)=>`<li id="sample-${i+1}"><span class="no">${num(i)}</span><p>${s}</p><button type="button" hidden data-copy>複製評語</button></li>`).join('\n')}</ol>
 <nav><a href="../">全部主題</a><a href="../${next.slug}/">下一篇 · ${next.title} →</a></nav>`:`
 <nav><a href="#topics">挑選主題 ↓</a><a href="#practice">試試負面轉正向 ↓</a></nav>
 <h2 id="topics">這次想寫哪種表現？</h2>
 <div class="grid topics">${topics.map((v,i)=>`<a href="./${v.slug}/"><span class="no">${num(i)}</span><strong>${v.title}</strong><small>${v.summary}</small><b>看 10 則 →</b></a>`).join('\n')}</div>
 <section id="practice">
 <h2>負面轉正向練習</h2>
 <p>免登入、免金鑰，使用預先寫好的對照句，非 AI 生成，選擇只在這台裝置處理，不會上傳</p>
 <div hidden id="picker">
 <label for="observation">輸入想換個說法的描述（選填）</label>
 <p id="note">只在本機比對關鍵字，不儲存文字，請勿輸入姓名、班級或個資，建議仍須依實況調整</p>
 <textarea rows="2" id="observation" maxlength="160" placeholder="例如：上課愛講話，常常忘記交作業" autocomplete="off" spellcheck="false" aria-describedby="note"></textarea>
 <button type="button" id="convert">看正向建議</button> <button type="button" id="clear">清除</button>
 <ol id="suggestions" aria-live="polite"></ol>
 <label for="situation">或挑一句想換個說法的評價</label>
 <select id="situation">${topics.map((v,i)=>`<option value="${i}" data-target="${v.slug}" data-step="${v.step}">${v.before}</option>`).join('')}</select>
 <div aria-live="polite"><h3>換成具體建議</h3><p id="result">${topics[0].step}</p><a id="related" href="./learning/">看同主題的完整評語 →</a></div></div>
 <noscript>「${topics[0].before}」可以改成「${topics[0].step}」</noscript>
 </section>`
 return `<!doctype html>
<html lang="zh-Hant-TW">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}｜點石成金蜂・阿凱老師</title>
<meta name="description" content="${desc}">
<link rel="canonical" href="${url(t)}">
<link rel="icon" href="${prefix}../bee.svg">
<meta property="og:title" content="${title}｜點石成金蜂">
<meta property="og:description" content="${desc}">
<meta property="og:type" content="website">
<meta property="og:url" content="${url(t)}">
<meta property="og:image" content="${root}og-preview.png">
<meta name="twitter:card" content="summary_large_image">
<link rel="stylesheet" href="${prefix}style.css">
<script type="application/ld+json">${JSON.stringify(ld)}</script>
<script defer src="${prefix}guide.js"></script></head>
<body>
<header><a href="${prefix}"><img src="${prefix}../bee.svg" alt="" width="38" height="38">點石成金蜂</a><a href="${prefix}../">AI 評語產生器 ↗</a></header>
<main>
<div class="hero"><span>導師寫作手冊　／　${t?t.title:'期末評語'}</span>
<h1>${title}</h1><p>${desc}</p><p>以下皆為虛構情境，${guide}</p></div>
${body}
</main>
<footer><strong>點石成金蜂 · 導師資源</strong>
<p>請依實際觀察調整內容，再填入成績單</p>
<nav><a href="${prefix}../">AI 評語產生器</a><a href="${akai}term-end/">期末工作專區</a><a href="${akai}tool/23/">工具介紹</a></nav>
<p>Made with ❤️ by <a href="${akai}">阿凱老師</a></p></footer>
</body></html>`
}
for(const t of [null,...topics]){
 const path=dir+(t?t.slug+'/':'')
 fs.mkdirSync('public/'+path,{recursive:true})
 write(path+'index.html',render(t))
}
write('sitemap.xml','<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+[root,url(),...topics.map(url)].map(x=>'  <url><loc>'+x+'</loc></url>').join('\n')+'\n</urlset>')
const intro=fs.readFileSync('public/llms.txt','utf8').trim()
write('llms-full.txt',intro+'\n\n## 期末評語範例庫\n\n全部為虛構情境，'+guide+'\n\n'+topics.map(v=>'### ['+v.title+']('+url(v)+')\n\n'+v.items.map((s,i)=>(i+1)+'. '+s).join('\n')).join('\n\n'))
