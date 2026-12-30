import {referencePick,pad} from './picks.mjs?v=3'
import {checkPrize} from './prize.mjs'

export function replay(draws){
 return draws.slice(0,-50).map((d,i)=>{
   const ticket=referencePick(draws.slice(i+1,i+51),d.issue)
   return {draw:d,ticket,...checkPrize(ticket,d)}
 })
}
export function replayStats(rows){
 const reds=Array(7).fill(0)
 let blue=0,wins=0
 for(const r of rows){
   reds[r.redHits]++
   if(r.blueHit)blue++
   if(r.level)wins++
 }
 return {reds,blue,wins}
}
function line(t,d){
 const style=(n,blue,hit)=>'<span class="'+(blue?'rb ':'')+(hit?'rh':'')+'">'+pad(n)+'</span>'
 return t.reds.map(n=>style(n,false,d.reds.includes(n))).join('')+' + '+style(t.blue,true,d.blue===t.blue)
}
export function initReplay(root,draws){
 const $=id=>document.getElementById(id)
 let data=[],page=0,loaded='',old
 const size=10
 function render(){
   const subset=data.slice(0,+$('lookback').value||data.length)
   const {reds,blue,wins}=replayStats(subset),n=subset.length
   $('periodInfo').textContent=subset.at(-1).draw.date+' 至 '+subset[0].draw.date+' · 共 '+n+' 期'
   $('hits').innerHTML=[['每期平均中红球',(reds.reduce((s,c,i)=>s+c*i,0)/n).toFixed(2)+' 个'],['命中蓝球',blue+' 期'],['中奖',wins+' 期'],['中奖率',(100*wins/n).toFixed(2)+'%']].map(([name,val])=>'<div>'+name+'<strong>'+val+'</strong></div>').join('')
   $('redDetail').innerHTML=reds.map((x,i)=>'<div>中 '+i+' 红<b>'+x+' 期</b></div>').join('')
   const filter=$('matchesType').value,query=$('queryIssue').value.trim()
   const list=subset.filter(r=>r.draw.issue.includes(query)&&({all:true,blue:r.blueHit,win:r.level>0,three:r.redHits>=3,four:r.redHits>=4})[filter])
   const pages=Math.max(1,Math.ceil(list.length/size))
   page=Math.min(page,pages-1)
   $('replayItems').innerHTML=list.slice(page*size,page*size+size).map(r=>
     '<div class="compare"><div><b>第 '+r.draw.issue+' 期</b><small>'+r.draw.date+'</small></div><div class="pair"><div>参考 '+line(r.ticket,r.draw)+'</div><div>开奖 '+line(r.draw,r.ticket)+'</div></div><div><b>'+r.redHits+' 红 + '+Number(r.blueHit)+' 蓝</b><small class="'+(r.level?'win':'')+'">'+r.label+'</small></div></div>'
   ).join('')||'<p>这个范围内没有匹配记录。</p>'
   $('replayPage').textContent='共 '+list.length+' 条 · '+(page+1)+' / '+pages
   $('older').disabled=page+1>=pages
   $('newer').disabled=!page
 }
 for(const id of ['lookback','queryIssue','matchesType'])$(id).oninput=()=>{page=0;render()}
 for(const id of ['older','newer'])$(id).onclick=()=>{
   page+=id==='older'?1:-1
   render()
   $('matchFilters').scrollIntoView({block:'start'})
 }
 async function update(){
   const settled=draws.filter(d=>!d.provisional)
   if(!root.open||loaded===settled[0].issue)return
   $('periodInfo').textContent='正在回放历史开奖…'
   $('replayResult').hidden=true
   try{
     if(!old){
       const res=await fetch('./earlier.json')
       if(!res.ok)throw Error()
       old=await res.json()
     }
     const all=settled.concat(old.filter(d=>d.issue<draws.at(-1).issue))
     if(all.length<2108||!all.every((d,i)=>!i||d.issue<all[i-1].issue))throw Error()
     data=replay(all)
     page=0;render()
     loaded=settled[0].issue
     $('replayResult').hidden=false
   }catch{$('periodInfo').textContent='回放数据读取失败，请收起后重新展开。'}
 }
 root.ontoggle=update
 return update
}
