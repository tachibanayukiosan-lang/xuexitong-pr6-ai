// AI-assisted isolated regression fixtures; run from repository root.
const fs=require('node:fs'), assert=require('node:assert/strict'), vm=require('node:vm');
const {chromium}=require('playwright');
fs.mkdirSync('work',{recursive:true});
const source=fs.readFileSync('xuexitong-pr6-ai.user.js','utf8');new vm.Script(source);
const injected=source.replace('const sleep =','let sleep =').replace('const randomSleep =','let randomSleep =').replace('  (function main() {',`window.testPR6={shuControls,shuSubmitDialogs,handleSubmitConfirmModal,shuFinishPopup,shuChapterEntries,shuNextDirectoryEntry,shuFindSectionNext,clickNextSection,tryPopupQuiz,workTask,findNextSubTab,extractHeuristicQuestion,shuPopupQuestion,setHeuristicAnswer,parseAIAnswer,wasHandledRecently,shuPopupKey,shuReviewGraded,shuCandidate,shuFeedback,shuCourseAccess,cachedAnswers:getAnswers,
 debug:()=>window.testLogs.slice(-5),shuDismissGradeNotice,chapterLoop,shuGradedItems,shuMatchGradedItem,togglePause,scanURL:()=>lastIframeUrl,prepareResume:()=>{PAUSED=true;lastIframeUrl='previous';},uncached:fn=>{getAnswersUncached=fn;},configure:cfg=>Object.assign(CONFIG,cfg),
 reset:()=>{PAUSED=false; shuCourseDenied=false;shuReviewLedger.clear();shuAnswerMemo.clear();shuWorkPending.delete(document);CONFIG.autoSubmit=true; CONFIG.minAccuracy=0.6; CONFIG.deliberateErrorRate=0;},paused:()=>PAUSED,
 answers:fn=>{getAnswers=fn|| (async()=>['正确']);},fast:()=>{window.testLogs=[];log=(...args)=>window.testLogs.push(args);sleep=async()=>new Promise(r=>setTimeout(r,2));randomSleep=async()=>{};waitIframeLoaded=async()=>{};waitElementLoaded=async()=>{};}
};return;\n  (function main() {`);
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PR6_BROWSER_PATH?{executablePath:process.env.PR6_BROWSER_PATH}:{})});
 try{
  const context=await browser.newContext();let network=0;
  await context.route('**/*',r=>{if(r.request().isNavigationRequest())return r.fulfill({contentType:'text/html',body:'<!doctype html><body></body>'});network++;return r.abort();});
  const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('https://mooc-test.chaoxing.com/mycourse/studentstudy?chapterId=100&mooc2=1');await page.addScriptTag({content:injected});
  const results=await page.evaluate(async()=>{
   const a=testPR6,results=[];a.fast();a.answers();
   const check=(v,m='assertion failed')=>{if(!v)throw Error(m)};
   const setup=html=>{a.reset();document.body.innerHTML=html;history.replaceState({},'', '?chapterId=100&mooc2=1');window.clicks=0;window.plays=0;};
   const run=async(name,fn)=>{try{await fn();results.push({name,ok:true})}catch(e){results.push({name,ok:false,error:e.message+JSON.stringify(a.debug())})}};
   const dialog=(title='Submit?',confirm='Submit',cancel='Cancel',extra='')=>`<div role="dialog" id="modal"><h3>Tip</h3><p>${title}</p><button onclick="window.cancels=(window.cancels||0)+1;this.closest('#modal').remove()">${cancel}</button><button ${extra} onclick="window.clicks++;this.closest('#modal').remove()"><span>${confirm}</span></button></div>`;
   const popup=()=>`<div id="overlay"><section id="question"><p>Example?</p><ul><li><label><input type="radio" name="q" checked>A 对</label></li><li><label><input type="radio" name="q">B 错</label></li></ul></section><div><button id="submit" onclick="window.clicks++;document.querySelector('#overlay').remove()"><span>Submit</span></button></div></div>`;
   await run('English Submit? dialog clicks once and disappears',async()=>{setup(dialog());check(await a.handleSubmitConfirmModal([window,window],window)==='confirmed');check(clicks===1&&!document.querySelector('#modal'));});
   await run('Chinese confirmation still works',async()=>{setup(dialog('确认提交？','提交','取消'));check(await a.handleSubmitConfirmModal([window],window)==='confirmed'&&clicks===1);});
   await run('Unknown dialog does not call legacy submit fallback',async()=>{setup('<div>No modal</div>');window.submitCheckTimes=()=>{clicks++};check(await a.handleSubmitConfirmModal([window],window)==='no_dialog'&&clicks===0);delete window.submitCheckTimes;});
   await run('Disabled submit is never clicked',async()=>{setup(dialog('Submit?','Submit','Cancel','disabled'));check(await a.handleSubmitConfirmModal([window],window)==='no_dialog'&&clicks===0);});
   await run('Unanswered English warning cancels even without Submit?',async()=>{setup(dialog('You have unanswered questions.','Submit','Cancel'));check(await a.handleSubmitConfirmModal([window],window)==='aborted_unfinished'&&clicks===0);});
   await run('Chinese incomplete warning cancels',async()=>{setup(dialog('您还有未做完的题目，是否提交？','提交','取消'));check(await a.handleSubmitConfirmModal([window],window)==='aborted_unfinished'&&clicks===0);});
   await run('Dialog that stays open is not reported confirmed',async()=>{setup(dialog());document.querySelector('#modal button:last-child').onclick=()=>{clicks++};check(await a.handleSubmitConfirmModal([window],window)==='blocked'&&clicks===1);});
   await run('Late confirmation is awaited',async()=>{setup('');setTimeout(()=>document.body.innerHTML=dialog(),10);check(await a.handleSubmitConfirmModal([window],window)==='confirmed'&&clicks===1);});
   await run('Nested iframe and parent confirmation',async()=>{setup('<iframe></iframe>'+dialog());const child=document.querySelector('iframe').contentWindow;check(await a.handleSubmitConfirmModal([child,window],child)==='confirmed'&&clicks===1);});
   await run('Video popup Submit found outside question node, closes before resume',async()=>{setup(popup());check(await a.shuFinishPopup(document.querySelector('#question'),[window],true,{play(){plays++}}));check(clicks===1&&plays===1);});
   await run('Popup failed selection never submits',async()=>{setup(popup());document.querySelector('input').checked=false;check(!await a.shuFinishPopup(document.querySelector('#question'),[window],true));check(clicks===0&&a.paused());});
   await run('Popup stalled submission pauses and does not resume',async()=>{setup(popup());document.querySelector('#submit').onclick=()=>{clicks++};check(!await a.shuFinishPopup(document.querySelector('#question'),[window],true,{play(){plays++}}));check(clicks===1&&plays===0&&a.paused());});
   await run('Popup scopes Submit away from unrelated page button',async()=>{setup(popup()+'<button onclick="window.clicks+=100">Submit</button>');check(await a.shuFinishPopup(document.querySelector('#question'),[window],true));check(clicks===1);});
   await run('Popup waits through confirmation in parent window',async()=>{setup(popup());document.querySelector('#submit').onclick=()=>{document.body.insertAdjacentHTML('beforeend',dialog());document.querySelector('#modal button:last-child').onclick=()=>{clicks++;document.querySelector('#modal').remove();document.querySelector('#overlay').remove()}};check(await a.shuFinishPopup(document.querySelector('#question'),[window],true));check(clicks===1);});
   const tree=()=>`<nav id="coursetree"><div>1 Required</div><div id="cur100" class="posCatalog_select"><span onclick="window.clicks+=100">1.2.3 Current</span></div><div id="cur101"><span onclick="window.clicks++;document.querySelector('#cur100').className='';document.querySelector('#cur101').className='posCatalog_select'">1.2.4 Next</span></div><div id="cur102"><span onclick="window.clicks+=10">1.2.5 Later</span></div></nav>`;
   await run('No next button: sidebar directory advances one chapter',async()=>{setup(tree());check(a.shuNextDirectoryEntry()?.id==='101');check(await a.clickNextSection());check(clicks===1);});
   await run('SPA selected chapter wins over stale address',async()=>{setup(tree());document.querySelector('#cur100').className='';document.querySelector('#cur101').className='posCatalog_select';check(a.shuNextDirectoryEntry()?.id==='102');});
   await run('Link-based chapter directory finds current URL and next',async()=>{setup('<nav id="chapterList"><a href="?chapterId=100">1.1 Current</a><a href="?chapterId=101">1.2 Next</a></nav>');const link=document.querySelectorAll('a')[1];link.onclick=e=>{e.preventDefault();history.replaceState({},'',link.href);clicks++};check(await a.clickNextSection());check(clicks===1);});
   await run('Data attributes with delegated tree clicks',async()=>{setup('<div role="tree"><div role="treeitem" data-chapter-id="100" aria-selected="true">1.1 Current</div><div role="treeitem" data-chapter-id="101">1.2 Next</div></div>');document.querySelector('[role=tree]').onclick=e=>{document.querySelector('[aria-selected]').removeAttribute('aria-selected');e.target.setAttribute('aria-selected','true');clicks++};check(await a.clickNextSection());check(clicks===1);});
   await run('End of directory does not wrap around',async()=>{setup(tree());document.querySelector('#cur100').className='';document.querySelector('#cur102').className='posCatalog_select';check(!await a.clickNextSection()&&clicks===0);});
   await run('Unknown current chapter does not guess a target',async()=>{setup(tree());document.querySelector('#cur100').className='';history.replaceState({},'','?chapterId=999');check(!await a.clickNextSection()&&clicks===0);});
   await run('Open submit modal blocks chapter navigation',async()=>{setup(tree()+dialog());check(!await a.clickNextSection()&&clicks===0&&a.paused());});
   await run('Next button successful transition is confirmed',async()=>{setup('<button onclick="window.clicks++;history.replaceState({},\'\',\'?chapterId=101\')">Next section</button>');check(await a.clickNextSection()&&clicks===1);});
   await run('No-op next button falls back to sidebar',async()=>{setup(tree()+'<button onclick="window.clicks+=10">下一节</button>');check(await a.clickNextSection()&&clicks===11);});
   await run('No-op without directory is not reported as navigation',async()=>{setup('<button onclick="window.clicks++">Next chapter</button>');check(!await a.clickNextSection()&&clicks===1);});
   await run('Existing within-section tab selection is retained',async()=>{setup('<ul class="prev_ul"><li class="active">1 学习视频</li><li>2 学习测验</li></ul>');check(a.findNextSubTab(null)?.textContent==='2 学习测验');});
   await run('End-to-end video popup recognizes, selects, and submits English control',async()=>{setup(popup());document.querySelector('input').checked=false;check(await a.tryPopupQuiz([window],{play(){plays++}}));check(clicks===1&&plays===1);});
   function workFixture(){
    setup('<div id="job"><iframe id="outer"></iframe></div>');
    const outer=document.querySelector('#outer');outer.contentDocument.body.innerHTML='<iframe></iframe>';
    const inner=outer.contentDocument.querySelector('iframe');
    inner.contentDocument.body.innerHTML='<section class="TiMu"><div class="Zy_TItle">Example?</div><input type="hidden" name="answertype1" value="3"><ul><li><label><input type="radio" name="q" value="true"><span class="after">正确</span></label></li><li><label><input type="radio" name="q" value="false"><span class="after">错误</span></label></li></ul></section><button id="submit">Submit</button>';
    return {outer,inner,button:inner.contentDocument.querySelector('#submit')};
   }
   await run('End-to-end chapter quiz fills then clicks English submit and top-frame confirm',async()=>{
    const {outer,inner,button}=workFixture();button.onclick=()=>{document.body.insertAdjacentHTML('beforeend',dialog());document.querySelector('#modal button:last-child').onclick=()=>{clicks++;document.querySelector('#modal').remove();document.querySelector('#job').classList.add('ans-job-finished')}};
    await a.workTask(outer,window);check(clicks===1&&!a.paused());check(inner.contentDocument.querySelector('input[type=radio]').checked);
   });
   await run('End-to-end chapter quiz pauses when confirmation stays open',async()=>{
    const {outer,button}=workFixture();button.onclick=()=>{document.body.insertAdjacentHTML('beforeend',dialog());document.querySelector('#modal button:last-child').onclick=()=>{clicks++}};
    await a.workTask(outer,window);check(clicks===1&&a.paused()&&document.querySelector('#modal'));
   });
   await run('Direct submit with completed task marker needs no modal',async()=>{
    const {outer,button}=workFixture();button.onclick=()=>{clicks++;document.querySelector('#job').classList.add('ans-job-finished')};
    await a.workTask(outer,window);check(clicks===1&&!a.paused());
   });
   await run('Unparsed question prevents incomplete chapter submission',async()=>{
    const {outer,inner,button}=workFixture();inner.contentDocument.body.insertAdjacentHTML('beforeend','<section class="TiMu">Unrecognized question</section>');button.onclick=()=>{clicks++};
    await a.workTask(outer,window);check(clicks===0&&a.paused());
   });
   const footer='<div class="chapter-footer"><button>Previous</button><button id="next"><span>Next</span></button></div>';
   await run('Screenshot layout: plain Next beside Previous with no recognized directory',async()=>{
    setup('<section class="TiMu">My Answer: D; score 50</section>'+footer);
    document.querySelector('#next').onclick=()=>{clicks++;history.replaceState({},'','?chapterId=101')};
    check(await a.clickNextSection()&&clicks===1);
   });
   await run('Plain Next in cards iframe',async()=>{
    setup('<iframe id="iframe"></iframe>');const w=document.querySelector('iframe').contentWindow;w.document.body.innerHTML=footer;
    w.document.querySelector('#next').onclick=()=>{clicks++;history.replaceState({},'','?chapterId=101')};
    check(await a.clickNextSection(w)&&clicks===1);
   });
   await run('Discovers cards iframe when caller omitted it',async()=>{
    setup('<iframe id="iframe"></iframe>');const w=document.querySelector('iframe').contentWindow;w.document.body.innerHTML=footer;
    check(a.shuFindSectionNext(null)?.ownerDocument===w.document);
   });
   await run('Plain Next inside question pagination is ignored',async()=>{
    setup('<section class="TiMu">Question'+footer+'</section>');check(!a.shuFindSectionNext(null));
   });
   await run('Pagination navigation Next is ignored',async()=>{
    setup('<nav class="pagination">'+footer+'</nav>');check(!a.shuFindSectionNext(null));
   });
   await run('Unpaired Next is not treated as chapter navigation',async()=>{
    setup('<button>Next</button>');check(!a.shuFindSectionNext(null));
   });
   await run('Disabled Next inner span cannot be clicked',async()=>{
    setup(footer);document.querySelector('#next').disabled=true;check(!a.shuFindSectionNext(null));
   });
   await run('Hidden iframe Next cannot be clicked',async()=>{
    setup('<iframe id="iframe" style="display:none"></iframe>');const w=document.querySelector('iframe').contentWindow;w.document.body.innerHTML=footer;
    check(!a.shuFindSectionNext(w));
   });
   await run('Multiple ambiguous Next groups are not guessed',async()=>{
    setup(footer+footer);check(!a.shuFindSectionNext(null));
   });
   await run('Bare Next click without transition is not reported successful',async()=>{
    setup(footer);document.querySelector('#next').onclick=()=>{clicks++};check(!await a.clickNextSection()&&clicks===1);
   });
   await run('Task interruption confirmation supports plain Next',async()=>{
    setup(footer);document.querySelector('#next').onclick=()=>{document.body.insertAdjacentHTML('beforeend','<div role="dialog"><p>unfinished task</p><button id="force">Next</button></div>');document.querySelector('#force').onclick=()=>{clicks++;history.replaceState({},'','?chapterId=101')}};
    check(await a.clickNextSection()&&clicks===1);
   });
   const multiPopup=()=>'<div id="overlay"><section id="multi"><p>Which statements are correct? ()</p>'+['A','B','C','D','E'].map(letter=>'<label><input type="checkbox" value="'+letter+'">'+letter+'、 Option '+letter+'</label>').join('')+'</section><div id="actions"><button id="submitMulti">Submit</button></div></div>';
   const showResult=(label='Continuing')=>{
    document.querySelector('#actions').innerHTML='<p>Answer: A,B,C,D,E</p><span>What a pity. Keep up the good work!</span><button id="review">Looking back</button><button id="continue">'+label+'</button>';
    document.querySelector('#review').onclick=()=>{throw Error('review must never be clicked')};
    document.querySelector('#continue').onclick=()=>{clicks++;document.querySelector('#overlay').remove()};
   };
   await run('Checkbox popup is classified as multiple choice with all five labels',async()=>{
    setup(multiPopup());const q=a.extractHeuristicQuestion(document.querySelector('#multi'));check(q.type==='1'&&q.options.length===5&&q.question.includes('Which'));check(!q.question.includes('Option'));
   });
   await run('Separated multiple-choice answers retain every letter',async()=>{
    for(const text of ['ABCDE','A,B,C,D,E','A、B、C、D、E','答案：A B C D E','Answer: a,b,c,d,e'])check(a.parseAIAnswer('1',text).join('')==='ABCDE',text);
    check(a.parseAIAnswer('1','I cannot determine an answer').length===0);
   });
   await run('Repeated checkbox fill is idempotent and verifies all desired choices',async()=>{
    setup(multiPopup());const el=document.querySelector('#multi'),q=a.shuPopupQuestion(el);
    check(a.setHeuristicAnswer(['A','C','E'],q,el));check(a.setHeuristicAnswer(['A','C','E'],q,el));
    check([...el.querySelectorAll(':checked')].map(n=>n.value).join('')==='ACE');
    check(a.setHeuristicAnswer(['B','D'],q,el));check([...el.querySelectorAll(':checked')].map(n=>n.value).join('')==='BD');
   });
   await run('Incomplete checkbox selection fails verification',async()=>{
    setup(multiPopup());const el=document.querySelector('#multi');el.querySelector('input[value=C]').disabled=true;
    check(!a.setHeuristicAnswer(['A','B','C'],a.shuPopupQuestion(el),el));
   });
   await run('Screenshot result with Continuing resumes without another AI call or Submit',async()=>{
    setup(multiPopup());document.querySelector('input[value=E]').checked=true;showResult();let requests=0;
    a.answers(async()=>{requests++;return ['E']});
    check(await a.tryPopupQuiz([window],{play(){plays++}}));check(requests===0&&clicks===1&&plays===1&&!a.paused());
   });
   await run('Result is handled even inside the recently-answered cooldown',async()=>{
    setup(multiPopup());const el=document.querySelector('#multi');el.__cxHandledAt=Date.now();el.__cxHandledKey=a.shuPopupKey(el);showResult();
    a.answers(async()=>{throw Error('result must not query AI')});check(await a.tryPopupQuiz([window],null)&&clicks===1);
   });
   await run('Full multi-choice sequence: classify, fill all, submit, continue result',async()=>{
    setup(multiPopup());let requests=0,submits=0;
    a.answers(async q=>{requests++;check(q.type==='1');return a.parseAIAnswer(q.type,'A,B,C,D,E')});
    document.querySelector('#submitMulti').onclick=()=>{submits++;check(document.querySelectorAll(':checked').length===5);showResult()};
    check(await a.tryPopupQuiz([window],{play(){plays++}}));check(requests===1&&submits===1&&clicks===1&&plays===1);
   });
   await run('Delayed result actions are awaited instead of treating hidden Submit as completion',async()=>{
    setup(multiPopup());a.answers(async()=>['A','B']);
    document.querySelector('#submitMulti').onclick=()=>{document.querySelector('#submitMulti').hidden=true;document.querySelector('#actions').insertAdjacentHTML('beforeend','<p>Waiting for grading</p>');setTimeout(()=>showResult(),20)};
    check(await a.tryPopupQuiz([window],null));check(clicks===1&&!a.paused());
   });
   await run('No-op Continuing pauses once without resubmitting the old answer',async()=>{
    setup(multiPopup());showResult();document.querySelector('#continue').onclick=()=>{clicks++};
    a.answers(async()=>{throw Error('should not request AI')});check(!await a.tryPopupQuiz([window],null));check(clicks===1&&a.paused());
   });
   await run('Chinese result continuation remains supported',async()=>{
    setup(multiPopup());showResult('继续学习');check(await a.tryPopupQuiz([window],null)&&clicks===1);
   });
   await run('Reused popup element with a new question is not suppressed for 60 seconds',async()=>{
    setup(multiPopup());const el=document.querySelector('#multi');el.__cxHandledAt=Date.now();el.__cxHandledKey=a.shuPopupKey(el);check(a.wasHandledRecently(el));el.querySelector('p').textContent='A different question?';check(!a.wasHandledRecently(el));
   });
   await run('Continuing without video-result evidence is not auto-clicked',async()=>{
    setup('<button onclick="window.clicks++">Continuing</button>');a.answers();check(!await a.tryPopupQuiz([window],null)&&clicks===0);
   });
   const graded=(id,letters='A',state='wrong',multiple=false,n=4)=>'<section class="TiMu" id="'+id+'"><div class="Zy_TItle">Question '+id+'?</div><input type="hidden" name="answertype'+id+'" value="'+(multiple?'1':'0')+'"><ul>'+Array.from({length:n},(_,i)=>String.fromCharCode(65+i)).map(l=>'<li><label><input type="'+(multiple?'checkbox':'radio')+'" name="'+id+'" value="'+l+'" '+(letters.includes(l)?'checked':'')+'><span class="after">Option '+l+'</span></label></li>').join('')+'</ul><div class="feedback">My Answer: <span class="last">'+letters+'</span><i class="marking_'+(state==='wrong'?'cuo':state==='right'?'dui':'unknown')+'" style="display:inline-block;width:20px;height:20px"></i></div></section>';
   const reflect=(el,right)=>{el.querySelector('.last').textContent=[...el.querySelectorAll(':checked')].map(n=>n.value).join('');el.querySelector('i').className='marking_'+(right?'dui':'cuo');};
   await run('Wrong answer is excluded and correct questions stay unchanged without AI calls',async()=>{
    setup(graded('keep','D','right')+graded('change','A')+'<button id="resubmit">Submit</button>');a.answers(async()=>{throw Error('must not ask AI')});let attempted=[];
    document.querySelector('#resubmit').onclick=()=>{const el=document.querySelector('#change');attempted.push(el.querySelector(':checked').value);reflect(el,attempted.at(-1)==='C');clicks++};
    check(await a.shuReviewGraded(window)==='graded');check(attempted.join('')==='BC'&&clicks===2&&document.querySelector('#keep :checked').value==='D');
   });
   await run('All-wrong single choice stops when candidates are exhausted',async()=>{
    setup(graded('q','A')+'<button id="resubmit">Submit</button>');document.querySelector('#resubmit').onclick=()=>{clicks++;reflect(document.querySelector('#q'),false)};
    check(await a.shuReviewGraded(window)==='blocked'&&clicks===3&&a.paused());
   });
   await run('Multi-choice candidates never repeat and stop at five extra submissions',async()=>{
    setup(graded('q','A','wrong',true,5)+'<button id="resubmit">Submit</button>');let choices=[];
    document.querySelector('#resubmit').onclick=()=>{clicks++;reflect(document.querySelector('#q'),false);choices.push(document.querySelector('.last').textContent)};
    check(await a.shuReviewGraded(window)==='blocked'&&clicks===5&&new Set(choices).size===5&&!choices.includes('A'));
   });
   await run('Stale grading stops after one submission instead of guessing another candidate',async()=>{
    setup(graded('q','A')+'<button onclick="window.clicks++">Submit</button>');check(await a.shuReviewGraded(window)==='blocked'&&clicks===1);
   });
   await run('Unknown grading icon stops without changing answers',async()=>{
    setup(graded('q','A','unknown')+'<button onclick="window.clicks++">Submit</button>');check(await a.shuReviewGraded(window)==='blocked'&&clicks===0&&document.querySelector(':checked').value==='A');
   });
   await run('No enabled submit entry means no candidate retry',async()=>{
    setup(graded('q','A')+'<button disabled>Submit</button>');check(await a.shuReviewGraded(window)==='blocked'&&clicks===0);
   });
   await run('Automatic-submit disabled leaves graded result untouched',async()=>{
    setup(graded('q','A')+'<button onclick="window.clicks++">Submit</button>');a.configure({autoSubmit:false});check(await a.shuReviewGraded(window)==='graded'&&clicks===0);
   });
   await run('Correct graded result never asks AI or submits again',async()=>{
    setup(graded('q','D','right')+'<button onclick="window.clicks++">Submit</button>');check(await a.shuReviewGraded(window)==='graded'&&clicks===0);
   });
   await run('403 appearing after submission latches stop, no second candidate',async()=>{
    setup(graded('q','A')+'<button id="resubmit">Submit</button>');document.querySelector('#resubmit').onclick=()=>{clicks++;document.body.innerHTML='<h1>403 Forbidden</h1>'};
    check(await a.shuReviewGraded(window)==='blocked'&&clicks===1);document.body.innerHTML='<p>normal</p>';check(!a.shuCourseAccess());
   });
   await run('403 in nested course frame is detected before submitting',async()=>{
    setup(graded('q','A')+'<button onclick="window.clicks++">Submit</button><iframe></iframe>');document.querySelector('iframe').contentDocument.body.innerHTML='<h1>403 Forbidden</h1>';
    check(await a.shuReviewGraded(window)==='blocked'&&clicks===0);
   });
   await run('Normal question mentioning HTTP 403 is not mistaken for an error page',async()=>{
    setup('<section>What does HTTP 403 Forbidden mean?</section>');check(a.shuCourseAccess());
   });
   await run('Successful AI answers are memoized including concurrent requests',async()=>{
    setup('');let requests=0;a.uncached(async()=>{requests++;return ['B']});const q={type:'0',question:'Cache fixture',options:['one','two']};
    const results=await Promise.all([a.cachedAnswers(q),a.cachedAnswers(q)]);check(requests===1&&results.every(x=>x[0]==='B'));
   });
   await run('End-to-end work handler recognizes a graded page instead of normal AI answering',async()=>{
    const {outer,inner}=workFixture();inner.contentDocument.body.innerHTML=graded('q','A')+'<button id="resubmit">Submit</button>';a.answers(async()=>{throw Error('graded page must not query AI')});
    inner.contentDocument.querySelector('#resubmit').onclick=()=>{clicks++;reflect(inner.contentDocument.querySelector('#q'),true)};
    check(await a.workTask(outer,window)==='graded'&&clicks===1);
   });
   const noticeText='Please do it again without reaching the line';
   await run('Screenshot grading notice automatically chooses OK',async()=>{
    setup(dialog(noticeText,'OK','Cancel'));check(await a.handleSubmitConfirmModal([window],window)==='retry_notice');check(clicks===1&&!document.querySelector('#modal'));
   });
   await run('Chinese retry notice closes without being mistaken for unanswered warning',async()=>{
    setup(dialog('未达标，请重做','确定','取消'));check(await a.handleSubmitConfirmModal([window],window)==='retry_notice'&&clicks===1);
   });
   await run('Submit modal replaced in place by retry notice is handled',async()=>{
    setup(dialog());document.querySelector('#modal button:last-child').onclick=()=>{clicks++;document.querySelector('#modal').innerHTML='<p>'+noticeText+'</p><button>Cancel</button><button id="okAfter">OK</button>';document.querySelector('#okAfter').onclick=()=>{clicks++;document.querySelector('#modal').remove()}};
    check(await a.handleSubmitConfirmModal([window],window)==='retry_notice'&&clicks===2);
   });
   await run('Unrelated OK Cancel dialog is left alone',async()=>{
    setup(dialog('Delete this item?','OK','Cancel'));check(await a.shuDismissGradeNotice([window])==='none'&&clicks===0);
   });
   await run('Non-closing grading notice is clicked only once',async()=>{
    setup(dialog(noticeText,'OK','Cancel'));document.querySelector('#modal button:last-child').onclick=()=>{clicks++};check(await a.shuDismissGradeNotice([window])==='blocked'&&clicks===1);
   });
   await run('Retry notice in outer frame closes while grading inner quiz',async()=>{
    setup('<iframe></iframe>'+dialog(noticeText,'OK','Cancel'));const w=document.querySelector('iframe').contentWindow;check(await a.handleSubmitConfirmModal([w,window],w)==='retry_notice'&&clicks===1);
   });
   await run('403 prevents automatic grading-notice click',async()=>{
    setup('<h1>403 Forbidden</h1>'+dialog(noticeText,'OK','Cancel'));check(await a.shuDismissGradeNotice([window])==='blocked'&&clicks===0);
   });
   await run('Bounded candidate loop continues after dismissing below-threshold notice',async()=>{
    setup(graded('q','A')+'<button id="resubmit">Submit</button>');let submits=0;
    document.querySelector('#resubmit').onclick=()=>{submits++;const el=document.querySelector('#q');const correct=el.querySelector(':checked').value==='C';reflect(el,correct);if(!correct)document.body.insertAdjacentHTML('beforeend',dialog(noticeText,'OK','Cancel'))};
    check(await a.shuReviewGraded(window)==='graded');check(submits===2&&clicks===1&&!a.paused());
   });
   const readonlyGrade=(el,{removeTitle=false,prefix=true}={})=>{
    reflect(el,true);
    for(const input of el.querySelectorAll('input'))input.remove();
    for(const [i,li] of [...el.querySelectorAll('li')].entries())li.textContent=(prefix?String.fromCharCode(65+i)+'、 ':'')+'Option '+String.fromCharCode(65+i);
    if(removeTitle)el.querySelector('.Zy_TItle')?.remove();
    el.querySelector('.feedback').insertAdjacentHTML('beforeend','<p>Right answer: '+el.querySelector('.last').textContent+'</p><strong>50.0 score</strong>');
   };
   await run('Successful resubmit switches to readonly prefixed options without false timeout',async()=>{
    setup(graded('q','A')+'<button id="resubmit">Submit</button>');document.querySelector('#resubmit').onclick=()=>{clicks++;readonlyGrade(document.querySelector('#q'));document.querySelector('#resubmit').remove()};
    check(await a.shuReviewGraded(window)==='graded'&&clicks===1&&!a.paused());
   });
   await run('Readonly result without original question extractor matches preserved question ID',async()=>{
    setup(graded('q','A')+'<button id="resubmit">Submit</button>');document.querySelector('#resubmit').onclick=()=>{clicks++;readonlyGrade(document.querySelector('#q'),{removeTitle:true});document.querySelector('#resubmit').remove()};
    check(await a.shuReviewGraded(window)==='graded'&&clicks===1&&!a.paused());
   });
   await run('Readonly multi-choice result can lose hidden type input',async()=>{
    setup(graded('q','A','wrong',true,4)+'<button id="resubmit">Submit</button>');document.querySelector('#resubmit').onclick=()=>{clicks++;readonlyGrade(document.querySelector('#q'));document.querySelector('#resubmit').remove()};
    check(await a.shuReviewGraded(window)==='graded'&&clicks===1);
   });
   await run('All-correct existing readonly result does not require writable controls',async()=>{
    setup(graded('q','D','right'));readonlyGrade(document.querySelector('#q'),{removeTitle:true});check(await a.shuReviewGraded(window)==='graded'&&!a.paused());
   });
   await run('Success markers for a different answer do not approve the pending candidate',async()=>{
    setup(graded('q','A')+'<button id="resubmit">Submit</button>');document.querySelector('#resubmit').onclick=()=>{clicks++;document.querySelector('input[value=D]').checked=true;readonlyGrade(document.querySelector('#q'))};
    check(await a.shuReviewGraded(window)==='blocked'&&clicks===1);
   });
   await run('Missing graded question cannot be mistaken for whole-quiz success',async()=>{
    setup(graded('keep','D','right')+graded('q','A')+'<button id="resubmit">Submit</button>');document.querySelector('#resubmit').onclick=()=>{clicks++;readonlyGrade(document.querySelector('#q'));document.querySelector('#keep').remove()};
    check(await a.shuReviewGraded(window)==='blocked'&&clicks===1);
   });
   await run('Same ID with genuinely reordered options is rejected as a pending match',async()=>{
    setup(graded('q','A'));const before=a.shuGradedItems(window)[0];const spans=document.querySelectorAll('.after');spans[0].textContent='Option B';spans[1].textContent='Option A';check(!a.shuMatchGradedItem(before,a.shuGradedItems(window)));
   });
   await run('Full chapter loop retries wrong answer, accepts readonly success, and clicks Next once',async()=>{
    setup('<iframe id="iframe"></iframe>'+footer);a.configure({autoWork:true,autoJump:true});
    const cards=document.querySelector('#iframe').contentWindow;
    cards.document.body.innerHTML='<div id="job"><span class="ans-job-icon" style="display:block;width:12px;height:12px"></span><iframe id="work"></iframe></div>';
    const outer=cards.document.querySelector('#work');Object.defineProperty(outer,'src',{value:'https://mooc-test.chaoxing.com/ananas/modules/work/index.html'});outer.contentDocument.body.innerHTML='<iframe></iframe>';
    const inner=outer.contentDocument.querySelector('iframe');inner.contentDocument.body.innerHTML=graded('q','A')+'<button id="resubmit">Submit</button>';let submits=0;
    inner.contentDocument.querySelector('#resubmit').onclick=()=>{submits++;readonlyGrade(inner.contentDocument.querySelector('#q'));inner.contentDocument.querySelector('#resubmit').remove();cards.document.querySelector('#job').classList.add('ans-job-finished')};
    document.querySelector('#next').onclick=()=>{clicks++;history.replaceState({},'','?chapterId=101')};
    check(await a.chapterLoop());check(submits===1&&clicks===1&&!a.paused());
   });
   await run('Explicit resume reschedules current chapter, but cannot override 403 stop',async()=>{
    setup('');a.prepareResume();a.togglePause();check(!a.paused()&&a.scanURL()==='');document.body.innerHTML='<h1>403 Forbidden</h1>';a.shuCourseAccess();a.togglePause();check(a.paused());
   });
   const boolFixture=(answer='True',reverse=false)=>{
    setup(graded('bool','A','wrong',false,2)+'<button id="resubmit">Submit</button>');
    const el=document.querySelector('#bool');const opts=reverse?['False','True']:['True','False'];
    [...el.querySelectorAll('.after')].forEach((n,i)=>n.textContent=opts[i]);
    el.querySelector('.last').textContent=answer;el.querySelector('input[type=hidden]').value='3';return el;
   };
   await run('Screenshot My Answer True maps to A instead of an empty answer',async()=>{
    const el=boolFixture();check(a.shuFeedback(el).letters==='A');
   });
   await run('My Answer False maps to B rather than bogus option F',async()=>{
    const el=boolFixture('False');check(a.shuFeedback(el).letters==='B');
   });
   await run('Reversed boolean option order is mapped from actual labels',async()=>{
    const el=boolFixture('True',true);check(a.shuFeedback(el).letters==='B');el.querySelector('.last').textContent='False';check(a.shuFeedback(el).letters==='A');
   });
   await run('Chinese boolean feedback maps against English options',async()=>{
    const el=boolFixture('正确');check(a.shuFeedback(el).letters==='A');el.querySelector('.last').textContent='错误';check(a.shuFeedback(el).letters==='B');
   });
   await run('Boolean wrong answer retries the opposite value and recognizes fresh textual grading',async()=>{
    const el=boolFixture();document.querySelector('#resubmit').onclick=()=>{clicks++;check(el.querySelector(':checked').value==='B');el.querySelector('.last').textContent='False';el.querySelector('i').className='marking_dui'};
    check(await a.shuReviewGraded(window)==='graded'&&clicks===1&&!a.paused());
   });
   await run('Readonly boolean grading retains identity when hidden type and inputs disappear',async()=>{
    const el=boolFixture();document.querySelector('#resubmit').onclick=()=>{clicks++;el.querySelector('.last').textContent='False';el.querySelector('i').className='marking_dui';el.querySelectorAll('input').forEach(n=>n.remove());el.querySelector('.feedback').insertAdjacentHTML('beforeend','<p>Right answer: False</p>')};
    check(await a.shuReviewGraded(window)==='graded'&&clicks===1);
   });
   await run('Unmappable boolean answer stops rather than assuming option order',async()=>{
    setup(graded('q','A'));document.querySelector('.last').textContent='False';check(a.shuFeedback(document.querySelector('.TiMu')).letters==='');
   });
   await run('Unreadable quiz frame pauses without throwing or submitting',async()=>{
    setup('');const blocked={get document(){throw new DOMException('Cross-origin frame','SecurityError')}};
    check(await a.shuReviewGraded(blocked,[blocked,window])==='blocked'&&a.paused()&&clicks===0);
   });
   await run('Cross-origin transition after candidate click stops without another attempt',async()=>{
    const el=boolFixture();let readable=true;const target={get document(){if(!readable)throw new DOMException('Cross-origin frame','SecurityError');return document},location};
    document.querySelector('#resubmit').onclick=()=>{clicks++;readable=false};
    check(await a.shuReviewGraded(target,[target,window])==='blocked'&&clicks===1&&a.paused());
   });
   await run('Transient unreadable window recovers to graded success and Next with one submission',async()=>{
    setup(graded('q','A')+'<button id="resubmit">Submit</button>'+footer);let readable=true,submits=0;
    const target={get document(){if(!readable)throw new DOMException('Cross origin','SecurityError');return document},location};
    document.querySelector('#resubmit').onclick=()=>{submits++;readable=false;setTimeout(()=>{readonlyGrade(document.querySelector('#q'));document.querySelector('#resubmit').remove();readable=true},100)};
    document.querySelector('#next').onclick=()=>{clicks++;history.replaceState({},'','?chapterId=101')};
    check(await a.shuReviewGraded(target,[target,window])==='graded');check(await a.clickNextSection());check(submits===1&&clicks===1&&!a.paused());
   });
   await run('Replaced quiz iframe at same location is reacquired without resubmission',async()=>{
    setup('<div id="host"><iframe id="quiz"></iframe></div>');const oldFrame=document.querySelector('#quiz');const oldWin=oldFrame.contentWindow;oldWin.document.body.innerHTML=graded('q','A')+'<button id="resubmit">Submit</button>';
    oldWin.document.querySelector('#resubmit').onclick=()=>{clicks++;const row=oldWin.document.querySelector('#q');readonlyGrade(row);const result=row.outerHTML;const replacement=document.createElement('iframe');replacement.id='quiz';oldFrame.replaceWith(replacement);setTimeout(()=>{replacement.contentDocument.body.innerHTML=result},100)};
    check(await a.shuReviewGraded(oldWin,[oldWin,window])==='graded'&&clicks===1&&!a.paused());
   });
   await run('403 appearing while waiting for iframe recovery stops without another click',async()=>{
    setup(graded('q','A')+'<button id="resubmit">Submit</button>');let readable=true;const target={get document(){if(!readable)throw new DOMException('Cross origin','SecurityError');return document},location};
    document.querySelector('#resubmit').onclick=()=>{clicks++;readable=false;setTimeout(()=>{document.body.insertAdjacentHTML('afterbegin','<h1>403 Forbidden</h1>')},90)};
    check(await a.shuReviewGraded(target,[target,window])==='blocked'&&clicks===1&&a.paused());
   });
   await run('Manual chapter change during recovery does not continue submitting old quiz',async()=>{
    setup(graded('q','A')+'<button id="resubmit">Submit</button>');let readable=true;const target={get document(){if(!readable)throw new DOMException('Cross origin','SecurityError');return document},location};
    document.querySelector('#resubmit').onclick=()=>{clicks++;readable=false;setTimeout(()=>history.replaceState({},'','?chapterId=102'),90)};
    check(await a.shuReviewGraded(target,[target,window])==='blocked'&&clicks===1);
   });
   await run('Result rerender changes DOM row ID but content still matches and advances Next',async()=>{
    setup(graded('q','A')+'<button id="resubmit">Submit</button>'+footer);let submits=0;
    document.querySelector('#resubmit').onclick=()=>{submits++;const el=document.querySelector('#q');readonlyGrade(el);el.id='result-row-900';document.querySelector('#resubmit').remove()};
    document.querySelector('#next').onclick=()=>{clicks++;history.replaceState({},'','?chapterId=101')};
    check(await a.shuReviewGraded(window)==='graded');check(await a.clickNextSection());check(submits===1&&clicks===1&&!a.paused());
   });
   await run('HTML entity and line break differences do not invalidate identical rendered options',async()=>{
    setup(graded('q','A')+'<button id="resubmit">Submit</button>');document.querySelector('.after').innerHTML='A &amp; B<br> C';
    document.querySelector('#resubmit').onclick=()=>{clicks++;const el=document.querySelector('#q');readonlyGrade(el);el.querySelector('li').textContent='A、 A & B C';document.querySelector('#resubmit').remove()};
    check(await a.shuReviewGraded(window)==='graded'&&clicks===1);
   });
   await run('Changed actual question ID is rejected even when stem matches',async()=>{
    setup(graded('q','A'));const el=document.querySelector('#q');el.dataset.questionid='111';const before=a.shuGradedItems(window)[0];el.dataset.questionid='222';check(!a.shuMatchGradedItem(before,a.shuGradedItems(window)));
   });
   await run('Reused DOM row ID cannot hide a different question stem',async()=>{
    setup(graded('q','A'));const before=a.shuGradedItems(window)[0];document.querySelector('.Zy_TItle').textContent='Different question?';check(!a.shuMatchGradedItem(before,a.shuGradedItems(window)));
   });
   await run('Different row IDs with missing options do not match on stem alone',async()=>{
    setup(graded('q','A'));const before=a.shuGradedItems(window)[0];document.querySelector('#q').id='result';document.querySelector('ul').remove();check(!a.shuMatchGradedItem(before,a.shuGradedItems(window)));
   });
   await run('Different image options remain distinct during result normalization',async()=>{
    setup(graded('q','A'));const before=a.shuGradedItems(window)[0];
    before.identity.options=['[img:/a.png:]','OptionB','OptionC','OptionD'];
    const after=a.shuGradedItems(window)[0];after.identity.options=['[img:/b.png:]','OptionB','OptionC','OptionD'];
    check(!a.shuMatchGradedItem(before,[after]));
   });
   await run('Subscript and superscript options remain distinct',async()=>{
    setup(graded('q','A'));document.querySelector('.after').innerHTML='x<sub>2</sub>';const before=a.shuGradedItems(window)[0];
    document.querySelector('.after').innerHTML='x<sup>2</sup>';check(!a.shuMatchGradedItem(before,a.shuGradedItems(window)));
   });
   const completedFixture=()=>{
    setup('<div id="quizJob"><span class="ans-job-icon"></span><iframe id="quizFrame"></iframe></div><div id="otherJob"><span class="ans-job-icon"></span></div>'+footer);
    const win=document.querySelector('#quizFrame').contentWindow;win.document.body.innerHTML=graded('q','A')+'<button id="resubmit">Submit</button>';
    win.document.querySelector('#resubmit').onclick=()=>{clicks++;const el=win.document.querySelector('#q');el.querySelector('input[value=D]').checked=true;readonlyGrade(el);win.document.querySelector('#resubmit').remove()};
    return win;
   };
   await run('New completion marker on this quiz plus all-correct result ends retry and allows Next',async()=>{
    const win=completedFixture(),button=win.document.querySelector('#resubmit'),submit=button.onclick;button.onclick=()=>{submit();document.querySelector('#quizJob').classList.add('ans-job-finished')};
    document.querySelector('#next').onclick=()=>{clicks++;history.replaceState({},'','?chapterId=101')};
    check(await a.shuReviewGraded(win,[win,window])==='graded');check(await a.clickNextSection());check(clicks===2&&!a.paused());
   });
   await run('Other task completion cannot approve a mismatched quiz result',async()=>{
    const win=completedFixture(),button=win.document.querySelector('#resubmit'),submit=button.onclick;button.onclick=()=>{submit();document.querySelector('#otherJob').classList.add('ans-job-finished')};
    check(await a.shuReviewGraded(win,[win,window])==='blocked'&&clicks===1&&a.paused());
   });
   await run('Existing completion marker cannot approve a new mismatched submission',async()=>{
    const win=completedFixture();document.querySelector('#quizJob').classList.add('ans-job-finished');check(await a.shuReviewGraded(win,[win,window])==='blocked'&&clicks===1);
   });
   await run('New task completion accepts final grading with remaining wrong answers',async()=>{
    const win=completedFixture(),button=win.document.querySelector('#resubmit'),submit=button.onclick;button.onclick=()=>{submit();win.document.querySelector('i').className='marking_cuo';document.querySelector('#quizJob').classList.add('ans-job-finished')};
    check(await a.shuReviewGraded(win,[win,window])==='graded'&&clicks===1&&!a.paused());
   });
   const passedWrongFixture=()=>{
    const win=completedFixture();win.document.querySelector('#resubmit').remove();win.document.querySelectorAll('input').forEach(n=>n.remove());
    win.document.body.insertAdjacentHTML('beforeend',graded('q2','C','right')+graded('q3','D','right'));
    document.querySelector('#next').onclick=()=>{clicks++;history.replaceState({},'','?chapterId=101')};return win;
   };
   await run('Screenshot final grade with one wrong answer and completed task proceeds to Next',async()=>{
    const win=passedWrongFixture();document.querySelector('#quizJob').classList.add('ans-job-finished');
    check(await a.shuReviewGraded(win,[win,window])==='graded');check(await a.clickNextSection());check(clicks===1&&!a.paused());
   });
   await run('Final grade with wrong answers and no completion marker still pauses',async()=>{
    const win=passedWrongFixture();check(await a.shuReviewGraded(win,[win,window])==='blocked'&&clicks===0&&a.paused());
   });
   await run('Sibling completed task does not authorize Next on wrong-answer result',async()=>{
    const win=passedWrongFixture();document.querySelector('#otherJob').classList.add('ans-job-finished');check(await a.shuReviewGraded(win,[win,window])==='blocked'&&clicks===0);
   });
   await run('Waits for delayed task completion without another submission',async()=>{
    const win=passedWrongFixture();setTimeout(()=>document.querySelector('#quizJob').classList.add('ans-job-finished'),25);
    check(await a.shuReviewGraded(win,[win,window])==='graded');check(await a.clickNextSection());check(clicks===1&&!a.paused());
   });
   await run('Quiz without its own task icon cannot inherit a sibling completion marker',async()=>{
    const win=passedWrongFixture(),html=win.document.body.innerHTML;document.querySelector('#quizJob .ans-job-icon').remove();document.querySelector('#otherJob .ans-job-icon').classList.add('ans-job-finished');
    const wrapper=document.createElement('div');document.body.prepend(wrapper);wrapper.append(document.querySelector('#quizJob'),document.querySelector('#otherJob'));
    const moved=document.querySelector('#quizFrame').contentWindow;moved.document.body.innerHTML=html;
    check(await a.shuReviewGraded(moved,[moved,window])==='blocked'&&clicks===0);
   });
   await run('Visible below-threshold banner overrides inconsistent completed marker',async()=>{
    const win=passedWrongFixture();document.querySelector('#quizJob').classList.add('ans-job-finished');win.document.body.insertAdjacentHTML('afterbegin','<p>Please do it again without reaching the line</p>');
    check(await a.shuReviewGraded(win,[win,window])==='blocked'&&clicks===0);
   });
   await run('403 stops completed-task wrong-answer result from proceeding',async()=>{
    const win=passedWrongFixture();document.querySelector('#quizJob').classList.add('ans-job-finished');document.body.insertAdjacentHTML('afterbegin','<h1>403 Forbidden</h1>');
    check(await a.shuReviewGraded(win,[win,window])==='blocked'&&clicks===0&&a.paused());
   });
   await run('Full chapter loop submits once, accepts completed quiz with one wrong, clicks Next once',async()=>{
    setup('<iframe id="iframe"></iframe>'+footer);a.configure({autoWork:true,autoJump:true});a.answers(async()=>['B']);
    const cards=document.querySelector('#iframe').contentWindow;
    cards.document.body.innerHTML='<div id="job"><span class="ans-job-icon" style="display:block;width:12px;height:12px"></span><iframe id="work"></iframe></div>';
    const outer=cards.document.querySelector('#work');Object.defineProperty(outer,'src',{value:'https://mooc-test.chaoxing.com/ananas/modules/work/index.html'});outer.contentDocument.body.innerHTML='<iframe></iframe>';
    const inner=outer.contentDocument.querySelector('iframe');inner.contentDocument.body.innerHTML=graded('q','A')+graded('q2','A')+graded('q3','A')+'<button id="resubmit">Submit</button>';
    inner.contentDocument.querySelectorAll('.feedback').forEach(n=>n.remove());let submits=0;
    inner.contentDocument.querySelector('#resubmit').onclick=()=>{submits++;inner.contentDocument.body.innerHTML=graded('q','B','wrong')+graded('q2','B','right')+graded('q3','B','right');inner.contentDocument.querySelectorAll('input').forEach(n=>n.remove());cards.document.querySelector('#job').classList.add('ans-job-finished')};
    document.querySelector('#next').onclick=()=>{clicks++;history.replaceState({},'','?chapterId=101')};
    check(await a.chapterLoop());check(submits===1&&clicks===1&&!a.paused());a.answers();
   });
   return results;
  });
  for(const r of results)console.log(`${r.ok?'PASS':'FAIL'} ${r.name}${r.error?': '+r.error:''}`);
  fs.writeFileSync('work/pr6-test-results.json',JSON.stringify({tests:results.length,passed:results.filter(r=>r.ok).length,failed:results.filter(r=>!r.ok),errors,network},null,2));
  assert.equal(results.filter(r=>!r.ok).length,0);assert.deepEqual(errors,[]);assert.equal(network,0);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
