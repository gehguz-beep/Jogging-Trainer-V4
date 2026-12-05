'use strict';
/* ===== Helfer ===== */
const $=s=>document.querySelector(s),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const shuffle=a=>a.map(x=>[Math.random(),x]).sort((p,q)=>p[0]-q[0]).map(x=>x[1]);
const opt=(s,a)=>$(s).innerHTML=a.map(x=>{const[v,l]=[].concat(x);return`<option value="${v}">${l||v}</option>`}).join('');
const setStatus=t=>$('#status').textContent=t;
const log=t=>{const d=$('#log');d.insertAdjacentHTML('afterbegin',`<div>${t}</div>`);while(d.children.length>6)d.lastChild.remove()};
const mic=on=>{$('#mic').classList.toggle('on',!!on);$('#mic').textContent=on?'🎤 Ich höre zu …':'🔇 Pause'};
const show=id=>{document.querySelectorAll('.view').forEach(v=>v.classList.toggle('hidden',v.id!==id));$('#stop').classList.toggle('hidden',id!=='live')};
let tok=0,wl=null,watchId=null,tmr=null;const alive=t=>t===tok;

/* ===== Befehle ===== */
const CMDS={stop:/\b(stopp|stop|beenden)\b/,repeat:/wiederhol|nochmal|repeat/,next:/\b(weiter|nächste|next|überspringen)\b/,status:/\bstatus\b/,pos:/stellung/,opp:/gegner/,sol:/lösung/,resign:/aufgeben/,hint:/\btipp\b|hinweis/,loc:/standort|wo bin ich/,heal:/heil|trank/,inv:/rucksack|inventar/,quest:/quest|auftrag/};
const cmd=t=>Object.keys(CMDS).find(k=>CMDS[k].test(t));

/* ===== Sprache: Ausgabe (TTS) + Eingabe (STT) mit automatischem Neustart ===== */
const V={speaking:0,rec:null,
 say(txt){const tk=tok;log('🔊 '+txt);setStatus(txt);return new Promise(res=>{
  if(!window.speechSynthesis)return res();
  this.speaking++;try{this.rec&&this.rec.abort()}catch(e){}
  const parts=txt.match(/[^.!?]+[.!?]*/g)||[txt];let i=0;
  const done=()=>{this.speaking=Math.max(0,this.speaking-1);res()};
  const next=()=>{if(i>=parts.length||tk!==tok)return done();
   const u=new SpeechSynthesisUtterance(parts[i++]);u.lang='de-DE';u.rate=1.05;
   const vs=speechSynthesis.getVoices(),v=vs.find(v=>v.lang.replace('_','-')==='de-DE')||vs.find(v=>/^de/.test(v.lang));if(v)u.voice=v;
   let f=0;const go=()=>{if(!f){f=1;clearTimeout(h);next()}};
   const h=setTimeout(go,u.text.length*120+3000); /* Fallback, falls onend ausbleibt */
   u.onend=u.onerror=go;speechSynthesis.speak(u)};
  next()})},
 async listen(lang='de-DE'){
  while(this.speaking)await sleep(150); /* nie zuhören, während gesprochen wird */
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!SR){setStatus('Spracherkennung nicht verfügbar – bitte Chrome nutzen.');await sleep(3000);return[]}
  return new Promise(res=>{const r=this.rec=new SR();r.lang=lang;r.maxAlternatives=3;let out=[];
   r.onresult=e=>{out=[...e.results[0]].map(a=>a.transcript.toLowerCase())};
   r.onerror=e=>{if(/not-allowed|service-not-allowed/.test(e.error)){alert('Mikrofon-Zugriff blockiert – bitte in Chrome erlauben.');stopAll()}};
   r.onend=()=>{mic(0);res(out)}; /* Pausen/Fehler enden hier mit [] – die Schleifen starten neu */
   mic(1);try{r.start()}catch(e){mic(0);res([])}})}
};
/* Hört, bis etwas erkannt wird; liefert {c:Befehl} | {m:Zug} | {a:Antworten} */
async function hear(t,g,lang){let a;
 do{a=await V.listen(lang);if(!alive(t))return{c:'dead'};if(!a.length)await sleep(300)}while(!a.length);
 log('🎤 '+a[0]);const c=a.map(cmd).find(Boolean);if(c)return{c,a};
 if(g){const ps=a.map(x=>parseMove(x,g)),m=ps.find(x=>x&&!x.amb);if(m)return{m};
  await V.say(ps.some(x=>x)?'Nicht eindeutig. Nenne Ausgangsfeld und Zielfeld.':'Das habe ich nicht verstanden oder der Zug ist nicht erlaubt.');return{c:'again'}}
 return{a}}
const quit=r=>r.c==='dead'||(r.c==='stop'&&(stopAll(),true));

/* ===== Wake Lock, Start, Stopp ===== */
async function lock(){try{wl=await navigator.wakeLock.request('screen')}catch(e){log('Wake Lock nicht verfügbar')}}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!$('#live').classList.contains('hidden'))lock()});
function stopAll(silent){tok++;speechSynthesis.cancel();try{V.rec&&V.rec.abort()}catch(e){}V.speaking=0;clearInterval(tmr);
 if(watchId!=null)navigator.geolocation.clearWatch(watchId);watchId=null;if(wl){wl.release().catch(()=>{});wl=null}if(!silent)show('menu')}
async function begin(fn,hint,radar){stopAll(1);const t=tok;show('live');$('#hint').textContent=hint;$('#radar').classList.toggle('hidden',!radar);$('#log').innerHTML='';$('#loc').textContent='';$('#board').classList.add('hidden');$('#bt').classList.add('hidden');
 await lock();try{await fn(t)}catch(e){log('⚠ '+e.message);console.error(e)}}
const needChess=()=>typeof Chess!=='undefined'||(alert('Schach-Bibliothek fehlt – bitte einmal mit Internet öffnen.'),false);

/* ===== 1) SCHUL-TRAINER ===== */
/* [Frage, Musterlösung, Schlüsselwörter, nötige Treffer, 'e' = Antwort auf Englisch] */
const DATA={
Geschichte:{'Industrielle Revolution':[
 ['Welche Erfindung von James Watt trieb im 18. Jahrhundert die ersten Fabriken an?','Die Dampfmaschine. Sie lieferte Energie unabhängig von Wasserkraft und trieb Fabriken, Lokomotiven und Schiffe an.',['dampf']],
 ['In welchem Land begann die Industrielle Revolution?','In England, genauer in Großbritannien, um 1760. Dort gab es Kohle, Kapital und Kolonien als Absatzmärkte.',['england','britannien','großbritannien','grossbritannien']],
 ['Wie nennt man die neue Klasse der Fabrikarbeiter im 19. Jahrhundert?','Das Proletariat, auch Arbeiterklasse genannt. Sie besaß keine Produktionsmittel und lebte vom Lohn.',['proletar','arbeiterklasse']],
 ['Nenne zwei Folgen der Industrialisierung für die Städte.','Landflucht und schnelles Städtewachstum, dazu Wohnungsnot, Elendsviertel und Umweltverschmutzung.',['landflucht','urbanis','wohnungs','verschmutz','slum','elend','bevölkerung'],2],
 ['Welche Bedeutung hatte die Eisenbahn für die Industrialisierung?','Sie transportierte Waren, Rohstoffe und Menschen schnell und billig, verband Märkte und förderte Kohle- und Stahlindustrie.',['transport','waren','markt','kohle','stahl','verkehr','rohstoff'],2]]},
Biologie:{'Zelle und Genetik':[
 ['In welchem Zellorganell findet die Zellatmung statt?','In den Mitochondrien. Sie gelten als Kraftwerke der Zelle und stellen Energie in Form von ATP bereit.',['mitochondri']],
 ['Welches Zellorganell enthält die Erbinformation?','Der Zellkern. In ihm liegen die Chromosomen mit der DNA.',['zellkern','kern']],
 ['Welche Ausgangsstoffe braucht die Fotosynthese?','Kohlenstoffdioxid und Wasser, dazu Lichtenergie. Es entstehen Traubenzucker und Sauerstoff.',['kohlenstoffdioxid','kohlendioxid','co2','wasser','licht'],2],
 ['Woraus bestehen Chromosomen und wo liegen sie?','Chromosomen bestehen aus DNA und Proteinen und liegen im Zellkern.',['dna','dns','d n a','erbgut','erbinformation']],
 ['Wie viele Chromosomen hat eine menschliche Körperzelle?','46 Chromosomen, also 23 Paare.',['46','sechsundvierzig','23']]]},
Englisch:{'Grammatik und Vokabeln':[
 ['Welche Zeitform beschreibt Handlungen mit Bezug zur Gegenwart, zum Beispiel I have lived here for ten years?','Das Present Perfect, gebildet mit have oder has und dem Partizip Perfekt.',['perfect']],
 ['What is the past participle of the verb to go?','Gone. Zum Beispiel: She has gone home.',['gone'],1,'e'],
 ['How do you say Umwelt in English?','Environment.',['environment'],1,'e'],
 ['What are the comparative and the superlative of good?','Better and best.',['better','best'],2,'e'],
 ['Translate into English: Ich bin gestern ins Kino gegangen.','I went to the cinema yesterday.',['went','cinema','movies','yesterday'],2,'e']]}};

DATA.Geschichte['Weimarer Republik']=[
 ['In welchem Jahr wurde die Weimarer Republik ausgerufen?','1918, am 9. November, nach dem Ende des Kaiserreichs.',['1918']],
 ['Was löste 1923 die Hyperinflation aus?','Die Ruhrbesetzung durch Frankreich und Belgien, dazu Reparationen und das massenhafte Drucken von Geld.',['ruhr','besetzung','reparation','geld']],
 ['Wie hieß der Friedensvertrag von 1919 nach dem Ersten Weltkrieg?','Der Versailler Vertrag. Deutschland musste Gebiete abtreten, Reparationen zahlen und die Kriegsschuld anerkennen.',['versailles']],
 ['Wie nennt man die Wirtschaftskrise ab 1929?','Die Weltwirtschaftskrise, ausgelöst durch den Börsencrash in New York am Schwarzen Donnerstag.',['weltwirtschaft','börsencrash','schwarz','wirtschaftskrise']],
 ['Wann wurde Adolf Hitler zum Reichskanzler ernannt?','Am 30. Januar 1933 durch Reichspräsident Hindenburg.',['1933','januar']]];
DATA.Biologie['Ökologie']=[
 ['Wie heißt eine Beziehung, von der beide Partner profitieren?','Symbiose.',['symbiose','mutualismus']],
 ['Wie nennt man Lebewesen, die aus anorganischen Stoffen selbst organische herstellen?','Produzenten, zum Beispiel Pflanzen durch Fotosynthese.',['produzent','autotroph']],
 ['Was ist eine Nahrungskette?','Eine Abfolge von Lebewesen, die sich voneinander ernähren: Produzent, Konsument, Destruent.',['produzent','konsument','destruent','ernähr','fress'],2],
 ['Was versteht man unter einem Ökosystem?','Einen Lebensraum, das Biotop, mit seiner Lebensgemeinschaft, der Biozönose, und deren Wechselwirkungen.',['biotop','biozönose','lebensraum','lebensgemeinschaft']],
 ['Welches Gas ist hauptverantwortlich für den menschengemachten Klimawandel?','Kohlenstoffdioxid, vor allem aus der Verbrennung fossiler Brennstoffe.',['kohlenstoffdioxid','kohlendioxid','co2','c o 2']]];
DATA.Englisch['Unregelmäßige Verben']=[
 ['What is the past tense of to buy?','Bought.',['bought'],1,'e'],['What is the past participle of to write?','Written.',['written'],1,'e'],
 ['What is the past tense of to swim?','Swam.',['swam'],1,'e'],['What is the past participle of to take?','Taken.',['taken'],1,'e'],
 ['What are past tense and past participle of to teach?','Taught and taught.',['taught'],1,'e']];

async function school(t,grade,subj,topic,cnt){
 let qs=shuffle(topic.startsWith('★')?Object.values(DATA[subj]).flat():DATA[subj][topic]).slice(0,cnt),score=0;const total=qs.length;
 await V.say(`Klasse ${grade}, ${subj}, ${topic}. ${total} Fragen. Befehle: Tipp, Wiederholen, Weiter, Stopp.`);
 for(let rd=0;rd<2&&qs.length&&alive(t);rd++){const miss=[];
  if(rd)await V.say(`Wiederholung: ${qs.length} Fragen, die noch nicht saßen.`);
  for(let i=0;i<qs.length&&alive(t);i++){const it=qs[i],[q,sol,kw,need=1,lg]=it;await V.say(`Frage ${i+1}. ${q}`);
   while(alive(t)){
    const r=await hear(t,null,lg==='e'?'en-US':'de-DE');if(quit(r))return;
    if(r.c==='repeat'){await V.say(q);continue}
    if(r.c==='hint'){await V.say('Tipp: Das gesuchte Wort beginnt mit '+kw[0].slice(0,3).split('').join(' ')+'.');continue}
    if(r.c==='next'){miss.push(it);await V.say('Übersprungen. Lösung: '+sol);break}
    if(!r.a)continue;
    const ok=kw.filter(k=>r.a.join(' ').includes(k)).length>=need;if(ok&&!rd)score++;if(!ok&&!rd)miss.push(it);
    await V.say(ok?'Richtig!':'Falsch.');await V.say('Musterlösung: '+sol);break}
   await sleep(500)}
  qs=miss}
 if(alive(t)){await V.say(`Geschafft! ${score} von ${total} beim ersten Versuch richtig.`);stopAll()}}

/* ===== 2) BLINDSCHACH ===== */
const GL={k:'♚',q:'♛',r:'♜',b:'♝',n:'♞',p:'♟'};let blind=0,CUR={};
function drawBoard(g,last,flip){CUR={g,last,flip};const B=$('#board');$('#bt').classList.toggle('hidden',!g);B.classList.toggle('hidden',blind||!g);if(!g||blind)return;
 const bd=g.board();let h='';
 for(let r=0;r<8;r++)for(let c=0;c<8;c++){const i=flip?7-r:r,j=flip?7-c:c,x=bd[i][j],n='abcdefgh'[j]+(8-i);
  h+=`<div class="sq ${(i+j)%2?'d':'l'}${last&&(last.from===n||last.to===n)?' hl':''}">${r===7?`<small class="f">${'abcdefgh'[j]}</small>`:''}${c===0?`<small class="r">${8-i}</small>`:''}${x?`<b class="${x.color}">${GL[x.type]}\uFE0E</b>`:''}</div>`}
 B.innerHTML=h}
const PN={p:'Bauer',n:'Springer',b:'Läufer',r:'Turm',q:'Dame',k:'König'},NW=['','eins','zwei','drei','vier','fünf','sechs','sieben','acht'];
const sq=s=>s[0]+' '+NW[+s[1]],side=c=>c==='w'?'Weiß':'Schwarz';
const ck=m=>m.san.endsWith('#')?', Schachmatt':m.san.endsWith('+')?', Schach':'';
function mSpeak(m){if(m.flags.includes('k'))return'kurze Rochade'+ck(m);if(m.flags.includes('q'))return'lange Rochade'+ck(m);
 const pr=m.promotion?' und wandelt in Dame um':'';
 if(m.piece==='p')return(m.captured?`Bauer ${m.from[0]} schlägt auf ${sq(m.to)}`:`Bauer nach ${sq(m.to)}`)+pr+ck(m);
 return`${PN[m.piece]} von ${sq(m.from)}${m.captured?' schlägt auf ':' nach '}${sq(m.to)}`+ck(m)}
function desc(g,c){return(c?[c]:['w','b']).map(col=>{const by={};
 g.board().forEach((r,i)=>r.forEach((x,j)=>{if(x&&x.color===col)(by[x.type]=by[x.type]||[]).push(sq('abcdefgh'[j]+(8-i)))}));
 return side(col)+': '+[...'kqrbnp'].filter(k=>by[k]).map(k=>PN[k]+' '+by[k].join(', ')).join('. ')}).join('. ')}
const same=(a,b)=>a.from===b.from&&a.to===b.to&&(a.promotion||'q')===(b.promotion||'q');
const over=g=>g.in_checkmate()?`Schachmatt! ${side(g.turn()==='w'?'b':'w')} gewinnt.`:g.game_over()?'Remis.':'';

/* Deutsche Sprache -> Zug */
const NUM={eins:1,zwei:2,drei:3,vier:4,fünf:5,fuenf:5,sechs:6,sieben:7,acht:8},LET={ah:'a',be:'b',ce:'c',ze:'c',zeh:'c',de:'d',ef:'f',eff:'f',ge:'g',ha:'h'};
const norm=t=>t.toLowerCase().replace(/[.,!?\-]/g,' ').replace(/\b(eins|zwei|drei|vier|fünf|fuenf|sechs|sieben|acht)\b/g,w=>NUM[w])
 .replace(/\b(ah|be|ce|zeh|ze|de|eff|ef|ge|ha|[a-h])\s*([1-8])\b/g,(m,l,n)=>(LET[l]||l)+n);
function parseMove(raw,g){const t=norm(raw),ms=g.moves({verbose:true});
 if(/rochade/.test(t))return ms.find(m=>m.flags.includes(/lange|gro(ß|ss)/.test(t)?'q':'k'))||null;
 const s=t.match(/[a-h][1-8]/g);if(!s)return null;
 const p=/springer|pferd/.test(t)?'n':/l(ä|ae)ufer/.test(t)?'b':/turm/.test(t)?'r':/dame|königin/.test(t)?'q':/könig/.test(t)?'k':'p';
 let c=s.length>1?ms.filter(m=>m.from===s[0]&&m.to===s[1]):ms.filter(m=>m.to===s[0]&&m.piece===p);
 if(c.length>1&&c.every(m=>m.promotion))c=c.filter(m=>m.promotion==='q'); /* Umwandlung immer in Dame */
 return c.length===1?c[0]:c.length?{amb:1}:null}
const doMove=(g,m)=>g.move({from:m.from,to:m.to,promotion:m.promotion});
const bySan=(g,s)=>g.moves({verbose:true}).find(m=>m.san.replace(/[+#]/,'')===s.replace(/[+#]/,''));

/* Modus A: Eröffnungen (SAN-Linien, Du ziehst abwechselnd mit der App) */
const OPEN=[['Italienische Partie','e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6'],['Spanische Partie','e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7'],
 ['Sizilianische Verteidigung, Najdorf','e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6'],['Französische Verteidigung','e4 e6 d4 d5 Nc3 Nf6 Bg5 Be7 e5'],['Damengambit','d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O']];
async function openings(t){
 await V.say('Eröffnungs-Trainer. Sage Züge so: Springer f3, Bauer e4 oder kurze Rochade. Befehle: Wiederholen, Weiter, Stopp.');
 for(const[name,line]of shuffle(OPEN)){
  if(!alive(t))return;const L=line.split(' '),g=new Chess(),hist=[];let p=0;const k=2+(Math.random()<.5?0:1);
  for(;p<k;p++){const m=bySan(g,L[p]);hist.push(`${side(m.color)} spielt ${mSpeak(m)}`);g.move(m.san)}
  const fl=g.turn()==='b';drawBoard(g,null,fl);await V.say(`${name}. ${hist.join(', ')} – wie geht es weiter?`);
  while(p<L.length&&alive(t)){
   const r=await hear(t,g);if(quit(r))return;
   if(r.c==='repeat'){await V.say('Bisher: '+hist.join(', '));continue}
   if(r.c==='next')break;
   if(r.c==='again'||!r.m)continue;
   const e=bySan(g,L[p]),ok=same(r.m,e);
   hist.push(`${side(e.color)} spielt ${mSpeak(e)}`);g.move(e.san);p++;drawBoard(g,e,fl);
   let txt=ok?'Richtig! ':`Nicht ganz. Die Buch-Fortsetzung ist ${mSpeak(e)}. `;
   if(p<L.length){const m=bySan(g,L[p]);hist.push(`${side(m.color)} spielt ${mSpeak(m)}`);g.move(m.san);p++;drawBoard(g,m,fl);txt+=`Darauf folgt ${mSpeak(m)}. Und jetzt?`}
   await V.say(txt)}
  if(alive(t))await V.say('Diese Eröffnung ist durch. Die nächste folgt.')}
 if(alive(t)){await V.say('Alle Eröffnungen geschafft.');stopAll()}}

/* Modus B: Taktik-Aufgaben [Ziel, FEN, Lösung] */
const PUZ=[['Matt in einem Zug','6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1','Rd8#'],
 ['Matt in einem Zug','r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4','Qxf7#'],
 ['Gewinne Material durch eine Gabel','r3k3/8/8/3N4/8/8/8/6K1 w - - 0 1','Nc7+'],
 ['Matt in einem Zug','6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1','Nf7#'],
 ['Gewinne die Dame durch einen Spieß','8/8/8/8/q2k4/8/8/6KR w - - 0 1','Rh4+']];
async function puzzles(t){
 await V.say('Taktik-Aufgaben. Befehle: Wiederholen, Lösung, Weiter, Stopp.');
 for(const[goal,fen,sol]of shuffle(PUZ)){
  if(!alive(t))return;const g=new Chess(fen),s=g.move(sol.replace(/[+#]/,''));g.undo();
  const intro=`${goal}. ${desc(g)}. ${side(g.turn())} ist am Zug.`;drawBoard(g,null,g.turn()==='b');await V.say(intro);let tries=0;
  while(alive(t)){
   const r=await hear(t,g);if(quit(r))return;
   if(r.c==='repeat'){await V.say(intro);continue}
   if(r.c==='next')break;
   if(r.c==='sol'){await V.say('Die Lösung ist '+mSpeak(s));break}
   if(r.c==='again'||!r.m)continue;
   if(same(r.m,s)){doMove(g,s);drawBoard(g,s,g.turn()==='w');await V.say('Richtig! '+mSpeak(s));break}
   if(++tries>=2){await V.say('Leider falsch. Die Lösung ist '+mSpeak(s));break}
   await V.say('Falsch, versuche es nochmal.')}
  await sleep(600)}
 if(alive(t)){await V.say('Alle Aufgaben durch.');stopAll()}}

/* Modus C: Freie Partie – kleine Minimax-KI */
const VAL={p:100,n:320,b:330,r:500,q:900,k:0};
function evalG(g){let s=0;g.board().forEach((r,i)=>r.forEach((x,j)=>{if(!x)return;let v=VAL[x.type];
 if(x.type==='p')v+=(x.color==='w'?6-i:i-1)*8;
 if('pnb'.includes(x.type))v+=(4-Math.max(Math.abs(j-3.5),Math.abs(i-3.5)))*6;
 s+=x.color==='w'?v:-v}));return s}
function search(g,d,a,b,max){if(!d)return evalG(g);const ms=g.moves({verbose:true});
 if(!ms.length)return g.in_checkmate()?(max?-99999-d:99999+d):0;
 ms.sort((x,y)=>(y.captured?1:0)-(x.captured?1:0));let best=max?-1e9:1e9;
 for(const m of ms){doMove(g,m);const v=search(g,d-1,a,b,!max);g.undo();
  if(max){best=Math.max(best,v);a=Math.max(a,v)}else{best=Math.min(best,v);b=Math.min(b,v)}if(b<=a)break}
 return best}
function pick(g,d,rnd){const w=g.turn()==='w',ms=g.moves({verbose:true});
 if(Math.random()<rnd)return ms[Math.floor(Math.random()*ms.length)];
 let best=null,bv=w?-1e9:1e9;
 for(const m of shuffle(ms)){doMove(g,m);const v=search(g,d-1,-1e9,1e9,!w);g.undo();if(w?v>bv:v<bv){bv=v;best=m}}
 return best}
async function freeGame(t,lvl){
 const g=new Chess(),cfg={Leicht:[1,.3],Mittel:[2,0],Schwer:[3,0]}[lvl];let last='';drawBoard(g);
 await V.say(`Freie Partie, Stufe ${lvl}. Du spielst Weiß. Sage zum Beispiel Bauer e4 oder Springer f3. Mit Stellung höre ich deine Figuren auf, mit Gegner die gegnerischen. Weitere Befehle: Wiederholen, Aufgeben, Stopp.`);
 while(alive(t)){
  const r=await hear(t,g);if(quit(r))return;
  if(r.c==='again')continue;
  if(r.c==='pos'){await V.say(desc(g,'w'));continue}
  if(r.c==='opp'){await V.say(desc(g,'b'));continue}
  if(r.c==='repeat'){await V.say(last||'Noch kein Zug gespielt.');continue}
  if(r.c==='resign'){await V.say('Du hast aufgegeben.');return stopAll()}
  if(!r.m)continue;
  const u=doMove(g,r.m);drawBoard(g,u);let end=over(g);last=`Du spielst ${mSpeak(u)}. `;
  if(!end){setStatus('Computer denkt …');await sleep(60);const m=pick(g,cfg[0],cfg[1]);doMove(g,m);drawBoard(g,m);last+=`Ich spiele ${mSpeak(m)}. `;end=over(g)}
  await V.say(last+end);if(end)return stopAll()}}

/* ===== 3) MANHUNT + PvE (GPS, Standort, optionale Wege/Wände) ===== */
const DIRS=['Norden','Nordosten','Osten','Südosten','Süden','Südwesten','Westen','Nordwesten'];
const dm=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y),ll=(O,la,lo)=>({x:(lo-O.lo)*O.mx,y:(la-O.la)*110540});
/* Stadt/Straße: 1 Abfrage (~1 KB), danach aus dem Speicher */
async function geocode(la,lo){const k='geo'+la.toFixed(3)+lo.toFixed(3);
 try{if(localStorage[k])return JSON.parse(localStorage[k]);
  const a=(await(await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&accept-language=de&lat=${la}&lon=${lo}`)).json()).address||{};
  const v={city:a.city||a.town||a.village||a.municipality||a.county||'unbekannter Ort',sub:a.suburb||a.city_district||'',road:a.road||''};localStorage[k]=JSON.stringify(v);return v}catch(e){return null}}
/* Wege (OpenStreetMap) einmalig laden und lokal speichern – für "Hunter nur auf Wegen" */
async function loadWays(la,lo,R){const k='ways'+la.toFixed(3)+lo.toFixed(3)+R;
 try{let j=localStorage[k];if(!j){const q=`[out:json][timeout:25];way(around:${R},${la},${lo})["highway"]["highway"!~"motorway|motorway_link|trunk|trunk_link|construction|proposed|raceway"]["access"!~"private|no"];out geom qt;`;
  const r=await fetch('https://overpass-api.de/api/interpreter',{method:'POST',body:'data='+encodeURIComponent(q)});
  j=JSON.stringify((await r.json()).elements.map(e=>({n:e.nodes,g:e.geometry.map(p=>[+p.lat.toFixed(5),+p.lon.toFixed(5)])})));try{localStorage[k]=j}catch(e){}}
  return JSON.parse(j)}catch(e){return null}}
function graph(W,O){const N={};for(const w of W)for(let i=0;i<w.n.length;i++){const p=ll(O,...w.g[i]),c=N[w.n[i]]=N[w.n[i]]||{x:p.x,y:p.y,a:[]};
 if(i){const q=N[w.n[i-1]],d=dm(q,c);q.a.push([c,d]);c.a.push([q,d])}}return Object.values(N)}
function dijk(G,s){G.forEach(n=>{n.D=1e9;n.P=null});s.D=0;const h=[[0,s]];
 while(h.length){h.sort((a,b)=>b[0]-a[0]);const[d,u]=h.pop();if(d>u.D)continue;for(const[v,w]of u.a)if(d+w<v.D){v.D=d+w;v.P=u;h.push([v.D,v])}}}
const nn=(G,x,y)=>G.reduce((b,n)=>{const d=(n.x-x)**2+(n.y-y)**2;return d<b.d?{n,d}:b},{d:1e18}).n;

async function hunt(t,o){
 let me=null,O=null,H=[],G=null,W=[],cnt=0,done=0,acc=0,city='',php=100,last=Date.now(),lastD=0,P=[],run=0,lr=0,sp=Date.now(),vars=Object.create(null),rk=0,rc=0,t0=Date.now();
 setStatus('Warte auf GPS-Signal …');
 if(!navigator.geolocation)return V.say('Kein GPS verfügbar.');
 watchId=navigator.geolocation.watchPosition(p=>{const{latitude:la,longitude:lo,accuracy:ac}=p.coords;acc=Math.round(ac);
  if(!O)O={la,lo,mx:111320*Math.cos(la*Math.PI/180)};if(me&&ac>60)return;const nm={...ll(O,la,lo),la,lo};if(me){const st=dm(me,nm);if(st>1&&st<50)run+=st}me=nm},
  e=>{log('GPS: '+e.message);if(e.code===1){alert('Standort-Zugriff blockiert – bitte erlauben.');stopAll()}},{enableHighAccuracy:true,maximumAge:0,timeout:20000});
 while(alive(t)&&!me)await sleep(400);if(!alive(t))return;
 const gc=await geocode(me.la,me.lo);city=gc?gc.city+(gc.sub?', '+gc.sub:''):'Ort unbekannt';
 if(o.walls){setStatus('Lade Wege (einmalig, wenige KB) …');W=await loadWays(me.la,me.lo,Math.min(Math.max(Math.round(o.d*1.4),350),900))||[];
  if(W.length){G=graph(W,O);W=W.map(w=>w.g.map(p=>{const q=ll(O,...p);return[q.x,q.y]}))}else await V.say('Wege konnten nicht geladen werden. Die Hunter laufen in Luftlinie.')}
 const spawn=nm=>{let h;
  if(G){const f=n=>Math.abs(dm(n,me)-o.d),c=G.filter(n=>f(n)<o.d*.25),n=c.length?c[Math.floor(Math.random()*c.length)]:G.reduce((b,n)=>f(n)<f(b)?n:b);h={x:n.x,y:n.y,n}}
  else{const a=Math.random()*6.283;h={x:me.x+o.d*Math.sin(a),y:me.y+o.d*Math.cos(a)}}Object.assign(h,nm?pickE(nm):o.rpg?pickE():{hp:60,s:1,dmg:6,xp:0,gold:0,nm:'Bot'});h.max=h.hp;H.push(h)};for(let i=0;i<o.n;i++)spawn();
 const end=Date.now()+o.dur*60000,live=()=>H.filter(h=>h.hp>0);
 /* --- RPG --- */
 const qadd=(k,n)=>{for(const id in S.q){const q=RP.Q.find(x=>x.id===id);if(!q||q.k!==k)continue;S.q[id]+=n;if(S.q[id]>=q.g){delete S.q[id];S.qd++;V.say(`Quest erfüllt: ${q.n}!`);gain(q.xp,q.gold)}}};
 const gain=(xp,g)=>{xp=Math.round(xp*RP.R.xp);g=Math.round(g*RP.R.gold);S.xp+=xp;S.gold+=g;if(g)qadd('gold',g);
  while(S.xp>=60*S.lv){S.xp-=60*S.lv;S.lv++;php=hpMax();V.say(`Level ${S.lv}! Leben aufgefüllt.`);fire('level')}save()};
 const newChest=()=>{const a=Math.random()*6.283,d=100+Math.random()*150;P.push({x:me.x+d*Math.sin(a),y:me.y+d*Math.cos(a)})};
 const chest=()=>{const r=Math.random(),g=10+Math.random()*30*S.lv;
  if(r<.6){gain(0,g);V.say(`Truhe geöffnet: ${Math.round(g*RP.R.gold)} Gold.`)}
  else if(r<.85){S.inv.potion=(S.inv.potion||0)+1;V.say('Truhe: ein Heiltrank.')}
  else{const c=Object.entries(RP.I).filter(([k,x])=>x.t!=='p'&&!S.own.includes(k)),e=c[Math.floor(Math.random()*c.length)];
   if(e){S.own.push(e[0]);V.say(`Truhe: ${e[1].n}! Im Helden-Menü ausrüsten.`)}else gain(0,g)}
  qadd('chest',1);rc++;fire('chest');save()};
 const rpgTick=(dt,now)=>{const dd=run-lr;lr=run;if(dd>0)qadd('dist',dd);
  const f=live().filter(h=>dm(h,me)<20).sort((a,b)=>dm(a,me)-dm(b,me)),ar=S.arm?ITM(S.arm).v:0;
  if(f.length){php-=f.reduce((t,h)=>t+Math.max(1,h.dmg-ar),0)*dt;const e=f[0];e.hp-=(ITM(S.wpn).v+2*S.lv)*RP.R.dmg*dt;
   if(e.hp<=0){S.kills++;rk++;if(Math.random()<.2)S.inv.potion=(S.inv.potion||0)+1;qadd('kills',1);gain(e.xp,e.gold);V.say(`${e.nm} besiegt! Noch ${live().length} Gegner.`);fire('kill',e.nm)}}
  P=P.filter(p=>dm(p,me)>15||(chest(),false));
  if(now-sp>40000){sp=now;H=H.filter(h=>h.hp>0);if(live().length<o.n)spawn();if(P.length<3)newChest()}};
 const rpgEnd=now=>{if(php<=0){S.gold=Math.floor(S.gold*.9);save();finish(`Du wurdest besiegt und verlierst zehn Prozent deines Goldes. Level ${S.lv}.`)}
  else if(now>=end){save();if(o.mod)return endM(o.mod.timeWin!==0,o.mod.timeWin!==0?'Zeit abgelaufen. Du hast gewonnen!':'Zeit abgelaufen. Du hast verloren.');finish(`Abenteuer beendet. Level ${S.lv}, ${S.gold} Gold, ${S.kills} Gegner insgesamt besiegt.`)}};
 /* --- Mod-Engine: führt Block-Skripte aus (nur Whitelist-Blöcke, kein eval) --- */
 const SC=o.rpg?JSON.parse(JSON.stringify([...(o.mod?o.mod.scripts||[]:[]),...S.mods.filter(m=>m.on&&m.type==='script').flatMap(m=>m.data.scripts||[])])).map(x=>({...x,c:0})):[];
 const stat=()=>({level:S.lv,gold:S.gold,leben:Math.round(php),kills:rk,truhen:rc,zeit:Math.round((Date.now()-t0)/1000),gegner:live().length,meter:Math.round(run),zufall:Math.floor(Math.random()*100)});
 const val=x=>{x=String(x??'').trim().toLowerCase();if(x!==''&&!isNaN(x))return+x;const t=stat();return Object.hasOwn(t,x)?t[x]:(vars[x]||0)};
 const endM=(w,t)=>{if(done)return;save();finish(t||(w?'Gewonnen!':'Verloren.'))};
 const E={val,vars,say:t=>V.say(t),gold:n=>{S.gold=Math.max(0,S.gold+Math.round(n));save()},xp:n=>n>0&&gain(n,0),heal:n=>{php=Math.min(hpMax(),php+n)},hurt:n=>{php-=n},
  potion:n=>{S.inv.potion=Math.max(0,(S.inv.potion||0)+Math.round(n))},spawn:(n,e)=>{for(let i=0;i<Math.min(5,n||1)&&live().length<15;i++)spawn(e)},chest:n=>{for(let i=0;i<Math.min(3,n||1);i++)newChest()},end:endM};
 const fire=(ev,arg)=>SC.forEach(x=>{if(x.hat.t!==ev||(ev==='voice'&&!String(arg).includes(String(x.hat.a||'').toLowerCase())))return;runBlocks(x.body,E,{n:300})});
 const tickM=()=>SC.forEach(x=>{if(x.hat.t==='every'&&++x.c>=Math.max(1,+x.hat.a||10)){x.c=0;runBlocks(x.body,E,{n:300})}});
 const custom=()=>{const M=o.mod;if(!M||done)return;
  if(M.catch&&near().d<o.c)endM(0,'Du wurdest eingeholt.');else if(M.winKills&&rk>=M.winKills)endM(1,'Ziel erreicht: genug Gegner besiegt!');
  else if(M.winChests&&rc>=M.winChests)endM(1,'Alle Truhen gefunden!');else if(M.winDist&&run>=M.winDist)endM(1,'Ziel erreicht: Strecke geschafft!')};
 if(o.rpg){php=hpMax();newChest();newChest()}
 const near=()=>live().map(h=>({d:dm(h,me),n:DIRS[Math.round(((Math.atan2(h.x-me.x,h.y-me.y)*180/Math.PI+360)%360)/45)%8]})).sort((a,b)=>a.d-b.d)[0]||{d:9999,n:'-'};
 const rep=()=>{const s=Math.max(0,Math.round((end-Date.now())/1000)),m=Math.floor(s/60),n=near();
  return`${n.d<50?'Achtung! ':''}Noch ${m?m+' Minuten':''}${s%60>=30?(m?' und ':'')+'30 Sekunden':''}. ${o.pve?`Leben ${Math.round(php)}, ${live().length} Bots übrig. Nächster Bot`:(o.rpg?'Nächster Gegner':'Nächster Hunter')} ${Math.round(n.d)} Meter, aus ${n.n}.`};
 const walk=(h,s)=>{while(s>0){const T=h.tn||(h.n.P?(h.tn=h.n.P):(h.n.D===0?me:null));if(!T)return;const dx=T.x-h.x,dy=T.y-h.y,d=Math.hypot(dx,dy);
  if(d<=s){h.x=T.x;h.y=T.y;s-=d;if(T===h.tn){h.n=T;h.tn=null}else return}else{h.x+=dx/d*s;h.y+=dy/d*s;return}}};
 const draw=()=>{const c=$('#radar'),x=c.getContext('2d'),R=Math.max(o.d*1.3,200),sc=170/R;x.clearRect(0,0,360,360);
  x.strokeStyle='#26384a';x.lineWidth=1.5;W.forEach(w=>{x.beginPath();w.forEach(([px,py],i)=>{const X=180+(px-me.x)*sc,Y=180-(py-me.y)*sc;i?x.lineTo(X,Y):x.moveTo(X,Y)});x.stroke()});
  x.strokeStyle='#2d4a3a';[1/3,2/3,1].forEach(f=>{x.beginPath();x.arc(180,180,170*f,0,7);x.stroke()});
  x.fillStyle='#00e676';x.beginPath();x.arc(180,180,8,0,7);x.fill();
  live().forEach(h=>{let dx=(h.x-me.x)*sc,dy=(me.y-h.y)*sc;const l=Math.hypot(dx,dy);if(l>165){dx*=165/l;dy*=165/l}
   x.fillStyle=o.pve?'#ffb300':'#ff5252';x.beginPath();x.arc(180+dx,180+dy,9,0,7);x.fill()});
  x.fillStyle='#ffd600';P.forEach(p=>{const dx=(p.x-me.x)*sc,dy=(me.y-p.y)*sc;if(Math.hypot(dx,dy)<165)x.fillRect(176+dx,176+dy,9,9)});x.fillStyle='#9db0c3';x.font='14px sans-serif';x.fillText('N',175,18);x.fillText(Math.round(R)+' m',150,352)};
 const finish=m=>{done=1;V.say(m).then(()=>alive(t)&&stopAll())};
 const tick=()=>{if(!alive(t)||done)return;const now=Date.now(),dt=(now-last)/1000;last=now;
  if(G&&now-lastD>2000){lastD=now;dijk(G,nn(G,me.x,me.y))}
  live().forEach(h=>{const d=dm(h,me);if(o.rpg&&d>o.a)return;
   if(G)walk(h,o.v*(h.s||1)*dt);else{const s=Math.min(o.v*(h.s||1)*dt,d);h.x+=(me.x-h.x)/(d||1)*s;h.y+=(me.y-h.y)/(d||1)*s}});
  if(o.rpg){rpgTick(dt,now);tickM();custom()}
  draw();const n=near(),s=Math.max(0,Math.round((end-now)/1000));
  setStatus(`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')} · ${o.pve?`❤ ${Math.max(0,Math.round(php))} · Bots ${live().length} · `:''}${Math.round(n.d)} m (${n.n})`);
  if(o.rpg)setStatus(`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')} · ❤ ${Math.max(0,Math.round(php))}/${hpMax()} · Lv ${S.lv} · 🪙 ${S.gold} · ⚔ ${live().length} · ${Math.round(n.d)} m`);$('#loc').textContent=`📍 ${city} · ±${acc} m · ${me.la.toFixed(5)}, ${me.lo.toFixed(5)}`;
  if(o.rpg)rpgEnd(now);else if(o.pve){if(php<=0)finish('Du wurdest besiegt. Spiel verloren.');else if(!live().length)finish('Alle Bots besiegt. Du hast gewonnen!');else if(now>=end)finish(`Zeit vorbei. ${o.n-live().length} von ${o.n} Bots besiegt.`)}
  else if(n.d<o.c)finish('Du wurdest eingeholt. Spiel verloren.');else if(now>=end)finish('Die Zeit ist abgelaufen. Du hast gewonnen!');
  if(!done&&++cnt%o.iv===0)V.say(rep())};
 tmr=setInterval(tick,1000);
 await V.say(`Standort: ${city}. GPS-Genauigkeit ${acc} Meter. ${o.rpg?`Abenteuer, Level ${S.lv}: ${o.n} Gegner treiben sich hier herum, Truhen liegen auf dem Radar. Sage Trank, Rucksack oder Quest.`:`Manhunt: ${o.n} Hunter, ${o.dur} Minuten, ${+(o.v*3.6).toFixed(1)} Stundenkilometer, etwa ${o.d} Meter entfernt. Lauf los!`} Befehle: Status, Standort, Stopp.`);last=Date.now();fire('start');
 while(alive(t)&&!done){const a=await V.listen();if(!alive(t)||done)return;if(!a.length){await sleep(300);continue}
  fire('voice',a.join(' '));const c=a.map(cmd).find(Boolean);if(c==='stop')return stopAll();if(c==='status')await V.say(rep());
  if(c==='loc'){const g2=await geocode(me.la,me.lo);await V.say(g2?`Du bist in ${g2.city}${g2.sub?', '+g2.sub:''}${g2.road?', '+g2.road:''}. Genauigkeit ${acc} Meter.`:'Standort unbekannt.')}
  if(o.rpg){if(c==='heal'){if((S.inv.potion||0)>0&&php<hpMax()){S.inv.potion--;php=Math.min(hpMax(),php+ITM('potion').v);save();await V.say(`Trank getrunken. Leben ${Math.round(php)}. Noch ${S.inv.potion} Tränke.`)}else await V.say('Kein Trank möglich.')}
  if(c==='inv')await V.say(`Waffe ${ITM(S.wpn).n}, Rüstung ${S.arm?ITM(S.arm).n:'keine'}, ${S.inv.potion||0} Tränke, ${S.gold} Gold.`);
  if(c==='quest')await V.say(Object.keys(S.q).map(id=>{const q=RP.Q.find(x=>x.id===id);return q?`${q.n}: ${Math.floor(S.q[id])} von ${q.g}`:''}).join('. ')||'Keine aktive Quest.')}}}

/* ===== PROFIL, RPG-DATEN, MODS ===== */
const BASE=JSON.stringify(DATA),LS=localStorage,esc=t=>String(t).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])),isn=v=>typeof v==='number'&&isFinite(v);
const EN0=[{nm:'Ratte',hp:25,dmg:3,xp:8,gold:3,s:.8,minLv:1},{nm:'Wolf',hp:45,dmg:6,xp:15,gold:6,s:1.1,minLv:1},{nm:'Bandit',hp:70,dmg:9,xp:28,gold:15,s:1,minLv:3},{nm:'Golem',hp:140,dmg:12,xp:55,gold:30,s:.7,minLv:5},{nm:'Drache',hp:300,dmg:20,xp:200,gold:120,s:.9,minLv:8}];
const IT0={stock:{n:'Holzstock',t:'w',v:6,p:0},eisen:{n:'Eisenschwert',t:'w',v:12,p:60},stahl:{n:'Stahlschwert',t:'w',v:20,p:180},rune:{n:'Runenklinge',t:'w',v:32,p:500},leder:{n:'Lederjacke',t:'a',v:2,p:50},kette:{n:'Kettenhemd',t:'a',v:5,p:150},platte:{n:'Plattenrüstung',t:'a',v:9,p:400},potion:{n:'Heiltrank',t:'p',v:40,p:20}};
const Q0=[{id:'jag',n:'Jäger',k:'kills',g:5,xp:40,gold:25},{id:'lau',n:'Läufer',k:'dist',g:1000,xp:50,gold:30},{id:'tru',n:'Schatzsucher',k:'chest',g:3,xp:45,gold:40},{id:'gol',n:'Goldrausch',k:'gold',g:100,xp:60,gold:50}];
const QK={kills:'Gegner besiegen',dist:'Meter laufen',chest:'Truhen öffnen',gold:'Gold verdienen'};
let RP,S,user=LS.rc_user||'gast';
const hpMax=()=>100+20*(S.lv-1),ITM=id=>RP.I[id]||RP.I.stock;
const blank=()=>({lv:1,xp:0,gold:0,wpn:'stock',arm:null,own:['stock'],inv:{potion:2},q:{},qd:0,kills:0,
 mods:[{id:'bsp',name:'Doppelt XP & Gold (Beispiel)',type:'rules',on:false,data:{xp:2,gold:2,dmg:1,enemyHp:1}}]});
function pickE(nm){const c=RP.E.filter(e=>e.minLv<=S.lv),e=(nm&&RP.E.find(x=>x.nm===nm))||c[Math.floor(Math.random()*c.length)]||RP.E[0],k=1+.15*(S.lv-1);
 return{nm:e.nm,hp:Math.round(e.hp*k*RP.R.enemyHp),dmg:e.dmg*k,xp:e.xp*k,gold:e.gold*k,s:e.s}}
function save(){try{LS[`rc_${user}`]=JSON.stringify(S)}catch(e){}}
function loadP(){try{S={...blank(),...JSON.parse(LS[`rc_${user}`]||'{}')}}catch(e){S=blank()}applyMods();$('#a-now').textContent=user==='gast'?'Gast-Profil (nur dieses Gerät)':'Angemeldet: '+user}
function applyMods(){Object.keys(DATA).forEach(k=>delete DATA[k]);Object.assign(DATA,JSON.parse(BASE));
 RP={E:EN0.map(x=>({...x})),I:{...IT0},Q:Q0.map(x=>({...x})),R:{xp:1,gold:1,dmg:1,enemyHp:1},P:[],M:[]};
 for(const m of S.mods){if(!m.on)continue;const d=m.data,id='m_'+m.id;
  if(m.type==='quiz'){const su=DATA[d.subject]=DATA[d.subject]||{};(su[d.topic]=su[d.topic]||[]).push(...d.questions)}
  else if(m.type==='enemy')RP.E.push({nm:d.name,hp:d.hp,dmg:d.dmg,xp:d.xp||10,gold:d.gold||5,s:d.speed||1,minLv:d.minLv||1});
  else if(m.type==='item')RP.I[id]={n:d.name,t:d.type[0],v:d.val,p:d.price||0};
  else if(m.type==='quest')RP.Q.push({id,n:d.name,k:d.kind,g:d.goal,xp:d.xp||0,gold:d.gold||0});
  else if(m.type==='rules')Object.assign(RP.R,d);
  else if(m.type==='preset')RP.P.push(d);else if(m.type==='mode')RP.M.push({...d,id:m.id,name:m.name})}
 opt('#s-subj',Object.keys(DATA));if(typeof topics==='function')topics();opt('#h-pre',[['','– Voreinstellung (Mods) –'],...RP.P.map((p,i)=>[i,p.name])]);const cm=$('#h-mode').value;opt('#h-mode',[['hunt','Manhunt – vor Huntern fliehen'],['rpg','RPG – Abenteuer (Level, Loot, Quests)'],...RP.M.map(m=>['mod:'+m.id,'🧩 '+m.name])]);$('#h-mode').value=cm||'hunt'}
function hubR(){const w=ITM(S.wpn),a=S.arm?ITM(S.arm):null,B=(k,t)=>`<button class="alt" data-act="${k}">${esc(t)}</button>`;
 let h=`<div class="card"><b>Level ${S.lv}</b> · XP ${S.xp}/${60*S.lv}<br>❤ ${hpMax()} · 🪙 ${S.gold} · Tränke ${S.inv.potion||0}<br>⚔ ${esc(w.n)} (${w.v}) · 🛡 ${a?esc(a.n)+' ('+a.v+')':'–'}<br>Kills ${S.kills} · Quests ${S.qd}</div><button id="r-go">▶ Abenteuer starten</button><h3>Quests (max. 3)</h3>`;
 RP.Q.forEach(q=>{const on=q.id in S.q;h+=B((on?'qx:':'qa:')+q.id,`${on?'✓ ':''}${q.n}: ${q.g} ${QK[q.k]}${on?' ('+Math.floor(S.q[q.id])+')':''} → ${q.xp} XP, ${q.gold} 🪙`)});
 h+='<h3>Shop</h3>';Object.entries(RP.I).forEach(([k,i])=>{if(i.p>0)h+=B('buy:'+k,`${i.n} (${{w:'Waffe',a:'Rüstung',p:'Trank'}[i.t]} ${i.v}) – ${i.p} 🪙${S.own.includes(k)?' ✓':''}`)});
 h+='<h3>Ausrüstung</h3>';S.own.forEach(k=>{const i=RP.I[k];if(i&&i.t!=='p')h+=B('eq:'+k,`${S.wpn===k||S.arm===k?'● ':''}${i.n}`)});
 $('#rpg-body').innerHTML=h}
$('#rpg-body').onclick=e=>{if(e.target.id==='r-go'){$('#h-mode').value='rpg';return show('hunt')}
 const b=e.target.closest('[data-act]');if(!b)return;const[a,id]=b.dataset.act.split(':'),i=RP.I[id];
 if(a==='qa'&&Object.keys(S.q).length<3)S.q[id]=0;if(a==='qx')delete S.q[id];
 if(a==='buy'&&S.gold>=i.p&&(i.t==='p'||!S.own.includes(id))){S.gold-=i.p;if(i.t==='p')S.inv.potion=(S.inv.potion||0)+1;else S.own.push(id)}
 if(a==='eq'){if(i.t==='w')S.wpn=id;else S.arm=id}
 save();hubR()};
const TPL={quiz:{subject:'Geschichte',topic:'Mein Thema',questions:[['Frage?','Musterlösung',['stichwort'],1]]},enemy:{name:'Goblin',hp:50,dmg:7,xp:20,gold:10,speed:1,minLv:1},
 item:{name:'Feuerschwert',type:'weapon',val:25,price:300},quest:{name:'Marathon',kind:'dist',goal:5000,xp:200,gold:120},
 preset:{name:'Sprint-Jagd',mode:'hunt',dur:15,n:4,v:12,d:250,c:15,iv:30,walls:false},rules:{xp:2,gold:1.5,dmg:1,enemyHp:1}};
function validate(t,d){const s=v=>typeof v==='string'&&v.length>0&&v.length<60;if(!d||typeof d!=='object')return'Daten müssen ein JSON-Objekt sein.';
 const ok={quiz:()=>s(d.subject)&&s(d.topic)&&Array.isArray(d.questions)&&d.questions.length&&d.questions.every(q=>Array.isArray(q)&&typeof q[0]==='string'&&typeof q[1]==='string'&&Array.isArray(q[2])),
  enemy:()=>s(d.name)&&isn(d.hp)&&d.hp>0&&isn(d.dmg),item:()=>s(d.name)&&['weapon','armor','potion'].includes(d.type)&&isn(d.val),
  quest:()=>s(d.name)&&['kills','dist','chest','gold'].includes(d.kind)&&isn(d.goal)&&d.goal>0,preset:()=>s(d.name),mode:()=>okSc(d.scripts),script:()=>okSc(d.scripts),rules:()=>Object.values(d).every(isn)}[t];
 return!ok?'Unbekannter Typ.':ok()?'':'Felder fehlen oder sind falsch – vergleiche mit der Vorlage.'}
const mm=t=>$('#mk-msg').textContent=t,am=t=>$('#a-msg').textContent=t;
function modsR(){$('#mod-list').innerHTML=S.mods.map((m,i)=>`<div class="card"><label class="chk"><input type="checkbox" data-mi="${i}" ${m.on?'checked':''}> ${esc(m.name)} <small>(${m.type})</small></label><div class="row3">${['mode','script'].includes(m.type)?`<button class="alt" data-me="${i}">Bearbeiten</button>`:'<span></span>'}<button class="alt" data-ms="${i}">Teilen</button><button class="alt" data-mx="${i}">Löschen</button></div></div>`).join('')||'<p class="note">Noch keine Mods.</p>'}
$('#mod-list').onchange=e=>{const i=e.target.dataset.mi;if(i==null)return;S.mods[i].on=e.target.checked;save();applyMods()};
$('#mod-list').onclick=e=>{const d=e.target.dataset;if(d.me!=null)return edNew(S.mods[d.me]);if(d.mx!=null){S.mods.splice(d.mx,1);save();applyMods();modsR()}
 if(d.ms!=null){const m=S.mods[d.ms];$('#mk-data').value=JSON.stringify({name:m.name,type:m.type,data:m.data});mm('Mod-Code steht unten – kopieren und weitergeben.')}};
$('#mk-type').onchange=()=>$('#mk-data').value=JSON.stringify(TPL[$('#mk-type').value],null,1);
$('#mk-save').onclick=()=>{let j;try{j=JSON.parse($('#mk-data').value)}catch(e){return mm('Kein gültiges JSON.')}
 const m=j&&j.type&&j.data?{name:j.name||'Import',type:j.type,data:j.data}:{name:$('#mk-name').value.trim()||'Mein Mod',type:$('#mk-type').value,data:j},er=validate(m.type,m.data);
 if(er)return mm(er);S.mods.push({id:Date.now().toString(36),on:true,...m});save();applyMods();modsR();mm('Mod gespeichert und aktiv.')};
$('#a-go').onclick=()=>{const e=$('#a-mail').value.trim().toLowerCase();if(!/^\S+@\S+\.\S+$/.test(e))return am('Bitte eine gültige E-Mail eingeben.');
 save();user=e;LS.rc_user=e;const neu=!LS[`rc_${e}`];loadP();am(neu?'Neues Profil angelegt.':'Profil geladen.')};
$('#a-out').onclick=()=>{save();user='gast';LS.rc_user='gast';loadP();am('Abgemeldet.')};
$('#a-exp').onclick=()=>{$('#a-box').value=JSON.stringify(S);am('Speicherstand unten – kopieren und sichern.')};
$('#a-imp').onclick=()=>{try{const j=JSON.parse($('#a-box').value);if(!isn(j.lv)||!Array.isArray(j.own))throw 0;S={...blank(),...j};save();applyMods();am('Speicherstand importiert.')}catch(e){am('Das ist kein gültiger Speicherstand.')}};

/* ===== BLOCK-INTERPRETER + SCRATCH-EDITOR ===== */
const OPS={'+':(a,b)=>a+b,'−':(a,b)=>a-b,'×':(a,b)=>a*b,'÷':(a,b)=>b?a/b:0,'%':(a,b)=>b?a%b:0},CMP={'>':(a,b)=>a>b,'<':(a,b)=>a<b,'=':(a,b)=>a===b,'≥':(a,b)=>a>=b,'≤':(a,b)=>a<=b,'≠':(a,b)=>a!==b};
function runBlocks(L,E,st){for(const b of L){if(--st.n<0)return;const a=E.val(b.a),c=E.val(b.b),n=String(b.n||'x').slice(0,20).toLowerCase();
 switch(b.t){case'say':E.say(String(b.a).replace(/\{(\w+)\}/g,(m,k)=>E.val(k)));break;
  case'gold':E.gold(a);break;case'xp':E.xp(a);break;case'heal':E.heal(a);break;case'hurt':E.hurt(a);break;case'potion':E.potion(a);break;
  case'spawn':E.spawn(a,b.e);break;case'chest':E.chest(a);break;
  case'set':E.vars[n]=a;break;case'chg':E.vars[n]=(E.vars[n]||0)+a;break;case'calc':E.vars[n]=(OPS[b.op]||OPS['+'])(a,c);break;
  case'win':E.end(1,b.a);break;case'lose':E.end(0,b.a);break;
  case'if':runBlocks(CMP[b.op]&&CMP[b.op](a,c)?b.then||[]:b.else||[],E,st);break;
  case'rep':for(let i=0;i<Math.min(20,a);i++)runBlocks(b.body||[],E,st)}}}
const BT=['say','gold','xp','heal','hurt','potion','spawn','chest','set','chg','calc','win','lose','if','rep'],HT=['start','every','kill','chest','level','voice'];
const okL=(L,d)=>Array.isArray(L)&&L.length<=60&&d<7&&L.every(b=>b&&BT.includes(b.t)&&(!b.then||okL(b.then,d+1))&&(!b.else||okL(b.else,d+1))&&(!b.body||okL(b.body,d+1)));
const okSc=a=>Array.isArray(a)&&a.length>0&&a.length<=12&&a.every(x=>x&&x.hat&&HT.includes(x.hat.t)&&okL(x.body,0));
const COL={e:'#f5b700',b:'#3b82f6',g:'#22c55e',r:'#ef4444',p:'#a855f7',t:'#14b8a6',o:'#f97316'};
const HAT={start:'Wenn Spiel startet',every:'Alle … Sekunden',kill:'Wenn Gegner besiegt',chest:'Wenn Truhe geöffnet',level:'Wenn Level aufsteigt',voice:'Wenn ich sage …'};
const BD={say:{c:'p',r:['Sage',['a','t']]},gold:{c:'b',r:['Gold ±',['a','n']]},xp:{c:'b',r:['Gib XP',['a','n']]},heal:{c:'b',r:['Heile',['a','n']]},hurt:{c:'b',r:['Schaden',['a','n']]},potion:{c:'b',r:['Tränke ±',['a','n']]},
 spawn:{c:'g',r:['Spawne',['a','n'],'×',['e','e']]},chest:{c:'g',r:['Spawne Truhe']},set:{c:'r',r:['Setze',['n','t'],'auf',['a','n']]},chg:{c:'r',r:['Ändere',['n','t'],'um',['a','n']]},
 calc:{c:'r',r:['Setze',['n','t'],'=',['a','n'],['op','o'],['b','n']]},win:{c:'t',r:['Gewinne:',['a','t']]},lose:{c:'t',r:['Verliere:',['a','t']]},
 if:{c:'o',r:['Wenn',['a','n'],['op','c'],['b','n'],'dann'],sub:['then']},ife:{c:'o',r:['Wenn',['a','n'],['op','c'],['b','n'],'dann'],sub:['then','else']},rep:{c:'o',r:['Wiederhole',['a','n'],'mal'],sub:['body']}};
const DEF={say:{t:'say',a:'Achtung, Gegner in der Nähe!'},gold:{t:'gold',a:10},xp:{t:'xp',a:20},heal:{t:'heal',a:30},hurt:{t:'hurt',a:10},potion:{t:'potion',a:1},spawn:{t:'spawn',a:1,e:''},chest:{t:'chest'},
 set:{t:'set',n:'punkte',a:0},chg:{t:'chg',n:'punkte',a:1},calc:{t:'calc',n:'x',a:'level',op:'×',b:2},win:{t:'win',a:'Du hast gewonnen!'},lose:{t:'lose',a:'Du hast verloren.'},
 if:{t:'if',a:'kills',op:'≥',b:5,then:[]},ife:{t:'if',a:'leben',op:'<',b:30,then:[],else:[]},rep:{t:'rep',a:3,body:[]}};
const PAL=[['say','Sage …','p'],['gold','Gold ±','b'],['xp','XP','b'],['heal','Heilen','b'],['hurt','Schaden','b'],['potion','Tränke ±','b'],['spawn','Gegner spawnen','g'],['chest','Truhe spawnen','g'],['set','Variable setzen','r'],['chg','Variable ändern','r'],['calc','Variable = Rechnung','r'],['if','Wenn … dann','o'],['ife','Wenn … sonst','o'],['rep','Wiederhole','o'],['win','Gewinnen','t'],['lose','Verlieren','t']];
const SETF=[['dur','Dauer (Min)'],['n','Max. Gegner'],['v','Gegner-Tempo (km/h)'],['d','Start-Abstand (m)'],['c','Fang-Radius (m)'],['iv','Ansage alle (Sek.)'],['winKills','Sieg ab Kills (0 = aus)'],['winChests','Sieg ab Truhen (0 = aus)'],['winDist','Sieg ab Metern (0 = aus)']];
const SETS=[['walls','Bewegung',[[0,'Luftlinie'],[1,'Nur Wege']]],['catch','Gefangen werden',[[0,'egal (Kampf)'],[1,'= Niederlage']]],['timeWin','Zeit abgelaufen',[[1,'= Sieg'],[0,'= Niederlage']]]];
const DSET={dur:30,n:3,v:9,d:300,c:15,iv:30,walls:0,catch:0,timeWin:1,winKills:0,winChests:0,winDist:0};
let ED=null,EI=-1,LR=[],TG=null;const em=t=>$('#ed-msg').textContent=t;
const fld=(b,f,li,i)=>{const[k,ty]=f,v=b[k]??'',at=`data-l="${li}" data-i="${i}" data-f="${k}"`;
 if(ty==='e')return`<select ${at}><option value="">zufällig</option>${RP.E.map(x=>`<option ${v===x.nm?'selected':''}>${esc(x.nm)}</option>`).join('')}</select>`;
 if(ty==='o'||ty==='c')return`<select ${at}>${(ty==='c'?Object.keys(CMP):Object.keys(OPS)).map(x=>`<option ${v===x?'selected':''}>${x}</option>`).join('')}</select>`;
 return`<input ${at} value="${esc(v)}" size="${ty==='t'?14:5}">`};
const lst=L=>{const li=LR.push(L)-1;return`<div class="lst${L===TG?' tg':''}">${L.map((b,i)=>blk(b,li,i)).join('')}<button class="alt ad" data-tg="${li}">${L===TG?'＋ neue Blöcke landen hier':'＋ hier einfügen'}</button></div>`};
const blk=(b,li,i)=>{const d=BD[b.t==='if'&&b.else?'ife':b.t];let h=`<div class="blk" style="--c:${COL[d.c]}"><div class="bh">`;
 d.r.forEach(x=>h+=typeof x==='string'?`<span>${x}</span>`:fld(b,x,li,i));
 h+=`<span class="ctl"><i data-up="${li}:${i}">↑</i><i data-dn="${li}:${i}">↓</i><i data-del="${li}:${i}">✕</i></span></div>`;
 (d.sub||[]).forEach((k,j)=>h+=`<div class="sub">${j?'<span class="so">sonst</span>':''}${lst(b[k])}</div>`);return h+'</div>'};
function edR(){LR=[];$('#ed-sc').innerHTML=ED.scripts.map((x,si)=>{const h=x.hat,hp=h.t==='every'?`<input data-h="${si}" data-f="a" value="${esc(h.a??30)}" size="4">`:h.t==='voice'?`<input data-h="${si}" data-f="a" value="${esc(h.a??'angriff')}" size="10">`:'';
 return`<div class="scr"><div class="hat">🎩 ${HAT[h.t].replace('…',hp)}<i data-hdel="${si}">✕</i></div>${lst(x.body)}</div>`}).join('')||'<p class="note">Füge oben einen gelben Hut-Block hinzu.</p>'}
function edNew(m){ED=m?{...DSET,name:m.name,type:m.type,...JSON.parse(JSON.stringify(m.data))}:{...DSET,name:'Mein Modus',type:'mode',scripts:[{hat:{t:'start'},body:[]}]};EI=m?S.mods.indexOf(m):-1;TG=ED.scripts[0]?ED.scripts[0].body:null;
 $('#ed-name').value=ED.name;$('#ed-type').value=ED.type;$('#ed-set').classList.toggle('hidden',ED.type!=='mode');
 $('#ed-set').innerHTML=SETF.map(([k,l])=>`<label>${l}<input type="number" inputmode="decimal" data-s="${k}" value="${ED[k]}"></label>`).join('')+SETS.map(([k,l,o])=>`<label>${l}<select data-s="${k}">${o.map(([v,t])=>`<option value="${v}" ${+ED[k]===v?'selected':''}>${t}</option>`).join('')}</select></label>`).join('');
 $('#ed-pal').innerHTML=Object.entries(HAT).map(([k,l])=>`<button class="chip" style="--c:${COL.e};color:#1a1200" data-hat="${k}">🎩 ${l}</button>`).join('')+PAL.map(([k,l,c])=>`<button class="chip" style="--c:${COL[c]}" data-add="${k}">${l}</button>`).join('');
 em('Tippe auf „＋ hier einfügen“, um das Ziel zu wählen, dann auf einen Block oben.');edR();show('ed')}
$('#ed-new').onclick=()=>edNew();
$('#ed-type').onchange=()=>{ED.type=$('#ed-type').value;$('#ed-set').classList.toggle('hidden',ED.type!=='mode')};
$('#ed-set').oninput=e=>{if(e.target.dataset.s)ED[e.target.dataset.s]=+e.target.value||0};
$('#ed-pal').onclick=e=>{const d=e.target.dataset;
 if(d.hat){ED.scripts.push({hat:{t:d.hat},body:[]});TG=ED.scripts[ED.scripts.length-1].body}
 else if(d.add){if(!TG&&ED.scripts.length)TG=ED.scripts[ED.scripts.length-1].body;if(!TG)return em('Erst einen Hut-Block hinzufügen.');TG.push(JSON.parse(JSON.stringify(DEF[d.add])))}else return;edR()};
$('#ed-sc').onclick=e=>{const d=e.target.dataset;
 if(d.tg!=null)TG=LR[d.tg];else if(d.hdel!=null){ED.scripts.splice(d.hdel,1);TG=null}
 else{const k=d.up||d.dn||d.del;if(!k)return;const[l,i]=k.split(':').map(Number),L=LR[l];
  if(d.del!=null)L.splice(i,1);else{const j=i+(d.up!=null?-1:1);if(j<0||j>=L.length)return;[L[i],L[j]]=[L[j],L[i]]}}edR()};
$('#ed-sc').oninput=e=>{const d=e.target.dataset;if(!d.f)return;if(d.h!=null)ED.scripts[d.h].hat[d.f]=e.target.value;else LR[d.l][d.i][d.f]=e.target.value};
$('#ed-save').onclick=()=>{ED.name=$('#ed-name').value.trim()||'Mein Mod';ED.type=$('#ed-type').value;const{name,type,...rest}=ED,data=type==='script'?{scripts:rest.scripts}:rest,er=validate(type,data);if(er)return em(er);
 const m={id:EI>=0?S.mods[EI].id:Date.now().toString(36),name,type,on:true,data};if(EI>=0)S.mods[EI]=m;else{S.mods.push(m);EI=S.mods.length-1}save();applyMods();em('Gespeichert ✓ – Modi findest du unter Manhunt → Modus.')};
$('#h-mode').onchange=()=>{const m=RP.M.find(x=>'mod:'+x.id===$('#h-mode').value);if(!m)return;[['dur','h-dur'],['n','h-n'],['v','h-v'],['d','h-d'],['c','h-c'],['iv','h-iv']].forEach(([k,i])=>m[k]!=null&&($('#'+i).value=m[k]));$('#h-w').value=m.walls?'roads':'air'};

/* ===== Menü-Verdrahtung ===== */
document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>{const g=b.dataset.go;if(g==='rpg')hubR();if(g==='mods')modsR();show(g)});
$('#stop').onclick=()=>stopAll();
opt('#s-grade',[7,8,9,10,11,12]);opt('#s-subj',Object.keys(DATA));
const topics=()=>opt('#s-topic',['★ Alle Themen mischen',...Object.keys(DATA[$('#s-subj').value])]);opt('#s-n',[[5],[10],[20],[99,'Alle']]);$('#s-n').value=99;topics();$('#s-subj').onchange=topics;
opt('#c-lvl',['Leicht','Mittel','Schwer']);
$('#s-go').onclick=()=>begin(t=>school(t,$('#s-grade').value,$('#s-subj').value,$('#s-topic').value,+$('#s-n').value),'Sage: Tipp · Wiederholen · Weiter · Stopp');
$('#c-open').onclick=()=>needChess()&&begin(openings,'Sage: Springer f3 · Bauer e4 · kurze Rochade · Wiederholen · Weiter · Stopp');
$('#c-puz').onclick=()=>needChess()&&begin(puzzles,'Sage: Dame schlägt f7 · Wiederholen · Lösung · Weiter · Stopp');
$('#c-free').onclick=()=>needChess()&&begin(t=>freeGame(t,$('#c-lvl').value),'Sage: Springer f3 · Stellung · Gegner · Wiederholen · Aufgeben · Stopp');
const num=(id,lo,hi)=>Math.min(hi,Math.max(lo,+$(id).value||lo));
$('#h-go').onclick=()=>{const mv=$('#h-mode').value,mod=RP.M.find(m=>'mod:'+m.id===mv),rpg=mv==='rpg'||!!mod;begin(t=>hunt(t,{rpg,mod,dur:num('#h-dur',1,240),n:num('#h-n',1,10),v:num('#h-v',1,40)/3.6,d:num('#h-d',50,2000),c:num('#h-c',3,100),iv:num('#h-iv',10,300),walls:$('#h-w').value==='roads',a:80}),'Sage: Status · Standort'+(rpg?' · Trank · Rucksack · Quest':'')+' · Stopp',1)};
$('#h-pre').onchange=()=>{const p=RP.P[+$('#h-pre').value];if(!p)return;[['dur','h-dur'],['n','h-n'],['v','h-v'],['d','h-d'],['c','h-c'],['iv','h-iv']].forEach(([k,i])=>p[k]!=null&&($('#'+i).value=p[k]));$('#h-w').value=p.walls?'roads':'air';$('#h-mode').value=p.mode==='rpg'?'rpg':'hunt'};
$('#mk-type').onchange();
$('#bt').onclick=()=>{blind=!blind;$('#bt').textContent=blind?'👁 Brett zeigen':'🙈 Blind spielen';drawBoard(CUR.g,CUR.last,CUR.flip)};
speechSynthesis.getVoices();loadP();
if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
