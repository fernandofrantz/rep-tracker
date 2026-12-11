() => {
 const d=(n)=>{const x=new Date();x.setDate(x.getDate()-n);return x};
 const key=x=>x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0');
 const W=[];
 for(const n of [0,2,4,7,9,11,14,16,18,21]){const s=d(n);s.setHours(18,30);W.push({id:'w'+n,date:s.toLocaleDateString('pt-BR'),start:s.getTime(),end:s.getTime()+3600e3,duration:3400,source:n%3?'manual':'ao vivo',name:'Treino A',sets:[
  {ex:'squat',kg:80+(21-n),reps:8,valid:8},{ex:'squat',kg:80+(21-n),reps:8,valid:7},{ex:'bench',kg:60+(21-n)/2,reps:10,valid:10},{ex:'puxada',kg:50,reps:12,valid:12},{ex:'curl',kg:14,reps:12,valid:11}]})}
 W.splice(3,0,{id:'wod1',date:d(5).toLocaleDateString('pt-BR'),start:d(5).getTime(),duration:720,source:'wod',name:'Cindy',sets:[],wod:{format:'amrap',minutes:20,rounds:14,extra:7,score:'14 rodadas + 7'}});
 const meals={}; meals[key(d(0))]={water:1500,items:[{id:'m1',meal:'cafe',name:'Pão, trigo, francês',g:50,kcal:150,p:4,c:29,f:1.5},{id:'m2',meal:'cafe',name:'Ovo, de galinha, inteiro, cozido',g:100,kcal:146,p:13,c:0.6,f:9.5},{id:'m3',meal:'almoco',name:'Arroz, tipo 1, cozido',g:150,kcal:192,p:3.8,c:42,f:0.3},{id:'m4',meal:'almoco',name:'Frango, peito, sem pele, grelhado',g:150,kcal:239,p:48,c:0,f:3.8},{id:'m5',meal:'almoco',name:'Feijão, carioca, cozido',g:100,kcal:76,p:4.8,c:13.6,f:0.5}]};
 const body=[]; for(const n of [28,21,14,7,0]) body.push({d:key(d(n)),kg:84-(28-n)/10, m:n%14===0?{cintura:86-(28-n)/14,braco:37+(28-n)/28}:undefined});
 const u={id:'u1',name:'Fernando Frantz',role:'pessoa',created:Date.now(),kg:{squat:101,bench:70},workouts:W,meals,body,goals:{kcal:2400,p:160,c:270,f:75,water:3000,weight:80},
  programs:[{id:'p1',name:'Hipertrofia A/B',from:'Coach Ana',active:true,days:[{name:'Treino A',items:[{ex:'squat',sets:4,reps:'8',kg:100,rest:120},{ex:'legpress',sets:3,reps:'12',rest:90},{ex:'extensora',sets:3,reps:'15',rest:60}]},{name:'Treino B',items:[{ex:'bench',sets:4,reps:'8',rest:120},{ex:'puxada',sets:3,reps:'10',rest:90}]}]}],coach:'Coach Ana',alunos:{},customFoods:[],recentFoods:['Arroz, tipo 1, cozido','Frango, peito, sem pele, grelhado']};
 const rep={v:1,id:'u1',name:'Fernando Frantz',at:Date.now(),w:W.slice(0,8).map(w=>({d:key(new Date(w.start)),t:w.duration,p:w.wod?'WOD Cindy · 14 rodadas + 7':'Hipertrofia A/B · Treino A',s:w.sets.map(s=>[s.ex,s.kg,s.reps,null])})),b:body.map(b=>[b.d,b.kg]),n:[[key(d(1)),2210,150],[key(d(0)),803,74]],g:u.goals,m:{cintura:84,braco:38}};
 const c={id:'c1',name:'Coach Ana',role:'coach',created:Date.now(),kg:{},workouts:[],meals:{},body:[],goals:u.goals,programs:u.programs.map(p=>({...p,from:null,active:false})),alunos:{u1:rep,u2:{...rep,id:'u2',name:'Marina Souza',at:Date.now()-86400e3*3,w:rep.w.slice(3)}},customFoods:[],recentFoods:[]};
 localStorage.setItem('rt_db',JSON.stringify({version:1,lastUser:'u1',users:{u1:u,c1:c}}));
 if (THEME) localStorage.setItem('rt_theme', THEME);
}