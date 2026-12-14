'use strict';
const $=s=>document.querySelector(s),CORES={am:'Amarelo',ve:'Verde',az:'Azul',ro:'Rosa'},TONS={'Marketing':'#8a4b2a','Gestão e Negócios':'#5d5a34','Desenvolvimento Pessoal':'#3f4a3c','Tecnologia e IA':'#3b332d'};
const el=(t,p={},...f)=>{const e=document.createElement(t);for(const k in p)k in e?e[k]=p[k]:e.setAttribute(k,p[k]);e.append(...f);return e};
// ---------- guarda local
let bd;const abreBd=()=>new Promise((ok,no)=>{const r=indexedDB.open('leitor',1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>ok(bd=r.result);r.onerror=()=>no(r.error)});
const kv=(m,...a)=>new Promise((ok,no)=>{const t=bd.transaction('kv',m==='get'?'readonly':'readwrite'),r=t.objectStore('kv')[m](...a);if(m==='get')r.onsuccess=()=>ok(r.result);else t.oncomplete=()=>ok();t.onabort=t.onerror=()=>no(t.error||r.error)});
const pref=Object.assign({tema:'claro',fs:19,ff:'serif',lh:1.65,lg:38},JSON.parse(lsGet('pref')||'{}'));
function lsGet(k){try{return localStorage.getItem(k)}catch{return null}}
function aplicaPref(){const r=document.documentElement;r.dataset.tema=pref.tema;r.style.setProperty('--fs',pref.fs+'px');r.style.setProperty('--lh',pref.lh);r.style.setProperty('--lg',pref.lg+'rem');r.style.setProperty('--ff',pref.ff==='serif'?'"Iowan Old Style",Charter,Georgia,serif':'-apple-system,system-ui,sans-serif');document.querySelector('meta[name=theme-color]').content=getComputedStyle(r).getPropertyValue('--bg').trim();try{localStorage.setItem('pref',JSON.stringify(pref))}catch{}}
// ---------- cofre
let chave,token;
const b64=u=>{let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));return btoa(s)},deB64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const passa=async(b,S)=>new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(S)).arrayBuffer());
async function abre(b){b=new Uint8Array(b);const p=await crypto.subtle.decrypt({name:'AES-GCM',iv:b.subarray(0,12)},chave,b.subarray(12));return JSON.parse(new TextDecoder().decode(await passa(p,new DecompressionStream('gzip'))))}
async function fecha(o){const iv=crypto.getRandomValues(new Uint8Array(12)),z=await passa(new TextEncoder().encode(JSON.stringify(o)),new CompressionStream('gzip')),c=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},chave,z)),r=new Uint8Array(12+c.length);r.set(iv);r.set(c,12);return r}
async function deriva(s){const {sal,iter}=await(await fetch('livros/conf.json')).json(),h=Uint8Array.from(sal.match(/../g),x=>parseInt(x,16)),m=await crypto.subtle.importKey('raw',new TextEncoder().encode(s),'PBKDF2',false,['deriveBits']),b=new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',salt:h,iterations:iter,hash:'SHA-512'},m,512));return{chave:await crypto.subtle.importKey('raw',b.slice(0,32),'AES-GCM',false,['encrypt','decrypt']),token:[...b.slice(32)].map(x=>x.toString(16).padStart(2,'0')).join('')}}
const pega=async n=>{const r=await fetch('livros/'+n);if(!r.ok)throw Error('rede');return abre(await r.arrayBuffer())};
// ---------- estado (itens com data; o mais recente vence)
let est={},sujo=false,indice=[],gravando=Promise.resolve(),tSync,sincronizando=null;
function poe(id,o){est[id]={...o,t:Math.max(Date.now(),(est[id]?.t||0)+1)};sujo=true;gravaLocal();agenda(o.k==='pos'?Math.max(4000,ultEnvio+45000-Date.now()):2500)}
let ultEnvio=0,tAte=0,versao=null;function agenda(ms){const a=Date.now()+ms;if(tAte>Date.now()&&tAte<=a)return;clearTimeout(tSync);tAte=a;tSync=setTimeout(sync,ms)}
function gravaLocal(){const c={est:structuredClone(est),sujo};gravando=gravando.catch(()=>{}).then(()=>kv('put',c,'estado')).catch(()=>aviso('Não consegui salvar neste aparelho. Exporte seus grifos.'))}
const ESTS={lendo:'Lendo',ler:'Para ler',lido:'Lidos'};
const posDe=id=>{const p=est['pos:'+id];return p&&!p.del?p:null};
function situ(id){const s=est['st:'+id],p=posDe(id);if(!s||s.del)return p?'lendo':'ler';return s.v==='ler'&&p&&p.t>s.t?'lendo':s.v}
const itemOk=x=>x&&typeof x==='object'&&Number.isFinite(x.t)&&(x.del||(x.k==='st'&&typeof x.l==='string'&&x.v in ESTS)||(['pos','gr','mk'].includes(x.k)&&typeof x.l==='string'&&Number.isInteger(x.c)&&(x.k!=='gr'||(Number.isInteger(x.i)&&Number.isInteger(x.f)&&typeof x.q==='string'&&Object.hasOwn(CORES,x.cor)))));
function junta(o){let m=false;for(const id in o)if(itemOk(o[id])&&(!est[id]||o[id].t>est[id].t)){est[id]=o[id];m=true}return m}
const api=(m,b)=>{if(b)ultEnvio=Date.now();return fetch('api/estado',{method:m,keepalive:!!b&&b.dado.length<60000,headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:b&&JSON.stringify(b),signal:AbortSignal.timeout(12000)})};
let ultUso=Date.now(),ultBusca=0,erroSync=false;const diz=t=>{$('#sinc').textContent=t};
function sync(){return sincronizando||=fazSync().finally(()=>{sincronizando=null;if(sujo&&navigator.onLine)agenda(erroSync?60000:3000)})}
async function fazSync(){clearTimeout(tSync);tAte=0;erroSync=false;if(!location.hostname.endsWith('vercel.app')&&location.hostname!=='localhost'){sujo=false;gravaLocal();diz('Salvo neste aparelho');return}diz('Sincronizando…');try{
 if(sujo&&versao!==null){const foto=JSON.stringify(est),w=await api('PUT',{base:versao,dado:b64(await fecha(est))});if(w.ok){versao=(await w.json()).v;sujo=foto!==JSON.stringify(est);gravaLocal();diz('Sincronizado');return}if(w.status!==409)throw 0}
 for(let n=0;n<4;n++){ultBusca=Date.now();const r=await api('GET');if(!r.ok)throw 0;const a=await r.json();versao=a.v;let rem={};if(a.dado)rem=await abre(deB64(a.dado));
  const mudou=junta(rem);const falta=Object.keys(est).some(i=>!rem[i]||est[i].t>rem[i].t);
  if(mudou){gravaLocal();aposJunta()}
  if(!falta){sujo=false;gravaLocal();diz('Sincronizado');return}
  const foto=JSON.stringify(est);const w=await api('PUT',{base:a.v,dado:b64(await fecha(est))});
  if(w.status===409)continue;if(!w.ok)throw 0;versao=(await w.json()).v;sujo=foto!==JSON.stringify(est);gravaLocal();diz('Sincronizado');return}
 throw 0}catch(e){erroSync=true;console.warn('sync',e);diz(navigator.onLine?'Não sincronizou ainda':'Sem internet, salvo aqui')}}
const lista=(k,l)=>Object.entries(est).filter(([,x])=>!x.del&&x.k===k&&(!l||x.l===l)).map(([id,x])=>({id,...x}));
// ---------- estante
const total=l=>l.tam.reduce((a,b)=>a+b,0);
const minCap=(l,c)=>Math.max(1,Math.round(l.min*(l.tam[c]||0)/total(l)));
const hm=m=>{m=Math.max(1,Math.round(m));return m<60?m+' min':Math.floor(m/60)+' h'+(m%60?' '+(m%60)+' min':'')};
function pct(l){const p=posDe(l.id);if(!p)return 0;return Math.min(100,Math.round(100*(l.tam.slice(0,p.c).reduce((a,b)=>a+b,0)+(p.p||0)*(l.tam[p.c]||0))/total(l)))}
function cartao(l,cont){const p=posDe(l.id),n=pct(l),b=el('button',{className:'livro'+(cont?' continuar':'')},el('span',{className:'capa'},l.titulo),el('span',{},...(cont?[el('em',{},'Continuar de onde parou')]:[]),el('b',{},l.titulo),el('small',{},l.autor||''),el('small',{},p?`Capítulo ${p.c+1} de ${l.caps}, ${n}% · faltam ${hm(l.min*(1-n/100))}`:`${l.caps} capítulos, ${l.min<90?l.min+' min':Math.round(l.min/60)+' h'} de leitura`),el('span',{className:'fio',style:'display:block'},el('i',{style:`width:${n}%`}))));b.style.setProperty('--c',TONS[l.area]||'#6b4f3a');b.onclick=()=>irPara('#l/'+l.id);if(cont)return b;const s=el('select',{'aria-label':'Situação de '+l.titulo},...[['ler','Para ler'],['lendo','Lendo'],['lido','Lido']].map(([v,n])=>el('option',{value:v},n)));s.value=situ(l.id);s.onchange=()=>{const v=s.value;poe('st:'+l.id,{k:'st',l:l.id,v});pintaEstante();aviso(`“${l.titulo}” foi para ${ESTS[v]}.`)};return el('div',{className:'ficha'},b,s)}
let aba=null;
function pintaEstante(){const m=$('#livros'),de=k=>indice.filter(l=>situ(l.id)===k);if(!aba)aba=de('lendo').length?'lendo':'ler';m.replaceChildren();
 const rec=l=>posDe(l.id)?.t||0,ult=de('lendo').filter(rec).sort((a,b)=>rec(b)-rec(a))[0];if(ult)m.append(el('div',{style:'margin-top:16px'},cartao(ult,true)));
 m.append(el('div',{className:'abas est'},...Object.entries(ESTS).map(([k,n])=>el('button',{className:k===aba?'sel':'','aria-pressed':String(k===aba),onclick:()=>{aba=k;pintaEstante()}},`${n} (${de(k).length})`))));
 const ls=de(aba);if(!ls.length)m.append(el('p',{className:'vazio'},{lendo:'Nada em leitura. Abra uma apostila em Para ler.',ler:'Nenhuma apostila na fila.',lido:'Quando terminar uma apostila, ela aparece aqui.'}[aba]));
 for(const a of [...new Set(indice.map(l=>l.area))]){const x=ls.filter(l=>l.area===a);if(x.length)m.append(el('h2',{},`${a} (${x.length})`),el('div',{className:'grade'},...x.map(l=>cartao(l))))}}
// ---------- leitor
let L=null,meta=null,C=0,mexeu=false,tPos,livroMem={},pedido=0;
const irPara=h=>{if(location.hash===h)rota();else location.hash=h};
async function rota(){const id=(location.hash.match(/^#l\/(\w+)/)||[])[1],vez=++pedido;salvaPos();fechaG();$('#aviso').hidden=true;if($('#painel').open)$('#painel').close();
 if(!id||!indice.some(l=>l.id===id)){L=meta=null;$('#leitor').hidden=true;$('#estante').hidden=false;document.title='Apostilas';pintaEstante();scrollTo(0,0);sync();return}
 meta=indice.find(l=>l.id===id);let d;try{d=livroMem[id]||=await pega(meta.arq)}catch{aviso('Esta apostila ainda não foi baixada neste aparelho.');location.hash='';return}
 if(vez!==pedido)return;await Promise.race([sync(),new Promise(r=>setTimeout(r,1500))]);if(vez!==pedido)return;
 L=d;$('#estante').hidden=true;$('#leitor').hidden=false;document.title=meta.titulo;const p=posDe(id);mostra(p?.c||0,p);if(!p||situ(id)==='ler')poe('pos:'+id,{k:'pos',l:id,...(p?{c:p.c,b:p.b,fr:p.fr,p:p.p}:{c:0,b:0,fr:0,p:0})})}
function mostra(c,onde){C=Math.max(0,Math.min(c,L.caps.length-1));mexeu=false;const k=L.caps[C],t=$('#texto');const d=new DOMParser().parseFromString(k.h,'text/html');
 d.querySelectorAll('a').forEach(a=>{if(!/^https?:/.test(a.getAttribute('href')||''))a.removeAttribute('href');else{a.target='_blank';a.rel='noopener noreferrer'}});
 t.replaceChildren(el('p',{className:'num'},'Capítulo '+(C+1)),el('h1',{},k.t),el('div',{id:'corpo'},...d.body.childNodes));
 $('#tCap').textContent=k.t;$('#bAnt').disabled=C===0;$('#bProx').disabled=C===L.caps.length-1;pintaGrifos();vaiPos(onde);atual();setTimeout(()=>{if(onde)vaiPos(onde);atual()},60)}
const blocos=()=>[...$('#corpo').children],topo=()=>$('.barra').offsetHeight+8;
function posAgora(){const bs=blocos(),y=topo();if(!bs.length||bs[0].getBoundingClientRect().top>y+40)return{c:C,b:0,fr:0,p:0};let b=bs.findIndex(e=>e.getBoundingClientRect().bottom>y);if(b<0)b=bs.length-1;const r=bs[b].getBoundingClientRect();
 const h=document.documentElement,fim=h.scrollHeight-innerHeight;return{c:C,b,fr:+Math.max(0,Math.min(1,(y-r.top)/(r.height||1))).toFixed(4),p:+(fim>0?Math.min(1,scrollY/fim):1).toFixed(4)}}
function vaiPos(o){if(!o||(!o.b&&!o.fr)){if(!o?.s){scrollTo(0,0);return}}if(o.s){$('#s'+o.s)?.scrollIntoView();return}const e=blocos()[Math.min(o.b,blocos().length-1)];if(e){const r=e.getBoundingClientRect();scrollTo(0,scrollY+r.top+r.height*(o.fr||0)-topo())}}
function salvaPos(){clearTimeout(tPos);if(!L||!mexeu||$('#leitor').hidden)return;const n=posAgora(),id='pos:'+meta.id,a=est[id];if(a&&a.c===n.c&&a.b===n.b&&a.fr===n.fr)return;poe(id,{k:'pos',l:meta.id,...n})}
function atual(){if(!L)return;const n=posAgora(),pc=Math.round(100*(meta.tam.slice(0,C).reduce((a,b)=>a+b,0)+n.p*meta.tam[C])/total(meta));$('#prog').textContent=`${pc}% · faltam ${hm(meta.min*(1-pc/100))} · cap. ${hm(minCap(meta,C)*(1-n.p))}`;$('#bMarca').setAttribute('aria-pressed',String(!!marcaAqui()))}
function fimDoLivro(){if(!L||!mexeu||C<L.caps.length-1||situ(meta.id)==='lido'||fimDoLivro.id===meta.id)return;if(scrollY+innerHeight<document.documentElement.scrollHeight-40)return;const l=meta;fimDoLivro.id=l.id;aviso('Você chegou ao fim.','Marcar como lido',()=>{poe('st:'+l.id,{k:'st',l:l.id,v:'lido'});aviso('Foi para Lidos.')})}
addEventListener('scroll',()=>{if(!L)return;requestAnimationFrame(atual);fimDoLivro();if(mexeu){clearTimeout(tPos);tPos=setTimeout(salvaPos,700)}},{passive:true});
for(const e of['wheel','touchmove','keydown','pointerdown'])addEventListener(e,x=>{if(L&&!x.target?.closest?.('dialog,.barra'))mexeu=true},{passive:true});
function pula(c,o){mexeu=true;salvaPos();fechaG();mostra(c,o);mexeu=true;setTimeout(salvaPos,200);$('#texto').focus({preventScroll:true})}
$('#bAnt').onclick=()=>pula(C-1);$('#bProx').onclick=()=>pula(C+1);$('#bVoltar').onclick=()=>irPara('#');
function aposJunta(){if(!$('#estante').hidden)pintaEstante();if(L&&!$('#leitor').hidden){if(getSelection().isCollapsed)pintaGrifos();atual();const p=posDe(meta.id),n=posAgora();if(p&&p.t>(aposJunta.t||0)&&(p.c!==n.c||Math.abs(p.b-n.b)>1)){aposJunta.t=p.t;aviso('Você leu em outro aparelho.','Ir para lá',()=>{mostra(p.c,p)})}}}
// ---------- marcador de página
function marcaAqui(){const n=posAgora();return lista('mk',meta.id).find(m=>m.c===n.c&&Math.abs(m.b-n.b)<=1)}
$('#bMarca').onclick=()=>{const m=marcaAqui();if(m){poe(m.id,{del:1,k:'mk'});aviso('Marcador removido.')}else{const n=posAgora(),tx=(blocos()[n.b]?.textContent||'').trim().slice(0,110);poe('mk:'+crypto.randomUUID(),{k:'mk',l:meta.id,...n,q:tx});aviso('Página marcada.')}atual()};
// ---------- grifos
let gSel=null,gId=null;
function nos(){const w=document.createTreeWalker($('#corpo'),NodeFilter.SHOW_TEXT),a=[];let p=0,n;while(n=w.nextNode()){a.push([n,p,p+n.length]);p+=n.length}return a}
function desvio(no,o){const r=document.createRange();r.selectNodeContents($('#corpo'));r.setEnd(no,o);return r.toString().length}
function envolve(i,f,cls,id){for(const [n,a,b] of nos()){const s=Math.max(i,a),e=Math.min(f,b);if(s>=e||!n.data.slice(s-a,e-a).trim())continue;const r=document.createRange();r.setStart(n,s-a);r.setEnd(n,e-a);const m=el('mark',{className:cls});if(id)m.dataset.g=id;r.surroundContents(m)}}
function ancora(g,tx){if(tx.slice(g.i,g.f)===g.q)return[g.i,g.f];let best=-1,d=1e9,p=-1;while((p=tx.indexOf(g.q,p+1))>=0)if(Math.abs(p-g.i)<d){d=Math.abs(p-g.i);best=p}return best<0?null:[best,best+g.q.length]}
function pintaGrifos(){const c=$('#corpo');if(!c)return;c.querySelectorAll('mark[data-g]').forEach(m=>m.replaceWith(...m.childNodes));c.normalize();const tx=c.textContent;for(const g of lista('gr',meta.id).filter(g=>g.c===C).sort((a,b)=>a.t-b.t)){const r=ancora(g,tx);if(r)envolve(r[0],r[1],g.cor+(g.nota?' nota':''),g.id)}}
document.addEventListener('selectionchange',()=>{clearTimeout(gBar.t);gBar.t=setTimeout(()=>{const s=getSelection(),c=$('#corpo');if(!L||!s.rangeCount||s.isCollapsed||!c?.contains(s.anchorNode)||!c.contains(s.focusNode)){if(gSel&&!$('#painel').open)fechaG();return}
 const r=s.getRangeAt(0);let i=desvio(r.startContainer,r.startOffset),q=r.toString(),f=i+q.length;i+=q.length-q.trimStart().length;f-=q.length-q.trimEnd().length;q=q.trim();if(!q)return;gId=null;gSel={i,f,q};gBar()},180)});
function gBar(){const g=gId&&est[gId];$('#gBarra').hidden=false;$('#gApaga').hidden=!g;document.querySelectorAll('.cores button').forEach(b=>b.classList.toggle('sel',g?.cor===b.dataset.c))}
function fechaG(){gSel=gId=null;$('#gBarra').hidden=true}
for(const c in CORES){const b=el('button',{'aria-label':'Grifar de '+CORES[c].toLowerCase()},el('i',{style:`background:var(--${c})`}));b.dataset.c=c;b.onclick=()=>{if(gId){const {t,...g}=est[gId];poe(gId,{...g,cor:c})}else if(gSel)cria(c);pintaGrifos();getSelection().removeAllRanges();fechaG()};$('.cores').append(b)}
function cria(cor){const id='gr:'+crypto.randomUUID();let s=0;const tx=$('#corpo'),h=[...tx.querySelectorAll('h2')];for(let k=0;k<h.length;k++)if(desvio(h[k],0)<=gSel.i)s=k+1;poe(id,{k:'gr',l:meta.id,c:C,s,...gSel,cor,nota:'',em:Date.now()});return id}
$('#gBarra').addEventListener('pointerdown',e=>e.preventDefault());
$('#gFecha').onclick=()=>{getSelection().removeAllRanges();fechaG()};
$('#gCopia').onclick=async()=>{const q=gId?est[gId].q:gSel?.q;await copia(q);fechaG()};
$('#gApaga').onclick=()=>{const id=gId,{t,...g}=est[id];poe(id,{del:1,k:'gr'});pintaGrifos();fechaG();aviso('Grifo apagado.','Desfazer',()=>{poe(id,g);pintaGrifos()})};
$('#gNota').onclick=()=>{let id=gId;if(!id&&gSel){id=cria('am');pintaGrifos()}getSelection().removeAllRanges();fechaG();if(id)nota(id)};
function nota(id){const ta=el('textarea',{rows:5,value:est[id].nota||'',placeholder:'Escreva ou dite a sua nota','aria-label':'Nota'});painel('Nota',true,el('p',{className:'rot'},'“'+est[id].q.slice(0,180)+'”'),ta,el('div',{className:'acoes'},el('button',{className:'cheio',onclick:()=>{const {t,...g}=est[id];poe(id,{...g,nota:ta.value.trim()});pintaGrifos();$('#painel').close()}},'Salvar nota')));ta.focus()}
$('#texto').addEventListener('click',e=>{const m=e.target.closest('mark[data-g]');if(m&&getSelection().isCollapsed){gId=m.dataset.g;gSel=null;gBar()}else if(gId)fechaG()});
// ---------- exportar
const dia=()=>{const d=new Date();return`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
async function md(ids){let s=`---\ntipo: grifos\nstatus: ok\natualizado: ${dia()}\n---\n# Grifos das apostilas\n`;for(const id of ids){const l=indice.find(x=>x.id===id),gs=lista('gr',id).sort((a,b)=>a.c-b.c||a.i-b.i);if(!gs.length)continue;const d=livroMem[id]||=await pega(l.arq);s+=`\n## ${l.titulo}${l.autor?' ('+l.autor+')':''}\n`;let c=-1,sec=-1;for(const g of gs){if(g.c!==c){c=g.c;sec=0;s+=`\n### Capítulo ${c+1}: ${d.caps[c]?.t||''}\n`}if(g.s&&g.s!==sec){sec=g.s;s+=`\n#### ${d.caps[c]?.s[sec-1]||''}\n`}s+=`\n> ${g.q.replace(/\s*\n\s*/g,'\n> ')}\n`;if(g.nota)s+=`\n**Nota:** ${g.nota}\n`}}return s}
async function copia(t){try{await navigator.clipboard.writeText(t);aviso('Copiado.')}catch{const a=el('textarea',{value:t});($('#painel').open?$('#painel'):document.body).append(a);a.select();const ok=document.execCommand('copy');a.remove();aviso(ok?'Copiado.':'O navegador bloqueou a cópia.')}}
async function baixa(nome,t,tipo){const f=new File([t],nome,{type:tipo});if(matchMedia('(pointer:coarse)').matches&&navigator.canShare?.({files:[f]})){try{await navigator.share({files:[f]});return}catch(e){if(e.name==='AbortError')return}}const u=URL.createObjectURL(f),a=el('a',{href:u,download:nome});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),5000)}
function acoesGrifos(ids,nome){return el('div',{className:'acoes'},el('button',{className:'cheio',onclick:async()=>copia(await md(ids))},'Copiar tudo'),el('button',{className:'linha',onclick:async()=>baixa(`Grifos - ${nome}.md`,await md(ids),'text/markdown')},'Baixar para o Obsidian'))}
function cartoesGrifo(gs,d){let c=-1;return gs.sort((a,b)=>a.c-b.c||a.i-b.i).flatMap(g=>{const r=[];if(g.c!==c){c=g.c;r.push(el('h3',{},`Capítulo ${c+1}${d?': '+d.caps[c].t:''}`))}r.push(el('div',{className:'gr '+g.cor},el('button',{onclick:()=>vaiGrifo(g)},g.q),...(g.nota?[el('p',{},g.nota)]:[])));return r})}
async function vaiGrifo(g){$('#painel').close();if(meta?.id!==g.l){irPara('#l/'+g.l);for(let i=0;i<60&&!(L&&meta?.id===g.l&&!$('#leitor').hidden);i++)await new Promise(r=>setTimeout(r,100));await new Promise(r=>setTimeout(r,120))}pula(g.c);setTimeout(()=>document.querySelector(`mark[data-g="${g.id}"]`)?.scrollIntoView({block:'center'}),90)}
$('#bGrTodos').onclick=()=>{const gs=lista('gr'),ids=indice.map(l=>l.id).filter(i=>gs.some(g=>g.l===i));painel('Todos os grifos',false,...(ids.length?[acoesGrifos(ids,'todas as apostilas')]:[el('p',{className:'vazio'},'Você ainda não grifou nada. Abra uma apostila e selecione um trecho.')]),...ids.flatMap(i=>[el('h2',{},indice.find(l=>l.id===i).titulo),...cartoesGrifo(gs.filter(g=>g.l===i))]),el('h3',{},'Cópia de segurança'),el('p',{className:'rot'},'Guarda grifos, notas, marcadores e onde você parou.'),el('div',{className:'acoes'},el('button',{className:'linha',onclick:()=>baixa(`apostilas-copia-${dia()}.json`,JSON.stringify({leitor:1,est}),'application/json')},'Salvar cópia'),el('button',{className:'linha',onclick:()=>{const i=el('input',{type:'file',accept:'.json,application/json'});i.onchange=async()=>{try{const o=JSON.parse(await i.files[0].text());if(o.leitor!==1)throw 0;junta(o.est);sujo=true;gravaLocal();sync();pintaEstante();$('#painel').close();aviso('Cópia restaurada.')}catch{aviso('Este arquivo não é uma cópia do leitor.')}};i.click()}},'Restaurar cópia')))};
// ---------- painéis
function painel(t,baixo,...f){const p=$('#painel');p.className=baixo?'baixo':'';$('#pTit').textContent=t;$('#pCorpo').replaceChildren(...f);if(!p.open)p.showModal();p.scrollTop=0}
$('#pFecha').onclick=()=>$('#painel').close();$('#painel').addEventListener('click',e=>{if(e.target===e.currentTarget)e.currentTarget.close()});
function lateral(aba){const ab=[['sum','Sumário'],['mk','Marcadores'],['gr','Grifos']],cor=[],nav=el('div',{className:'abas'},...ab.map(([k,n])=>el('button',{className:k===aba?'sel':'',onclick:()=>lateral(k)},n))),vai=(c,o)=>{$('#painel').close();pula(c,o)};
 if(aba==='sum')L.caps.forEach((k,c)=>{cor.push(el('button',{className:'item'+(c===C?' atual':''),onclick:()=>vai(c)},`${c+1}. ${k.t}`,el('small',{},` · ${hm(minCap(meta,c))}`)));if(c===C)k.s.forEach((s,i)=>cor.push(el('button',{className:'item sub',onclick:()=>vai(c,{s:i+1})},s)))});
 if(aba==='mk'){const m=lista('mk',meta.id).sort((a,b)=>a.c-b.c||a.b-b.b);m.forEach(x=>cor.push(el('button',{className:'item',onclick:()=>vai(x.c,x)},x.q,el('small',{},`Capítulo ${x.c+1}`))));if(!m.length)cor.push(el('p',{className:'vazio'},'Nenhuma página marcada. Toque na fita, no alto da tela.'))}
 if(aba==='gr'){const g=lista('gr',meta.id);if(g.length)cor.push(acoesGrifos([meta.id],meta.titulo),...cartoesGrifo(g,L));else cor.push(el('p',{className:'vazio'},'Nenhum grifo. Selecione um trecho do texto e escolha a cor.'))}
 painel(meta.titulo,false,nav,...cor)}
$('#bSum').onclick=()=>lateral('sum');
function ajustes(){const op=(k,o)=>el('div',{className:'op'},...o.map(([v,n])=>el('button',{className:pref[k]===v?'sel':'','aria-pressed':String(pref[k]===v),onclick:()=>muda(k,v)},n)));
 const r=t=>el('span',{className:'rot'},t);painel('Aparência',true,r('Cor da página'),op('tema',[['claro','Claro'],['sepia','Sépia'],['escuro','Escuro']]),r('Tamanho da letra'),el('div',{className:'op'},el('button',{'aria-label':'Diminuir letra',onclick:()=>muda('fs',Math.max(14,pref.fs-1))},'A−'),el('button',{disabled:true},pref.fs+''),el('button',{'aria-label':'Aumentar letra',onclick:()=>muda('fs',Math.min(34,pref.fs+1))},'A+')),r('Tipo de letra'),op('ff',[['serif','De livro'],['sans','Reta']]),r('Espaço entre linhas'),op('lh',[[1.45,'Menor'],[1.65,'Médio'],[1.9,'Maior']]),r('Largura do texto no computador'),op('lg',[[32,'Estreita'],[38,'Média'],[48,'Larga']]))}
function muda(k,v){const p=L&&posAgora();pref[k]=v;aplicaPref();if(p)vaiPos(p);ajustes();atual()}
$('#bAj').onclick=$('#bAjE').onclick=ajustes;
// ---------- busca
const simples=s=>{let r='';for(const c of s){const n=c.normalize('NFD')[0].toLowerCase();r+=n.length===c.length?n:c}return r};
$('#bBusca').onclick=()=>{const i=el('input',{type:'search',placeholder:'Palavra ou frase','aria-label':'Buscar nesta apostila'}),out=el('div'),tx=L.caps.map(k=>k._x||=new DOMParser().parseFromString(k.h,'text/html').body.textContent);let t;
 i.oninput=()=>{clearTimeout(t);t=setTimeout(()=>{out.replaceChildren();const q=simples(i.value.trim());if(q.length<2)return;let n=0;tx.forEach((x,c)=>{const s=simples(x);let p=-1;while((p=s.indexOf(q,p+1))>=0){n++;if(n>100)continue;const a=p;out.append(el('button',{className:'item',onclick:()=>{$('#painel').close();pula(c);document.querySelectorAll('.achado').forEach(m=>m.replaceWith(...m.childNodes));envolve(a,a+q.length,'achado');setTimeout(()=>$('.achado')?.scrollIntoView({block:'center'}),90)}},'…'+x.slice(Math.max(0,a-40),a),el('b',{},x.slice(a,a+q.length)),x.slice(a+q.length,a+q.length+60)+'…',el('small',{},`Capítulo ${c+1}`)))}});out.prepend(el('p',{className:'rot'},n?`${n} ${n===1?'resultado':'resultados'}${n>100?', mostrando os 100 primeiros':''}`:'Nada encontrado.'))},200)};painel('Buscar',false,i,out);i.focus()};
// ---------- aviso
function aviso(t,b,f){const a=$('#aviso');a.hidden=false;a.firstChild.textContent=t;const x=a.lastChild;x.hidden=!b;x.textContent=b||'';x.onclick=()=>{a.hidden=true;f()};if($('#painel').open)$('#painel').append(a);else document.body.append(a);clearTimeout(aviso.t);aviso.t=setTimeout(()=>a.hidden=true,b?9000:2600)}
$('#painel').addEventListener('close',()=>document.body.append($('#aviso')));
// ---------- início
async function entra(){indice=await pega('indice.bin');$('#porta').hidden=true;const s=await kv('get','estado');if(s){est=s.est||{};sujo=s.sujo}navigator.storage?.persist?.().catch(()=>{});addEventListener('hashchange',rota);await rota();guardaOffline()}
async function guardaOffline(){if(!('caches'in self))return;try{const c=await caches.open('livros');for(const l of indice)if(!await c.match('livros/'+l.arq))await c.add('livros/'+l.arq);const ok=new Set(indice.map(l=>l.arq));for(const r of await c.keys()){const n=r.url.split('/').pop();if(n.endsWith('.bin')&&n!=='indice.bin'&&!ok.has(n))await c.delete(r)}}catch{}}
$('#fPorta').onsubmit=async e=>{e.preventDefault();const b=e.target.querySelector('button');b.disabled=true;$('#erro').textContent='Abrindo…';try{const s=$('#senha').value,k=await deriva(s);chave=k.chave;token=k.token;await pega('indice.bin');await kv('put',k,'chave');$('#senha').value='';$('#erro').textContent='';await entra()}catch(x){$('#erro').textContent=x?.name==='OperationError'?'Senha errada. Tente de novo.':'Não consegui abrir. Confira a internet e tente de novo.'}b.disabled=false};
addEventListener('visibilitychange',()=>{if(!chave||!indice.length)return;if(document.hidden){salvaPos();if(sujo)sync()}else sync()});addEventListener('pagehide',salvaPos);addEventListener('online',()=>chave&&sync());
setInterval(()=>{if(chave&&indice.length&&!document.hidden&&Date.now()-ultUso<600000&&(!L||Date.now()-ultBusca>120000))sync()},30000);
for(const e of['pointerdown','wheel','keydown','touchstart'])addEventListener(e,()=>{const v=ultUso;ultUso=Date.now();if(ultUso-v>600000&&chave&&indice.length)sync()},{passive:true});
addEventListener('pageshow',()=>{if(chave&&indice.length)sync()});addEventListener('focus',()=>{if(chave&&indice.length&&Date.now()-ultBusca>5000)sync()});$('#sinc').onclick=()=>sync();
aplicaPref();
(async()=>{try{await abreBd();const k=await kv('get','chave');if(k){chave=k.chave;token=k.token;try{await entra();return}catch(e){if(e?.name==='OperationError')await kv('delete','chave');else throw e}}}catch(e){console.error(e);$('#erro').textContent='Não consegui abrir os dados. Confira a internet e recarregue.'}$('#porta').hidden=false;$('#senha').focus()})();
if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});

// toque na figura: abre em tela cheia (toque de novo fecha)
document.addEventListener('click',e=>{const i=e.target.closest&&e.target.closest('#texto img');if(i){e.preventDefault();i.classList.toggle('zoom')}});
