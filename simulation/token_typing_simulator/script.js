(() => {
'use strict';
const $=id=>document.getElementById(id);
const source=$('source'),rate=$('rate'),slider=$('rateSlider'),output=$('output');
const screen=$('screen'),start=$('start'),pause=$('pause'),reset=$('reset');
const wordCount=$('wordCount'),tokenCount=$('tokenCount'),duration=$('duration'),generated=$('generated'),progress=$('progress'),status=$('status');
const normalMode=$('normalMode'),guessMode=$('guessMode'),speedControls=$('speedControls'),guessArea=$('guessArea'),guessInput=$('guessInput'),submitGuess=$('submitGuess'),newRound=$('newRound'),guessResult=$('guessResult'),durationStat=$('durationStat'),modeDescription=$('modeDescription'),roundCount=$('roundCount'),roundIndicator=$('roundIndicator'),restartGame=$('restartGame'),historyArea=$('historyArea'),historyBody=$('historyBody'),finalResult=$('finalResult');
let isGuess=false,hiddenRate=0,revealed=false,roundStarted=false;let results=[];
const cursor=document.createElement('span');cursor.className='cursor';cursor.setAttribute('aria-hidden','true');
let parts=[],total=0,index=0,elapsed=0,lastFrame=0,raf=0,state='ready',finishedText='';
function splitText(text){return text.match(/\s+|\S+/gu)||[]}
function words(parts){return parts.reduce((n,p)=>n+(/\S/u.test(p)?1:0),0)}
function speed(){if(isGuess)return hiddenRate;const n=Number(rate.value);return Number.isFinite(n)&&n>0?n:0.1}
function format(n){return Number(n.toFixed(1)).toLocaleString(undefined,{maximumFractionDigits:1})}
function calculate(){const n=words(splitText(source.value));wordCount.textContent=n.toLocaleString();tokenCount.textContent=Math.round(n*1.3).toLocaleString();duration.textContent=isGuess&&!revealed?'Hidden':(n*1.3/speed()).toFixed(1)+'s';generated.textContent=index+' / '+(state==='ready'?n:total);progress.value=total?index/total*100:0}
function render(){const follow=screen.scrollHeight-screen.scrollTop-screen.clientHeight<40;output.textContent=finishedText;output.appendChild(cursor);if(follow)screen.scrollTop=screen.scrollHeight;generated.textContent=`${index} / ${total}`;progress.value=total?index/total*100:0}
function stopFrame(){if(raf)cancelAnimationFrame(raf);raf=0}
const gameOver=()=>isGuess&&results.length>=Number(roundCount.value);
function label(button,icon,text){button.querySelector('.bi').className='bi bi-'+icon;button.querySelector('span').textContent=text}
function setState(s){state=s;
start.disabled=s==='running'||isGuess&&revealed&&!gameOver()||!words(splitText(source.value));
label(start,s==='paused'||s==='done'&&(!isGuess||gameOver())?'arrow-repeat':'play-fill',s==='paused'?'Restart':s==='done'&&(!isGuess||gameOver())?'Play again':'Start');
pause.disabled=s!=='running'&&s!=='paused';label(pause,s==='paused'?'play-fill':'pause-fill',s==='paused'?'Resume':'Pause');
source.disabled=s==='running'||s==='paused';guessInput.disabled=!roundStarted||revealed;
$('emptyHint').hidden=s!=='ready';status.textContent={ready:'Ready',running:'Streaming',paused:'Paused',done:'Finished'}[s];status.dataset.state=s}
function resetAll(){stopFrame();parts=[];total=0;index=0;elapsed=0;lastFrame=0;finishedText='';setState('ready');output.textContent='';output.appendChild(cursor);calculate()}
function addWords(target){let add='';while(index<target&&parts.length){let p=parts.shift();add+=p;if(/\S/u.test(p))index++}if(index>=total){while(parts.length)add+=parts.shift()}finishedText+=add;render()}
function tick(timestamp){if(state!=='running')return;if(!lastFrame)lastFrame=timestamp;elapsed+=Math.max(0,(timestamp-lastFrame)/1000);lastFrame=timestamp;const target=Math.min(total,Math.floor(elapsed*speed()/1.3+1e-9));if(target>index)addWords(target);if(index>=total){stopFrame();setState('done');return}raf=requestAnimationFrame(tick)}
function begin(){if(gameOver())resetGame();if(isGuess){if(revealed)return;if(!roundStarted){hiddenRate=Math.round((5+Math.random()*145)*10)/10;roundStarted=true;guessInput.value='';guessResult.textContent='Watch the text, then enter your guess.';}submitGuess.disabled=false;}stopFrame();parts=splitText(source.value);total=words(parts);index=0;elapsed=0;lastFrame=0;finishedText='';render();calculate();if(!total){finishedText=source.value;render();setState('done');return}setState('running');raf=requestAnimationFrame(tick)}
start.addEventListener('click',begin);
pause.addEventListener('click',()=>{if(state==='running'){stopFrame();setState('paused')}else if(state==='paused'){lastFrame=0;setState('running');raf=requestAnimationFrame(tick)}});
reset.addEventListener('click',resetAll);
source.addEventListener('input',()=>{if(state==='ready'||state==='done'){if(state==='done')resetAll();else{calculate();setState('ready')}}});
rate.addEventListener('input',()=>{let v=Number(rate.value);if(Number.isFinite(v)&&v>0){slider.value=String(Math.min(200,v));calculate()}});
rate.addEventListener('change',()=>{const v=Number(rate.value);rate.value=String(Math.min(10000,Math.max(0.1,Number.isFinite(v)?v:0.1)));slider.value=rate.value;calculate()});
slider.addEventListener('input',()=>{rate.value=slider.value;calculate()});
function switchMode(guess){isGuess=guess;resetGame();normalMode.setAttribute('aria-pressed',String(!guess));guessMode.setAttribute('aria-pressed',String(guess));speedControls.hidden=guess;guessArea.hidden=!guess;durationStat.hidden=guess;modeDescription.textContent=guess?'Each round streams at a hidden speed between 5 and 150 tokens per second.':'Set a speed and watch the text stream.';resetAll()}
normalMode.addEventListener('click',()=>switchMode(false));
guessMode.addEventListener('click',()=>switchMode(true));
function updateRoundIndicator(){const count=Number(roundCount.value);roundIndicator.textContent=results.length>=count?'Game finished':`Round ${Math.max(1,results.length+(revealed?0:1))} of ${count}`;newRound.hidden=results.length>=count;newRound.classList.toggle('primary',revealed);roundCount.disabled=results.length>0||roundStarted}
function resetGame(){results=[];roundStarted=false;revealed=false;hiddenRate=0;guessInput.value='';submitGuess.disabled=true;newRound.disabled=true;newRound.textContent='Next round';guessResult.textContent='Press Start to begin round 1.';historyBody.textContent='';historyArea.hidden=true;finalResult.hidden=true;finalResult.textContent='';roundCount.disabled=false;updateRoundIndicator();resetAll()}
function renderHistory(){historyBody.textContent='';for(const r of results){const tr=document.createElement('tr');for(const value of [r.round,format(r.actual),format(r.guess),r.error.toFixed(1)+'%',r.accuracy.toFixed(1)+'%']){const td=document.createElement('td');td.textContent=value;tr.appendChild(td)}historyBody.appendChild(tr)}historyArea.hidden=results.length===0}
function showFinal(){const n=results.length,avg=results.reduce((a,r)=>a+r.accuracy,0)/n,meanError=results.reduce((a,r)=>a+r.error,0)/n,meanDiff=results.reduce((a,r)=>a+Math.abs(r.guess-r.actual),0)/n,best=results.reduce((a,r)=>r.error<a.error?r:a);finalResult.hidden=false;finalResult.innerHTML=`<p>Your score: <strong>${avg.toFixed(1)}%</strong></p><p>You were off by ${format(meanDiff)} tokens per second on average (${meanError.toFixed(1)}%).</p><p>Best round: ${best.round}, with ${best.accuracy.toFixed(1)}%.</p>`}
newRound.addEventListener('click',()=>{if(!revealed||results.length>=Number(roundCount.value))return;roundStarted=false;revealed=false;submitGuess.disabled=true;newRound.disabled=true;guessInput.value='';guessResult.textContent='Press Start to begin the next round.';resetAll();updateRoundIndicator()});
restartGame.addEventListener('click',resetGame);
roundCount.addEventListener('change',()=>{if(results.length===0&&!roundStarted)resetGame()});
submitGuess.addEventListener('click',()=>{if(!isGuess||!roundStarted||revealed)return;const guess=Number(guessInput.value);if(!guessInput.value.trim()||!Number.isFinite(guess)||guess<=0){guessResult.textContent='Enter a number above 0 first.';guessInput.focus();return}revealed=true;submitGuess.disabled=true;stopFrame();setState('done');const diff=Math.abs(guess-hiddenRate),error=diff/hiddenRate*100;const accuracy=Math.max(0,100-error);results.push({round:results.length+1,actual:hiddenRate,guess,error,accuracy});guessResult.innerHTML=`<p>It was <strong>${format(hiddenRate)} tokens per second</strong>.</p><p>You guessed ${format(guess)}, off by ${format(diff)} (${error.toFixed(1)}%). Score: ${accuracy.toFixed(1)}%.</p>`;renderHistory();calculate();updateRoundIndicator();if(results.length===Number(roundCount.value)){newRound.disabled=true;showFinal()}else{newRound.disabled=false}setState('done');(newRound.disabled?start:newRound).focus()});
guessInput.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();submitGuess.click()}});
resetGame();
})();
