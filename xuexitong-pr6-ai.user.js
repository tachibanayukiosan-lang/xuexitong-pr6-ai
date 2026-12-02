// ==UserScript==
// @name         学习通刷课助手1.0
// @namespace    cx-auto-study
// @version      1.0.11.12
// @description  学习通任务点自动完成:视频/音频静音连播、智能进度条拖动、同节多标签页遍历、弹题与测验自动答题(内置TTF字形解密 + 多平台AI作答)、二次弹窗安全确认、任务点完成检测与保底重试
// @author       cx-auto-study contributors
// @license      MIT
// @homepageURL  https://github.com/DaRin1403/xuexitong-autostudy
// @match        http://*/*
// @match        https://*/*
// @run-at       document-end
// @grant        GM_getValue
// @grant        GM_info
// @grant        GM_setValue
// @grant        GM_xmlhttpRequest
// @connect      127.0.0.1
// @connect      api.tikuhai.com
// @connect      cx.icodef.com
// @connect      tk.enncy.cn
// @connect      api.muketool.com
// @connect      api.deepseek.com
// @connect      api.siliconflow.cn
// @connect      api.minimaxi.com
// @connect      open.bigmodel.cn
// @connect      dashscope.aliyuncs.com
// @connect      api.moonshot.cn
// @connect      api.openai.com
// @connect      www.forestpolice.org
// @connect      cdn.jsdelivr.net
// @connect      *
// @noframes
// ==/UserScript==

// 非官方修改版，基于上游 PR #6；由 OpenAI Codex（AI）辅助修改与测试。
// 本改版问题请向分发者反馈；真实课程兼容性仍需使用者验证。
/*
MIT License

Copyright (c) 2025 cx-auto-study contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/

(function () {
  'use strict';

  /* ==================== AI 平台预设 ==================== */
  const PROVIDERS = {
    deepseek: { name: 'DeepSeek', url: 'https://api.deepseek.com/v1/chat/completions', model: 'deepseek-chat' },
    siliconflow: { name: '硅基流动', url: 'https://api.siliconflow.cn/v1/chat/completions', model: 'deepseek-ai/DeepSeek-V3' },
    minimax: { name: 'MiniMax', url: 'https://api.minimaxi.com/v1/chat/completions', model: 'MiniMax-Text-01' },
    zhipu: { name: '智谱 AI', url: 'https://open.bigmodel.cn/api/paas/v4/chat/completions', model: 'glm-4-plus' },
    qwen: { name: '通义千问', url: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions', model: 'qwen-plus' },
    kimi: { name: 'Kimi', url: 'https://api.moonshot.cn/v1/chat/completions', model: 'moonshot-v1-8k' },
    openai: { name: 'OpenAI', url: 'https://api.openai.com/v1/chat/completions', model: 'gpt-4o-mini' },
    custom: { name: '自定义', url: '', model: '' }
  };

  function inferProviderFromUrl(url) {
    const u = String(url || '').trim();
    for (const [k, v] of Object.entries(PROVIDERS)) {
      if (k !== 'custom' && v.url && u.startsWith(v.url.replace(/\/chat\/completions$/, ''))) return k;
    }
    return u ? 'custom' : 'deepseek';
  }

  /* ==================== 配置 ==================== */
  const DEFAULT_CONFIG = {
    courseSites: '*.chaoxing.com',
    speed: 2,                  // 视频倍速(默认 2x 最快;1 = 原速最安全)
    dragVideoProgress: false,  // 拖动视频进度条(仅对完成条件为时长>90%且未禁拖拽的视频生效)
    autoVideo: true,           // 自动处理视频任务
    autoAudio: true,           // 自动处理音频任务
    autoWork: true,            // 自动做章节测验
    autoSubmit: true,          // 填写完成度（非正确率）达标自动提交测验
    autoJump: true,            // 本章完成后自动切下一章(含同小节多标签页遍历)
    answerIntervalMin: 0,      // 每题最小间隔(秒,0=最快)
    answerIntervalMax: 0,      // 每题最大间隔(秒,0=最快)
    submitDelayMin: 0,         // 提交前最小延迟(秒,0=最快)
    submitDelayMax: 0,         // 提交前最大延迟(秒,0=最快)
    minAccuracy: 0.6,          // 最低填写完成度（非正确率）,低于则暂存不提交
    quizDelayMin: 0,           // 弹题作答前等待(秒,0=最快)
    quizDelayMax: 0,
    dailyLimitMinutes: 0,      // 每日刷课时长上限(分钟),0 = 不限
    deliberateErrorRate: 0,    // 故意答错率 0~0.2(0=不故意错)
    aiEnabled: false,          // 启用 AI 答题(需填 key)
    aiProvider: 'deepseek',    // 当前选择的 AI 平台
    aiKey: '',                 // 个人 API Key:点面板 ⚙ 填写(只存本机)
    aiUrl: 'https://api.deepseek.com/v1/chat/completions',
    aiModel: 'deepseek-chat',
    useTiku: false,            // 免费题库站(默认关闭,纯 AI 答题)
    reportUrl: '',             // 状态上报地址(调试用,留空=关闭)
  };

  function loadConfig() {
    try {
      const saved = (typeof GM_getValue !== 'undefined')
        ? GM_getValue('cxConfig', null)
        : JSON.parse(localStorage.getItem('cxConfig') || 'null');
      if (saved && typeof saved === 'object') {
        const cfg = Object.assign({}, DEFAULT_CONFIG, saved);
        if (!saved.aiProvider || !PROVIDERS[saved.aiProvider]) {
          cfg.aiProvider = inferProviderFromUrl(cfg.aiUrl);
        }
        return cfg;
      }
    } catch (e) { /* ignore */ }
    return Object.assign({}, DEFAULT_CONFIG);
  }
  function saveConfig(cfg) {
    try {
      if (typeof GM_setValue !== 'undefined') GM_setValue('cxConfig', cfg);
      else localStorage.setItem('cxConfig', JSON.stringify(cfg));
    } catch (e) { /* ignore */ }
  }
  // Exact host/origin matching; pasted course links are reduced to their origin.
  function shuParseSites(text) {
    const sites=[];
    for(const line of String(text||'').split(/\r?\n/)){
      const raw=line.trim();if(!raw)continue;
      const wildcard=raw.startsWith('*.');
      const value=wildcard?raw.slice(2):raw;
      const explicit=/^https?:\/\//i.test(value);
      if(/\s/.test(value)||value.includes('*')||(/^[\w+.-]+:/.test(value)&&!explicit&&!/^[^/:]+:\d+(?:\/|$)/.test(value)))throw Error('网址格式不正确：'+raw);
      let url;try{url=new URL(explicit?value:'https://'+value);}catch(e){throw Error('无法识别网址：'+raw);}
      if(!['http:','https:'].includes(url.protocol)||!url.hostname||url.username||url.password||(wildcard&&(url.port||explicit||url.pathname!=='/')))throw Error('请填写网站域名或 HTTP/HTTPS 课程链接：'+raw);
      const site=wildcard?'*.'+url.hostname.toLowerCase():explicit?url.origin:url.host.toLowerCase();
      if(!sites.includes(site))sites.push(site);
    }
    return sites;
  }
  function shuSiteAllowed(href=location.href) {
    try{
      const url=new URL(href);if(!['http:','https:'].includes(url.protocol))return false;
      return shuParseSites(CONFIG.courseSites).some(site=>{
        if(site.startsWith('*.')){const host=site.slice(2);return !url.port&&(url.hostname===host||url.hostname.endsWith('.'+host));}
        if(site.includes('://'))return url.origin===site;
        return url.host===site;
      });
    }catch(e){return false;}
  }

  let CONFIG = loadConfig();
  try {
    const MIG = 'cxMigV105';
    const done = (typeof GM_getValue !== 'undefined') ? GM_getValue(MIG, false) : localStorage.getItem(MIG);
    if (!done) {
      CONFIG.dailyLimitMinutes = 0;
      CONFIG.speed = 2;
      saveConfig(CONFIG);
      if (typeof GM_setValue !== 'undefined') GM_setValue(MIG, true);
      else localStorage.setItem(MIG, '1');
    }
  } catch (e) { /* ignore */ }
  if (CONFIG.speed > 2) { CONFIG.speed = 2; }

  /* 题目收集器 */
  let COLLECTED = [];
  try {
    COLLECTED = (typeof GM_getValue !== 'undefined')
      ? GM_getValue('cxQuestions', [])
      : JSON.parse(localStorage.getItem('cxQuestions') || '[]');
    if (!Array.isArray(COLLECTED)) COLLECTED = [];
  } catch (e) { COLLECTED = []; }
  function recordQuestion(q, answer) {
    try {
      COLLECTED.push({ q: q.question, t: String(q.type), o: (q.options || []).join('§'), a: (answer || []).join('|') });
      if (COLLECTED.length > 5000) COLLECTED = COLLECTED.slice(-5000);
      if (typeof GM_setValue !== 'undefined') GM_setValue('cxQuestions', COLLECTED);
      else localStorage.setItem('cxQuestions', JSON.stringify(COLLECTED));
    } catch (e) { /* ignore */ }
  }
  function exportQuestions() {
    if (!COLLECTED.length) { log('📋 还没有收集到题目(做完学习检测/弹题后自动收集)', 'warn'); return; }
    const data = JSON.stringify(COLLECTED);
    const done = () => log(`📋 已导出 ${COLLECTED.length} 道题,全选复制发给 AI 助手`, 'ok');
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(data).then(done).catch(() => { showExportBox(data); });
      } else showExportBox(data);
    } catch (e) { showExportBox(data); }
  }
  function showExportBox(data) {
    const ta = document.createElement('textarea');
    ta.value = data;
    ta.style.cssText = 'position:fixed;left:16px;bottom:16px;width:460px;height:220px;z-index:2147483647;background:rgba(255,255,255,0.95);color:#3b3b43;border:1px solid rgba(255,255,255,0.6);border-radius:8px;padding:8px;font:12px monospace;box-shadow:0 8px 32px rgba(160,60,120,0.22)';
    document.body.appendChild(ta);
    ta.focus(); ta.select();
    ta.addEventListener('blur', () => { try { ta.remove(); } catch (e) {} });
    log('📋 题目数据已生成在左下角文本框,全选(Ctrl+A)复制后发给 AI 助手', 'ok');
  }

  /* ==================== 工具函数 ==================== */
  const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));
  const randomSleep = (min, max) => sleep(Math.floor(Math.random() * (max - min + 1)) + min);

  function waitElementLoaded(win, selector, timeoutMs = 60000) {
    return new Promise((resolve, reject) => {
      const start = Date.now();
      const timer = setInterval(() => {
        try {
          if (win.document.querySelector(selector)) { clearInterval(timer); resolve(); return; }
        } catch (e) { /* iframe 未就绪 */ }
        if (Date.now() - start > timeoutMs) { clearInterval(timer); reject(new Error('等待元素超时: ' + selector)); }
      }, 200);
    });
  }

  function waitIframeLoaded(iframe, timeoutMs = 60000) {
    return new Promise((resolve, reject) => {
      const start = Date.now();
      const timer = setInterval(() => {
        try {
          if (iframe.contentDocument && iframe.contentDocument.readyState === 'complete') { clearInterval(timer); resolve(); return; }
        } catch (e) { /* ignore */ }
        if (Date.now() - start > timeoutMs) { clearInterval(timer); reject(new Error('iframe 加载超时')); }
      }, 200);
    });
  }

  function clean(html) {
    if (html == null) return '';
    return String(html)
      .replace(/<((?!img|sub|sup|br)[^>]+)>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .trim();
  }
  const cl = (str) => String(str).replace(/^【.*?】\s*/, '').replace(/\s*[（(]\d+(\.\d+)?分[）)]$/, '');

  function cxFetch(url, { method = 'GET', data = null, headers = {}, timeout = 10000 } = {}) {
    return new Promise((resolve, reject) => {
      if (typeof GM_xmlhttpRequest !== 'undefined') {
        GM_xmlhttpRequest({
          method, url, data, headers, timeout,
          onload: (res) => resolve(res.responseText),
          onerror: (err) => reject(err),
          ontimeout: () => reject(new Error('timeout'))
        });
      } else {
        fetch(url, { method, headers, body: data }).then((r) => r.text()).then(resolve).catch(reject);
      }
    });
  }

  /* ==================== 日志面板 ==================== */
  let logPanel = null;
  let logLines = [];

  function setStatus(text, isWarn = false) {
    const el = shuUiById('cxStatus');
    if (el) {
      el.textContent = text;
      el.style.color = isWarn ? '#dc2626' : '#15803d';
      el.style.fontWeight = isWarn ? '700' : '400';
    }
    const btn = shuUiById('cxRunBtn');
    if (btn) btn.textContent = (text.startsWith('工作中') && !PAUSED) ? '⏸' : '▶';
  }

  function shuEscape(value){return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
  function log(msg, level = 'info') {
    const time = new Date().toLocaleTimeString('zh-CN', { hour12: false });
    const line = `[${time}] ${msg}`;
    const color = level === 'ok' ? '#7ee787' : level === 'warn' ? '#f0b72f' : level === 'err' ? '#f85149' : '#58a6ff';
    console.log(`%c[刷课助手] ${line}`, `color:${color}`);
    if (logPanel) {
      logLines.push({ line, level });
      if (logLines.length > 60) logLines.shift();
      const logsEl = shuUiById('cxLogs');
      if (logsEl) {
        logsEl.innerHTML = logLines.map((l) => `<div class="${l.level}">${shuEscape(l.line)}</div>`).join('');
        logsEl.scrollTop = logsEl.scrollHeight;
      }
    }
    scheduleReport();
  }

  let lastReportAt = 0;
  let reportTimer = null;
  function scriptVersion() {
    try { if (typeof GM_info !== 'undefined' && GM_info.script && GM_info.script.version) return GM_info.script.version; } catch (e) { /* ignore */ }
    return '1.0.11.12';
  }
  function buildSnapshot() {
    const v = document.querySelector('video');
    const jobs = Array.from(document.querySelectorAll('.ans-job-icon'));
    const statusEl = shuUiById('cxStatus');
    return {
      at: Date.now(),
      time: new Date().toLocaleString('zh-CN'),
      version: scriptVersion(),
      url: location.href,
      title: document.title,
      status: statusEl ? statusEl.textContent : '',
      config: {
        speed: CONFIG.speed, dragVideoProgress: CONFIG.dragVideoProgress,
        aiEnabled: CONFIG.aiEnabled, aiProvider: CONFIG.aiProvider, aiModel: CONFIG.aiModel,
        useTiku: CONFIG.useTiku, dailyLimitMinutes: CONFIG.dailyLimitMinutes,
        autoSubmit: CONFIG.autoSubmit, autoJump: CONFIG.autoJump,
        minAccuracy: CONFIG.minAccuracy, deliberateErrorRate: CONFIG.deliberateErrorRate,
        answerIntervalMin: CONFIG.answerIntervalMin, submitDelayMin: CONFIG.submitDelayMin
      },
      video: v ? {
        cur: Math.round(v.currentTime), dur: Math.round(v.duration) || null,
        rate: v.playbackRate, paused: v.paused, muted: v.muted
      } : null,
      jobsOld: jobs.length ? {
        total: jobs.length,
        finished: jobs.filter((e) => e.classList.contains('ans-job-finished')).length
      } : null,
      cards: document.querySelectorAll('mooc-ans, .knowledge-card').length,
      frames: Array.from(document.querySelectorAll('iframe')).map((f) => (f.src || '').slice(0, 120)).slice(0, 12),
      quiz: {
        TiMu: document.querySelectorAll('.TiMu').length,
        questionLi: document.querySelectorAll('.questionLi').length,
        fontEnc: document.querySelectorAll('.font-cxsecret').length,
        checked: document.querySelectorAll('input[type=radio]:checked, input[type=checkbox]:checked').length
      },
      logs: logLines.slice(-25).map((l) => l.line)
    };
  }
  function pushReport(force) {
    if (!shuSiteAllowed()) return;
    const url = (CONFIG.reportUrl || '').trim();
    if (!url) return;
    const now = Date.now();
    if (!force && now - lastReportAt < 4000) return;
    lastReportAt = now;
    try {
      GM_xmlhttpRequest({
        method: 'POST',
        url: url,
        data: JSON.stringify(buildSnapshot()),
        headers: { 'Content-Type': 'application/json' },
        timeout: 4000,
        onerror: () => {},
        ontimeout: () => {}
      });
    } catch (e) { /* ignore */ }
  }
  function scheduleReport() {
    if (!shuSiteAllowed()) return;
    if (reportTimer) return;
    reportTimer = setTimeout(() => { reportTimer = null; pushReport(true); }, 800);
  }
  function startReporterHeartbeat() {
    if (!(CONFIG.reportUrl || '').trim()) return;
    pushReport(true);
    setInterval(() => pushReport(false), 10000);
  }

  let shuUiRoot=null;
  function shuUiContainer(){
    if(!shuUiRoot){
      const host=document.createElement('div');host.id='cx-ui-host';
      host.style.cssText='all:initial;position:fixed;inset:0;pointer-events:none;z-index:2147483647';
      shuUiRoot=host.attachShadow({mode:'closed'});document.documentElement.appendChild(host);
    }
    return shuUiRoot;
  }
  function shuUiById(id){return shuUiRoot?.getElementById(id)||null;}
  function initPanel() {
    if (logPanel && shuUiById('cx-panel')) return;
    if (!document.body) {
      window.addEventListener('DOMContentLoaded', initPanel, { once: true });
      return;
    }
    logPanel = document.createElement('div');
    logPanel.id = 'cx-panel';
    logPanel.innerHTML = '<div id="cxTitle"><strong>学习助手</strong><span id="cxStatus">待机</span><button type="button" id="cxRunBtn" title="暂停或继续">▶</button><button type="button" id="cxToggleBtn" title="收起或展开" aria-expanded="true">收起</button><button type="button" id="cxCfgBtn" title="打开设置">设置</button></div><div id="cxLogs" aria-label="运行日志"></div>';
    const style=document.createElement('style');
    style.textContent="/* Refactoring UI brief: primary = site list / save; secondary = AI and run settings;\n   tertiary = diagnostics. Retain original rose accent, white surfaces and existing ink.\n   Rules §2.1 §2.8 §3.6 §5.6: grouped spacing, one primary action, readable contrast.\n   Scale: 4/8/12/16/24/32 spacing; 12/14/18/24 text; 8/12 radius; 400/600 weight. */\n#cx-panel,#cxCfgPanel{--cx-ink:#3b3b43;--cx-muted:#6b6670;--cx-paper:#fff;--cx-accent:#ec4899;--cx-soft:#fce8f3;--cx-line:rgba(107,102,112,.24);font:400 14px/1.6 system-ui,\"Microsoft YaHei\",sans-serif;color:var(--cx-ink);color-scheme:light;box-sizing:border-box;text-align:left;letter-spacing:normal;pointer-events:auto}\n#cx-panel *,#cxCfgPanel *{box-sizing:border-box}\n#cx-panel{position:fixed;right:16px;bottom:16px;width:360px;max-width:calc(100vw - 32px);background:var(--cx-paper);border:1px solid var(--cx-line);border-radius:12px;z-index:2147483646;box-shadow:0 8px 32px rgba(59,59,67,.16);overflow:hidden}\n#cxTitle{display:flex;align-items:center;gap:8px;padding:12px 16px;cursor:move;border-top:3px solid var(--cx-accent)}\n#cxTitle strong{font-size:14px;font-weight:600;white-space:nowrap}\n#cxStatus{font-size:12px;color:var(--cx-muted);flex:1;white-space:nowrap}\n#cx-panel button,#cxCfgPanel button{font-family:inherit;font-size:12px;font-weight:600;line-height:1.5;cursor:pointer;border:1px solid var(--cx-line);border-radius:8px;background:var(--cx-paper);color:var(--cx-ink);padding:8px 12px;min-height:36px;box-shadow:none}\n#cx-panel button:hover,#cxCfgPanel button:hover{background:var(--cx-soft)}\n#cx-panel button:focus-visible,#cxCfgPanel :is(button,input,textarea,select,summary):focus-visible{outline:2px solid var(--cx-ink);outline-offset:2px}\n#cx-panel button:disabled,#cxCfgPanel button:disabled{opacity:.6;cursor:default}\n#cx-panel #cxCfgBtn{border:0;padding:8px}\n#cx-panel #cxToggleBtn{border:0;padding:8px}\n#cx-panel.cx-compact{width:auto}\n#cx-panel.cx-compact #cxLogs,#cx-panel.cx-compact #cxRunBtn{display:none}\n#cxLogs{max-height:240px;overflow:auto;padding:0 16px 16px;font-size:12px;line-height:1.75;overflow-wrap:anywhere}\n#cxLogs>div{padding:8px 0;border-top:1px solid var(--cx-line);color:var(--cx-muted)}\n#cxLogs>div.err{color:#dc2626;font-weight:600}\n#cxLogs>div.warn{color:#b45309}\n#cxLogs>div.ok{color:#15803d}\n#cxCfgPanel{position:fixed;right:16px;bottom:16px;width:480px;max-width:calc(100vw - 32px);height:640px;max-height:calc(100dvh - 32px);background:var(--cx-paper);border:1px solid var(--cx-line);border-radius:12px;box-shadow:0 8px 32px rgba(59,59,67,.2);z-index:2147483647;display:flex;flex-direction:column;overflow:hidden}\n#cxCfgPanel .cx-head{padding:24px 24px 16px;border-top:3px solid var(--cx-accent)}\n#cxCfgPanel h2{margin:0;font-size:24px;line-height:1.25;font-weight:600;color:var(--cx-ink)}\n#cxCfgPanel p{margin:8px 0 0}\n#cxCfgPanel .hint{font-size:12px;line-height:1.75;color:var(--cx-muted);overflow-wrap:anywhere}\n#cxCfgPanel .cx-tabs{display:flex;gap:4px;padding:0 24px 16px;border-bottom:1px solid var(--cx-line)}\n#cxCfgPanel .cx-tabs button{border:0;flex:1}\n#cxCfgPanel .cx-tabs button[aria-selected=true]{background:var(--cx-soft);color:var(--cx-ink)}\n#cxCfgPanel .cx-body{flex:1;overflow:auto;min-height:0;padding:24px}\n#cxCfgPanel [hidden]{display:none!important}\n#cxCfgPanel .field{margin:0 0 24px}\n#cxCfgPanel label,#cxCfgPanel .label{display:block;font-weight:600;margin:0 0 8px;font-size:14px}\n#cxCfgPanel input:not([type=checkbox]),#cxCfgPanel textarea,#cxCfgPanel select{display:block;width:100%;font:400 14px/1.6 system-ui,\"Microsoft YaHei\",sans-serif;color:var(--cx-ink);background:var(--cx-paper);border:1px solid var(--cx-line);border-radius:8px;padding:8px 12px;box-shadow:inset 0 1px 2px rgba(59,59,67,.06)}\n#cxCfgPanel textarea{resize:vertical;min-height:144px}\n#cxCfgPanel input::placeholder,#cxCfgPanel textarea::placeholder{color:var(--cx-muted);opacity:1}\n#cxCfgPanel input[type=checkbox]{width:18px;height:18px;accent-color:var(--cx-ink);margin:0;flex-shrink:0}\n#cxCfgPanel .cx-check{display:flex;align-items:center;justify-content:space-between;gap:16px}\n#cxCfgPanel .cx-check label{margin:0}\n#cxCfgPanel .cx-current{padding:12px 16px;border-radius:8px;background:var(--cx-soft);margin-bottom:24px}\n#cxCfgPanel .cx-current strong{display:block;overflow-wrap:anywhere;font-weight:600}\n#cxCfgPanel .cx-current p{color:var(--cx-ink);font-size:12px}\n#cxCfgPanel #cfgSiteError{color:#dc2626;font-size:12px;margin:8px 0}\n#cxCfgPanel .btns{display:flex;align-items:center;justify-content:flex-end;gap:8px;border-top:1px solid var(--cx-line);padding:16px 24px;background:var(--cx-paper)}\n#cxCfgPanel #cfgSave{background:var(--cx-ink);color:var(--cx-paper);border-color:var(--cx-ink)}\n#cxCfgPanel #cfgClose{border-color:transparent}\n#cxCfgPanel .cx-tools{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}\n#cxCfgPanel .cx-version{font-size:12px;color:var(--cx-muted);margin-right:auto}\n@media(max-width:480px){#cxCfgPanel{right:8px;bottom:8px;max-width:calc(100vw - 16px);max-height:calc(100dvh - 16px)}#cxCfgPanel .cx-head,#cxCfgPanel .cx-body{padding:16px}#cxCfgPanel .cx-tabs{padding:0 16px 12px}#cxCfgPanel .btns{padding:12px 16px}#cx-panel{right:8px;bottom:8px}#cxTitle{padding:8px 12px}}\n";
    shuUiContainer().appendChild(style);
    shuUiContainer().appendChild(logPanel);
    log('刷课助手 v' + scriptVersion() + ' 已加载');
    shuUiById('cxCfgBtn').addEventListener('click', showConfigUI);
    shuUiById('cxRunBtn').addEventListener('click', togglePause);
    shuUiById('cxToggleBtn').addEventListener('click', () => {
      const compact=logPanel.classList.toggle('cx-compact');
      shuUiById('cxToggleBtn').textContent=compact?'展开':'收起';
      shuUiById('cxToggleBtn').setAttribute('aria-expanded',String(!compact));
    });
    const titleEl = shuUiById('cxTitle');
    titleEl.addEventListener('mousedown', (e) => {
      if (e.target.closest('#cxRunBtn, #cxToggleBtn, #cxCfgBtn')) return;
      e.preventDefault();
      const rect = logPanel.getBoundingClientRect();
      const startX = e.clientX;
      const startY = e.clientY;
      logPanel.style.left = rect.left + 'px';
      logPanel.style.top = rect.top + 'px';
      logPanel.style.right = 'auto';
      logPanel.style.bottom = 'auto';
      const onMove = (ev) => {
        logPanel.style.left = (rect.left + ev.clientX - startX) + 'px';
        logPanel.style.top = (rect.top + ev.clientY - startY) + 'px';
      };
      const onUp = () => {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
      };
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });
    if (logLines.length <= 1) {
      logLines.push({ line: '在设置中添加课程网站，再进入学习通章节页。', level: 'info' });
      logLines.push({ line: '设置可管理网址；展开可查看运行日志。', level: 'info' });
      logLines.push({ line: '🤖 自动做题:请点 ⚙ → 勾选 AI 答题并选择平台填写 API Key', level: 'warn' });
    }
    const initLogs = shuUiById('cxLogs');
    if (initLogs) initLogs.innerHTML = logLines.map((l) => `<div class="${l.level}">${shuEscape(l.line)}</div>`).join('');
  }

  let PAUSED = false;
  function togglePause() {
    if(!shuSiteAllowed()){showConfigUI();return;}
    if (!shuCourseAccess()) return;
    PAUSED = !PAUSED;
    if (!PAUSED) lastIframeUrl = ''; // Rescan the current chapter when the user explicitly resumes.
    setStatus(PAUSED ? '已暂停' : '工作中');
    log(PAUSED ? '⏸ 已暂停挂机(当前任务完成后不再继续,点「▶」恢复)' : '▶ 已恢复挂机', PAUSED ? 'warn' : 'ok');
  }

  let aiFailCount = 0;
  let aiCooldownUntil = 0;
  let aiCooldownWarned = false;
  let aiKeyWarned = false;

  function showConfigUI() {
    const existing=shuUiById('cxCfgPanel');if(existing){existing.remove();return;}
    const panel=document.createElement('section');panel.id='cxCfgPanel';panel.setAttribute('aria-label','学习助手设置');
    // §2.1 / §2.8: website configuration first, one primary Save action.
    const field=(id,label,input,hint='')=>'<div class="field"><label for="'+id+'">'+label+'</label>'+input+(hint?'<p class="hint">'+hint+'</p>':'')+'</div>';
    const input=(id,type='text',attrs='')=>'<input id="'+id+'" type="'+type+'" '+attrs+'>';
    const check=(id,label,hint)=>'<div class="field"><div class="cx-check"><label for="'+id+'">'+label+'</label>'+input(id,'checkbox')+'</div><p class="hint">'+hint+'</p></div>';
    panel.innerHTML='<header class="cx-head"><h2>学习助手设置</h2><p class="hint">先添加课程网站，再选择适合你的运行方式。</p></header>'+
      '<nav class="cx-tabs" role="tablist" aria-label="设置分组">'+['网址','AI 答题','运行','高级'].map((x,i)=>'<button type="button" role="tab" id="cxTab'+i+'" data-tab="'+i+'" aria-controls="cxSection'+i+'" tabindex="'+(i===0?'0':'-1')+'" aria-selected="'+(i===0)+'">'+x+'</button>').join('')+'</nav>'+
      '<div class="cx-body"><section data-section="0"><div class="cx-current"><strong id="cfgCurrentHost"></strong><p id="cfgSiteStatus"></p></div>'+
      field('cfgSites','刷课网址','<textarea id="cfgSites" spellcheck="false" placeholder="例如：mooc.example.edu.cn&#10;或直接粘贴课程链接"></textarea>','每行一个网站。完整链接会按网站保存，不保留课程参数；*.chaoxing.com 表示该域名及其子域名。留空则关闭所有网站的自动任务。')+
      '<div id="cfgSiteError" role="alert"></div><div class="cx-tools"><button type="button" id="cfgAddSite">加入当前网站</button><button type="button" id="cfgDefaultSites">恢复默认网址</button></div><p class="hint">普通网页仅显示入口。只有列表内的学习通课程页才会启动自动任务；这不会让其他网课平台自动兼容。</p></section>'+
      '<section data-section="1" hidden>'+check('cfgAI','启用 AI 答题','开启后使用你选择的模型处理题目。')+
      field('cfgProvider','服务提供商','<select id="cfgProvider">'+Object.entries(PROVIDERS).map(([k,v])=>'<option value="'+k+'">'+v.name+'</option>').join('')+'</select>')+
      field('cfgAIKey','API Key',input('cfgAIKey','password','autocomplete="off" placeholder="填写新 Key；留空保留已保存的 Key"'),'已保存的 Key 不会回填到网页输入框。')+
      check('cfgClearKey','清除已保存的 Key','保存后删除当前 Key；填写新 Key 时以新值为准。')+
      field('cfgAIModel','模型名称',input('cfgAIModel','text','list="cxModelList"')+'<datalist id="cxModelList"></datalist><div class="cx-tools"><button type="button" id="cfgFetchModels">获取模型列表</button></div>')+
      field('cfgAIUrl','接口地址',input('cfgAIUrl'),'填写兼容 /chat/completions 的接口地址。')+'</section>'+
      '<section data-section="2" hidden>'+field('cfgSpeed','视频倍速',input('cfgSpeed','number','min="1" max="2" step="0.25"'),'可设为 1–2 倍，仍受课程自身限制。')+
      check('cfgDrag','拖动视频进度','仅在课程条件允许时使用；默认关闭。')+
      check('cfgSubmit','自动提交测验','提交后核对平台结果；填写完成度不代表正确率。')+
      check('cfgJump','自动切换下一节','依次处理同节标签页，再切换下一章节。')+
      field('cfgDaily','每日运行上限（分钟）',input('cfgDaily','number','min="0" max="1440" step="30"'),'0 表示不限时长。')+'</section>'+
      '<section data-section="3" hidden>'+field('cfgErrRate','随机改错比例（%）',input('cfgErrRate','number','min="0" max="20" step="1"'),'沿用原项目选项。0 表示关闭；开启可能降低正确率。')+
      field('cfgReport','状态上报地址',input('cfgReport','text','placeholder="留空关闭"'),'仅在已启用的网站上发送运行状态。')+
      '<div class="field"><div class="label">题目记录</div><button type="button" id="cfgExport">导出已收集题目</button><p class="hint">将当前保存的题目与答案复制到剪贴板。</p></div></section></div>'+
      '<footer class="btns"><span class="cx-version"></span><button type="button" id="cfgClose">关闭</button><button type="button" id="cfgSave">保存设置</button></footer>';
    shuUiContainer().appendChild(panel);
    const get=id=>panel.querySelector('#'+id);
    get('cfgCurrentHost').textContent=location.host;
    get('cfgSiteStatus').textContent=shuSiteAllowed()?'当前网站已在启用列表中':'当前网站未启用自动任务';
    panel.querySelector('.cx-version').textContent='v'+scriptVersion();
    const values={cfgSites:CONFIG.courseSites,cfgSpeed:CONFIG.speed,cfgProvider:CONFIG.aiProvider,cfgAIModel:CONFIG.aiModel,cfgAIUrl:CONFIG.aiUrl,cfgDaily:CONFIG.dailyLimitMinutes,cfgErrRate:Math.round(CONFIG.deliberateErrorRate*100),cfgReport:CONFIG.reportUrl};
    for(const [id,value]of Object.entries(values))get(id).value=value;
    for(const [id,key]of Object.entries({cfgAI:'aiEnabled',cfgDrag:'dragVideoProgress',cfgSubmit:'autoSubmit',cfgJump:'autoJump'}))get(id).checked=!!CONFIG[key];
    const tabs=Array.from(panel.querySelectorAll('[data-tab]'));
    panel.querySelectorAll('[data-section]').forEach((section,i)=>{section.id='cxSection'+i;section.setAttribute('role','tabpanel');section.setAttribute('aria-labelledby','cxTab'+i);});
    function selectTab(index){tabs.forEach((tab,i)=>{tab.setAttribute('aria-selected',String(i===index));tab.tabIndex=i===index?0:-1;});panel.querySelectorAll('[data-section]').forEach((section,i)=>section.hidden=i!==index);panel.querySelector('.cx-body').scrollTop=0;}
    tabs.forEach((tab,i)=>{tab.addEventListener('click',()=>selectTab(i));tab.addEventListener('keydown',event=>{const next=event.key==='ArrowRight'?(i+1)%4:event.key==='ArrowLeft'?(i+3)%4:event.key==='Home'?0:event.key==='End'?3:null;if(next!==null){event.preventDefault();selectTab(next);tabs[next].focus();}});});
    get('cfgAddSite').onclick=()=>{try{get('cfgSites').value=shuParseSites(get('cfgSites').value+'\n'+location.origin).join('\n');get('cfgSiteError').textContent='';}catch(e){get('cfgSiteError').textContent=e.message;}};
    get('cfgDefaultSites').onclick=()=>{get('cfgSites').value=DEFAULT_CONFIG.courseSites;get('cfgSiteError').textContent='';};
    get('cfgProvider').onchange=()=>{const p=PROVIDERS[get('cfgProvider').value];if(p&&p.url){get('cfgAIUrl').value=p.url;get('cfgAIModel').value=p.model;}};
    const close=()=>{panel.remove();shuUiById('cxCfgBtn')?.focus();};
    get('cfgClose').onclick=close;panel.addEventListener('keydown',event=>{if(event.key==='Escape'){event.stopPropagation();close();}});
    get('cfgExport').onclick=exportQuestions;
    get('cfgSave').onclick=()=>{
      let sites;try{sites=shuParseSites(get('cfgSites').value).join('\n');}catch(e){selectTab(0);get('cfgSiteError').textContent=e.message;get('cfgSites').focus();return;}
      const wasAllowed=shuSiteAllowed();
      CONFIG.courseSites=sites;
      CONFIG.speed=Math.max(1,Math.min(2,Number(get('cfgSpeed').value)||1));
      for(const [id,key]of Object.entries({cfgAI:'aiEnabled',cfgDrag:'dragVideoProgress',cfgSubmit:'autoSubmit',cfgJump:'autoJump'}))CONFIG[key]=get(id).checked;
      CONFIG.aiProvider=get('cfgProvider').value;
      const provider=PROVIDERS[CONFIG.aiProvider]||PROVIDERS.custom;
      CONFIG.aiKey=get('cfgAIKey').value.trim()||(get('cfgClearKey').checked?'':CONFIG.aiKey);
      CONFIG.aiModel=get('cfgAIModel').value.trim()||provider.model;
      CONFIG.aiUrl=get('cfgAIUrl').value.trim()||provider.url;
      CONFIG.dailyLimitMinutes=Math.max(0,Math.min(1440,Number(get('cfgDaily').value)||0));
      CONFIG.deliberateErrorRate=Math.max(0,Math.min(20,Number(get('cfgErrRate').value)||0))/100;
      CONFIG.reportUrl=get('cfgReport').value.trim();saveConfig(CONFIG);
      aiFailCount=0;aiCooldownUntil=0;aiCooldownWarned=false;aiKeyWarned=false;
      close();log('设置已保存。网址列表已应用到当前页面；其他已打开页面请刷新。','ok');
      if(!shuSiteAllowed()){PAUSED=true;setStatus('未启用');logPanel?.classList.add('cx-compact');}
      else if(!wasAllowed){PAUSED=false;lastIframeUrl='';shuActivatePage();}
    };
    get('cfgFetchModels').onclick=async()=>{
      const base=get('cfgAIUrl').value.trim(),key=get('cfgAIKey').value.trim()||(get('cfgClearKey').checked?'':CONFIG.aiKey),button=get('cfgFetchModels');
      if(!base){button.textContent='请先填写接口地址';return;}
      button.disabled=true;button.textContent='正在获取…';
      try{
        const data=JSON.parse(await cxFetch(base.replace(/\/chat\/completions\/?$/,'/models'),{headers:{Authorization:'Bearer '+key},timeout:15000}));
        const models=(data.data||[]).map(x=>x.id).filter(x=>typeof x==='string');
        get('cxModelList').replaceChildren(...models.map(id=>{const option=document.createElement('option');option.value=id;return option;}));
        button.textContent=models.length?'已获取 '+models.length+' 个模型':'未返回模型，请手动填写';
      }catch(e){button.textContent='获取失败，可手动填写模型';}
      button.disabled=false;
    };
    tabs[0].focus();
  }


  /* ==================== 答案通道 ==================== */
  async function channelTikuHai(q) {
    try {
      const res = JSON.parse(await cxFetch('http://api.tikuhai.com/search', {
        method: 'POST',
        data: JSON.stringify({ question: q.question, type: q.type }),
        headers: { 'Content-Type': 'application/json' }
      }));
      if (res.code === -1) return { form: '题库海', answer: String(res.msg || '').split('#') };
      const a = (res.data && res.data.answer) || res.msg || '';
      return { form: '题库海', answer: String(a).split('#') };
    } catch (e) { return { form: '题库海', answer: [] }; }
  }
  async function channelYizhi(q) {
    try {
      const ip = Array.from({ length: 4 }, () => Math.floor(255 * Math.random())).join('.');
      const res = JSON.parse(await cxFetch('http://cx.icodef.com/wyn-nb?v=4', {
        method: 'POST',
        data: JSON.stringify({ question: q.question }),
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip, 'X-Real-IP': ip }
      }));
      if (res.code !== 1) return { form: '一之题库', answer: [] };
      let data = String(res.data || '').replace(/javascript:void\(0\);/g, '').replace(/\n/g, '').trim();
      if (/(叛逆|公众号|李恒雅|一之)/.test(data)) return { form: '一之题库', answer: [] };
      return { form: '一之题库', answer: data.split('#') };
    } catch (e) { return { form: '一之题库', answer: [] }; }
  }
  async function channelYanxi(q) {
    try {
      const res = JSON.parse(await cxFetch('https://tk.enncy.cn/query', {
        method: 'POST',
        data: JSON.stringify({ title: q.question }),
        headers: { 'Content-Type': 'application/json' }
      }));
      if (res.code !== 1) return { form: '言溪题库', answer: [] };
      return { form: '言溪题库', answer: String(res.data.answer || '').split('#') };
    } catch (e) { return { form: '言溪题库', answer: [] }; }
  }
  async function channelMuketool(q) {
    try {
      const res = JSON.parse(await cxFetch('https://api.muketool.com/cx/v2/query', {
        method: 'POST',
        data: JSON.stringify({ question: q.question, type: parseInt(q.type, 10) || 0 }),
        headers: { 'Content-Type': 'application/json' }
      }));
      if (res.code !== 1) return { form: '木课工具', answer: [] };
      return { form: '木课工具', answer: String(res.data || '').split('#') };
    } catch (e) { return { form: '木课工具', answer: [] }; }
  }

  function channelAI(q) {
    return new Promise((resolve) => {
      if (Date.now() < aiCooldownUntil) {
        if (!aiCooldownWarned) {
          aiCooldownWarned = true;
          log('AI 通道冷却中(连续失败后暂停 10 分钟),重新点 ⚙ 保存配置可立即重置', 'warn');
        }
        resolve({ form: 'AI(冷却中)', answer: [] });
        return;
      }
      const prompt = buildAIPrompt(q);
      const data = JSON.stringify({
        model: CONFIG.aiModel,
        messages: [
          { role: 'system', content: '你是答题助手。回复的第一个字符必须是最终答案,严禁输出思考过程、解释、重复题目或任何多余内容。' },
          { role: 'user', content: prompt }
        ],
        temperature: 0.1,
        max_tokens: 1024
      });
      const done = (answer, errLog) => {
        if (errLog) {
          aiFailCount++;
          log(`AI 请求失败(${aiFailCount}/3) [${CONFIG.aiModel}]: ${errLog}`, 'err');
          if (aiFailCount >= 3) {
            aiCooldownUntil = Date.now() + 10 * 60 * 1000;
            aiCooldownWarned = false;
            aiFailCount = 0;
            log('AI 通道连续失败 3 次,暂停 10 分钟(在 ⚙ 中修改并保存配置可立即解除冷却)', 'warn');
          }
        } else {
          aiFailCount = 0;
          aiCooldownUntil = 0;
          aiCooldownWarned = false;
        }
        resolve({ form: 'AI', answer });
      };
      try {
        GM_xmlhttpRequest({
          method: 'POST',
          url: CONFIG.aiUrl,
          data,
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + CONFIG.aiKey },
          timeout: 30000,
          onload: (res) => {
            try {
              if (res.status !== 200) {
                done([], `HTTP ${res.status}: ${String(res.responseText).slice(0, 180)}`);
                return;
              }
              const obj = JSON.parse(res.responseText);
              let content = ((obj.choices && obj.choices[0] && obj.choices[0].message && obj.choices[0].message.content) || '').trim();
              if (!content) {
                const rc = ((obj.choices && obj.choices[0] && obj.choices[0].message && obj.choices[0].message.reasoning_content) || '').trim();
                content = rc.slice(-300);
              }
              if (!content) { done([], '返回内容为空'); return; }
              done(parseAIAnswer(q.type, content));
            } catch (e) {
              done([], '解析失败: ' + (e.message || e));
            }
          },
          onerror: (err) => { done([], '网络或跨域错误(' + (err && err.error ? err.error : '请检查接口地址与Key') + ')'); },
          ontimeout: () => { done([], '请求超时(30s)'); }
        });
      } catch (e) {
        done([], '调用异常: ' + (e.message || e));
      }
    });
  }

  function buildAIPrompt(q) {
    const opts = (q.options || []).map((o, i) => `${String.fromCharCode(65 + i)}.${o}`).join(' ');
    const base = '你是一位专业的学习辅导老师,知识面广。规则:你的回复必须以最终答案开头(第一个字符就是答案),只输出答案本身,不要任何解释、思考或多余文字。';
    switch (String(q.type)) {
      case '3': return `${base}\n判断题。题目:${q.question}\n只输出"正确"或"错误"。`;
      case '1': return `${base}\n多选题。题目:${q.question}\n选项:${opts}\n只输出所有正确选项的字母组合(如 ABD)。`;
      case '2': return `${base}\n填空题。题目:${q.question}\n直接输出答案,多个空用 | 分隔。`;
      case '0': return `${base}\n单选题。题目:${q.question}\n选项:${opts}\n只输出正确选项的字母(如 C)。`;
      default: return `${base}\n简答题。题目:${q.question}\n输出完整答案:若题目要求字数(例如"不少于800字""800字以上"),必须写够该字数;直接给正文,不要"以下是""简答如下"之类的开场白,也不要写提纲。`;
    }
  }

  function parseAIAnswer(type, content) {
    content = String(content).trim();
    switch (String(type)) {
      case '3': return [/正确|对|√|true|是/i.test(content) ? '正确' : '错误'];
      case '1': {
        const value = content.replace(/^(?:答案|answer)\s*[:：]\s*/i, '').trim();
        if (!/^[A-H](?:[\s,，、;；|]*[A-H])*[.。]?$/i.test(value)) return [];
        return [...new Set((value.toUpperCase().match(/[A-H]/g) || []))];
      }
      case '0': { const m = content.match(/[A-Ha-h]/); return m ? [m[0].toUpperCase()] : [content]; }
      case '2': return content.split('|').map((s) => s.trim()).filter(Boolean);
      default: return [content];
    }
  }

  function filterAnswers(arr) {
    return (arr || []).map(String).map(clean)
      .filter((a) => a && a !== '暂无答案' && a !== '略' && !/(付费|购买|卡密|升级|公众号|扫码|微信)/.test(a));
  }

  async function getAnswersUncached(q) {
    if (CONFIG.aiEnabled && CONFIG.aiKey) {
      const r = await channelAI(q);
      const ans = filterAnswers(r.answer);
      if (ans.length) {
        log(`[AI] 查到答案: ${ans.join(' / ')}`, 'ok');
        return ans;
      }
    } else if (!aiKeyWarned) {
      aiKeyWarned = true;
      log('⚠ 未启用 AI 答题:点面板 ⚙ → 勾选「AI 答题」并填写 API Key,否则无法自动做题', 'warn');
    }
    const results = CONFIG.useTiku
      ? await Promise.all([channelTikuHai(q), channelYizhi(q), channelYanxi(q), channelMuketool(q)])
      : [];
    for (const r of results) {
      const ans = filterAnswers(r.answer);
      if (ans.length) {
        log(`[${r.form}] 查到答案: ${ans.join(' / ')}`, 'ok');
        return ans;
      }
    }
    log('未查到答案' + ((!CONFIG.aiEnabled || !CONFIG.aiKey) ? '(原因:AI 答题未启用或未填 Key,请点 ⚙ 配置)' : ''), 'warn');
    return [];
  }

  /* ==================== 题目提取 ==================== */
  function extractQuizQuestion(el) {
    try {
      const label = el.querySelector('.clearfix .fontLabel');
      const titleEl = label || el.querySelector('.Zy_TItle');
      const text = cl(clean(titleEl ? titleEl.innerHTML : ''));
      if (!text) return null;
      const typeInput = el.querySelector('input[name^=answertype]');
      const type = typeInput ? typeInput.value : '0';
      let options = Array.from(el.querySelectorAll('ul li .after')).map((o) => clean(o.innerHTML)).filter(Boolean);
      if (!options.length) options = Array.from(el.querySelectorAll('ul li')).map((o) => clean(o.innerHTML)).filter(Boolean);
      if (!options.length) options = Array.from(el.querySelectorAll('.answerBg, .num_option, .after')).map((o) => clean(o.innerHTML)).filter(Boolean);
      return { question: text, options, type };
    } catch (e) { return null; }
  }

  function extractWorkQuestion(el) {
    try {
      const mark = el.querySelector('.mark_name');
      let html = mark ? mark.innerHTML : '';
      const idx = html.indexOf('</span>');
      const text = cl(clean(idx >= 0 ? html.substring(idx + 7) : html));
      if (!text) return null;
      const typeInput = el.querySelector('input[name^=answertype]');
      const type = typeInput ? typeInput.value : '0';
      const options = Array.from(el.querySelectorAll('.answer_p')).map((o) => clean(o.innerHTML));
      return { question: text, options, type };
    } catch (e) { return null; }
  }

  /* ==================== 自动作答 ==================== */
  function matchAnswer(answerArr, options) {
    const idx = [];
    const opts = (options || []).map((o) => cl(clean(String(o))));
    for (const raw of answerArr) {
      const a = cl(clean(String(raw)));
      if (!a) continue;
      const letters = /^[A-Ha-h]+$/.test(a) ? a.toUpperCase().split('') : [];
      for (let i = 0; i < opts.length; i++) {
        if (idx.includes(i)) continue;
        const letter = String.fromCharCode(65 + i);
        const opt = opts[i];
        if (!opt) continue;
        if (letters.includes(letter)) { idx.push(i); continue; }
        if (a.startsWith(letter + '.') || a.startsWith(letter + '、') || a.startsWith(letter + ':') || a.startsWith(letter + ')')) { idx.push(i); continue; }
        if (a.length >= 2 && (opt.includes(a) || a.includes(opt))) { idx.push(i); continue; }
        if (opt === a) idx.push(i);
      }
    }
    return idx;
  }

  function clearCurrent(el) {
    el.querySelectorAll('input[type=radio], input[type=checkbox]').forEach((inp) => {
      if (inp.checked) { try { inp.click(); } catch (e) { /* ignore */ } }
    });
  }

  function isNodeSelected(node) {
    if (!node) return false;
    const inp = node.matches && node.matches('input') ? node : node.querySelector('input[type=radio], input[type=checkbox]');
    if (inp && inp.checked) return true;
    if (node.getAttribute && node.getAttribute('aria-checked') === 'true') return true;
    if (node.querySelector && node.querySelector('[aria-checked="true"]')) return true;
    const cls = [node.className || '']
      .concat(Array.from(node.querySelectorAll ? node.querySelectorAll('*') : []).map((n) => n.className || ''))
      .join(' ');
    return /(^|\s)(Hover|cur|active|checked|is-checked|selected|ans-opt-checked|choosed|check_answer)(\s|$)/i.test(cls);
  }

  function classifyBoolOption(node, index, total) {
    const inp = node.querySelector ? node.querySelector('input') : null;
    const rawVals = [
      inp ? inp.value : '',
      node.getAttribute ? node.getAttribute('data-value') : '',
      node.getAttribute ? node.getAttribute('value') : '',
      node.getAttribute ? node.getAttribute('aria-label') : ''
    ].map((s) => String(s || '').trim());

    for (const v of rawVals) {
      if (/^(true|正确|对|√|t|是|ri)$/i.test(v)) return 'true';
      if (/^(false|错误|错|×|x|f|否|wr)$/i.test(v)) return 'false';
    }
    const text = clean(node.textContent || '').replace(/^[A-Ha-h][、.．:)\s]+/, '').trim();
    if (/^(true|正确|对|√|是)$/i.test(text) || /\btrue\b|正确|√/i.test(text)) return 'true';
    if (/^(false|错误|错|×|x|否)$/i.test(text) || /\bfalse\b|错误|×/i.test(text)) return 'false';
    if (total === 2) return index === 0 ? 'true' : 'false';
    return null;
  }

  function clickOptionNode(node) {
    if (!node) return;
    const inp = node.querySelector ? node.querySelector('input[type=radio], input[type=checkbox], input') : null;
    const inner = node.querySelector ? node.querySelector('.after, .answerBg, .num_option, label, a, span') : null;
    try { if (inp) inp.click(); } catch (e) { /* ignore */ }
    try { if (inner && !isNodeSelected(node)) inner.click(); } catch (e) { /* ignore */ }
    try { if (!isNodeSelected(node)) node.click(); } catch (e) { /* ignore */ }
  }

  function setQuizAnswer(answerArr, q, el, win) {
    const $$ = (sel) => Array.from(el.querySelectorAll(sel));
    switch (String(q.type)) {
      case '0':
      case '1': {
        let idx = matchAnswer(answerArr, q.options);
        if (!idx.length) return false;
        if (String(q.type) === '0' && CONFIG.deliberateErrorRate > 0 && Math.random() < CONFIG.deliberateErrorRate && q.options && q.options.length > 1) {
          const wrongIdx = [];
          for (let i = 0; i < q.options.length; i++) if (!idx.includes(i)) wrongIdx.push(i);
          if (wrongIdx.length) {
            idx = [wrongIdx[Math.floor(Math.random() * wrongIdx.length)]];
            log('🎭 拟人模式:本题故意答错(配置概率)', 'info');
          }
        }
        clearCurrent(el);
        const lis = $$('ul li');
        if (lis.length) {
          let hit = false;
          lis.forEach((li, i) => {
            if (idx.includes(i)) {
              clickOptionNode(li);
              if (isNodeSelected(li)) hit = true;
            }
          });
          return hit || idx.length > 0;
        }
        const inputs = $$('input[type=radio], input[type=checkbox]');
        if (inputs.length) {
          idx.forEach((i) => { const inp = inputs[i]; if (inp) { try { inp.click(); } catch (e) { /* ignore */ } } });
          return true;
        }
        const optEls = $$('.answerBg, .num_option, .after, .ans-opt');
        if (optEls.length) {
          idx.forEach((i) => { const o = optEls[i]; if (o) { try { o.click(); } catch (e) { /* ignore */ } } });
          return true;
        }
        return false;
      }
      case '3': {
        const ans = String(answerArr[0] || '');
        const isTrue = /(^|[,|#])(True|true|正确|对|√|T|是)([,|#]|$)/.test(ans);
        const isFalse = /(^|[,|#])(False|false|错误|错|×|F|否)([,|#]|$)/.test(ans);
        if (!isTrue && !isFalse) return false;
        let wantTrue = isTrue, wantFalse = isFalse;
        if (CONFIG.deliberateErrorRate > 0 && Math.random() < CONFIG.deliberateErrorRate) {
          wantTrue = isFalse; wantFalse = isTrue;
          log('🎭 拟人模式:本题故意答错(配置概率)', 'info');
        }
        const targetKind = wantTrue ? 'true' : 'false';
        clearCurrent(el);

        let candidates = $$('ul li');
        if (!candidates.length) candidates = $$('.answerBg, .num_option, .ans-opt, label');
        if (!candidates.length) return false;

        let selected = false;
        candidates.forEach((node, idx) => {
          const kind = classifyBoolOption(node, idx, candidates.length);
          if (kind === targetKind) {
            clickOptionNode(node);
            if (isNodeSelected(node)) selected = true;
          }
        });
        if (!selected) {
          const anyChecked = el.querySelector('input[type=radio]:checked, input[type=checkbox]:checked, [aria-checked="true"], .Hover, .cur, .active, .is-checked, .check_answer');
          selected = !!anyChecked;
        }
        return selected;
      }
      case '2':
      case '4':
      case '5':
      case '6':
      case '7':
      case '9': {
        return fillTextAnswer(el, answerArr, win);
      }
      default:
        return false;
    }
  }

  /* ===== 文本类(填空/简答)填写 ===== */
  function textValueOf(node) {
    try {
      if (!node) return '';
      if (typeof node.value === 'string' && node.value) return node.value;
      return (node.innerText || node.textContent || '').replace(/\s+/g, '');
    } catch (e) { return ''; }
  }
  function isRichHost(node, frame) {
    try {
      if (node && node.isContentEditable) return true;
      const tag = frame ? (frame.className || '') + ' ' + (frame.id || '') : '';
      return /edui|ueditor|cke|ql-editor|w-e-text/i.test(tag);
    } catch (e) { return false; }
  }
  function collectTextTargets(el) {
    const rich = [];
    const plain = [];
    const seen = new Set();
    const pushRich = (doc, node) => {
      if (!node || seen.has(node)) return;
      seen.add(node);
      rich.push({ kind: 'rich', doc, node });
    };
    const scanFrames = (root) => Array.from(root.querySelectorAll('iframe')).forEach((f) => {
      try {
        const doc = f.contentDocument;
        if (!doc || !doc.body) return;
        if (isRichHost(doc.body, f)) pushRich(doc, doc.body);
      } catch (e) { /* ignore */ }
    });
    scanFrames(el);
    Array.from(el.querySelectorAll('[contenteditable="true"], [contenteditable=""]')).forEach((n) => pushRich(n.ownerDocument, n));
    if (!rich.length) {
      scanFrames(document);
      Array.from(document.querySelectorAll('[contenteditable="true"], .edui-body, .ql-editor, .w-e-text, .cke_editable')).forEach((n) => pushRich(n.ownerDocument, n));
    }
    const pushPlain = (n) => plain.push({
      kind: (n.tagName || '').toLowerCase() === 'textarea' ? 'textarea' : 'input',
      doc: n.ownerDocument,
      node: n,
      hidden: n.offsetParent === null
    });
    Array.from(el.querySelectorAll('textarea')).forEach(pushPlain);
    Array.from(el.querySelectorAll('input[type=text], input:not([type])')).forEach(pushPlain);
    if (!plain.length) {
      Array.from(document.querySelectorAll('textarea')).forEach(pushPlain);
      Array.from(document.querySelectorAll('.questionLi input[type=text], .TiMu input[type=text]')).forEach(pushPlain);
    }
    return { rich, plain };
  }
  function writeRich(t, text) {
    const { doc, node } = t;
    try { if (node.focus) node.focus(); } catch (e) { /* ignore */ }
    try {
      if (doc && doc.execCommand) {
        const sel = doc.getSelection ? doc.getSelection() : doc.defaultView.getSelection();
        const range = doc.createRange();
        range.selectNodeContents(node);
        sel.removeAllRanges();
        sel.addRange(range);
        doc.execCommand('delete', false, null);
        doc.execCommand('insertText', false, text);
      }
    } catch (e) { /* ignore */ }
    if (textValueOf(node).length < Math.min(6, text.length)) {
      try { node.textContent = text; } catch (e) { /* ignore */ }
    }
    try {
      node.dispatchEvent(new Event('input', { bubbles: true }));
      node.dispatchEvent(new Event('change', { bubbles: true }));
      node.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));
    } catch (e) { /* ignore */ }
  }
  function stripTags(s) { return String(s || '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ''); }
  function tryUE(win, text, need) {
    try {
      const UE = win && win.UE;
      if (!UE || !UE.instants) return false;
      return Object.keys(UE.instants).some((k) => {
        const ed = UE.instants[k];
        if (!ed || typeof ed.setContent !== 'function') return false;
        if (typeof ed.getContent === 'function') {
          const cur = stripTags(ed.getContent());
          if (cur.length >= need(text) && cur.indexOf(text.slice(0, 6)) >= 0) return true;
        }
        ed.setContent(text);
        return typeof ed.getContent === 'function' && stripTags(ed.getContent()).length >= need(text);
      });
    } catch (e) { return false; }
  }
  function setPlain(t, val) {
    try {
      t.node.value = val;
      t.node.dispatchEvent(new Event('input', { bubbles: true }));
      t.node.dispatchEvent(new Event('change', { bubbles: true }));
      t.node.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));
    } catch (e) { /* ignore */ }
    return textValueOf(t.node).length >= Math.min(6, val.length);
  }
  function fillTextAnswer(el, answerArr, win) {
    const texts = (answerArr || []).map((a) => cl(clean(String(a == null ? '' : a)).replace(/^第.空[:：]?/, ''))).filter(Boolean);
    if (!texts.length) return false;
    const need = (t) => Math.min(6, t.length);
    if (tryUE(win, texts[0], need)) return true;
    const { rich, plain } = collectTextTargets(el);
    for (const t of rich) {
      writeRich(t, texts[0]);
      if (textValueOf(t.node).length >= need(texts[0])) return true;
    }
    const vis = plain.filter((t) => !t.hidden);
    if (vis.length > 1 && texts.length > 1) {
      let filled = 0;
      vis.forEach((t, i) => { if (setPlain(t, texts[i] != null ? texts[i] : texts[0])) filled++; });
      if (filled) return true;
    }
    for (const t of vis) {
      if (setPlain(t, texts[0])) return true;
    }
    for (const t of plain.filter((x) => x.hidden)) {
      setPlain(t, texts[0]);
      try {
        const name = t.node.getAttribute && t.node.getAttribute('name');
        if (name && win && win.UE && typeof win.UE.getEditor === 'function') {
          const ed = win.UE.getEditor(name);
          if (ed && typeof ed.setContent === 'function') {
            ed.setContent(texts[0]);
            if (stripTags(ed.getContent && ed.getContent()).length >= need(texts[0])) return true;
          }
        }
      } catch (e) { /* ignore */ }
    }
    return false;
  }

  function isVisible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const cs = el.ownerDocument.defaultView.getComputedStyle(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0';
  }

  function clickButtonByText(win, texts) {
    const nodes = win.document.querySelectorAll('button, .btn, a, .el-button, .jb_btn, input[type=button], input[type=submit], span');
    for (const n of nodes) {
      if (!isVisible(n)) continue;
      const t = (n.textContent || n.value || '').trim();
      for (const kw of texts) {
        if (t && (t === kw || (t.length <= 10 && t.includes(kw)))) {
          try { n.click(); } catch (e) { /* ignore */ }
          return true;
        }
      }
    }
    return false;
  }

 /* ==================== 字体加密解密 (TTF 码点筛查 + 网格化视觉大模型 OCR) ==================== */
  // 极简 TTF cmap 解析器:仅用于精准筛出 gid !== 0 的真加密字,普通文字(gid === 0)直接保持不变
  const MiniTypr = {
    readUshort(buff, p) { return (buff[p] << 8) | buff[p + 1]; },
    readShort(buff, p) { const u = (buff[p] << 8) | buff[p + 1]; return (u & 0x8000) ? u - 0x10000 : u; },
    readUint(buff, p) { return ((buff[p] * 16777216) + ((buff[p + 1] << 16) | (buff[p + 2] << 8) | buff[p + 3])); },
    readASCII(buff, p, l) { let s = ''; for (let i = 0; i < l; i++) s += String.fromCharCode(buff[p + i]); return s; },

    parse(buff) {
      const numTables = this.readUshort(buff, 4);
      const tables = {};
      for (let i = 0; i < numTables; i++) {
        const off = 12 + i * 16;
        const tag = this.readASCII(buff, off, 4);
        tables[tag] = { offset: this.readUint(buff, off + 8), length: this.readUint(buff, off + 12) };
      }
      const cmapOff = tables.cmap.offset;
      const numSub = this.readUshort(buff, cmapOff + 2);
      const subtables = [];
      for (let i = 0; i < numSub; i++) {
        const pid = this.readUshort(buff, cmapOff + 4 + i * 8);
        const eid = this.readUshort(buff, cmapOff + 6 + i * 8);
        const subOff = cmapOff + this.readUint(buff, cmapOff + 8 + i * 8);
        const fmt = this.readUshort(buff, subOff);
        subtables.push({ pid, eid, subOff, fmt });
      }
      const bestSub = subtables.find((s) => s.fmt === 12) || subtables.find((s) => s.fmt === 4 && (s.pid === 3 || s.pid === 0)) || subtables[0];
      return { buff, cmapSub: bestSub };
    },

    codeToGlyph(font, code) {
      if (!font || !font.cmapSub) return 0;
      const { buff } = font;
      const { subOff, fmt } = font.cmapSub;
      if (fmt === 4) {
        const segCount = this.readUshort(buff, subOff + 6) >> 1;
        const endCountOff = subOff + 14;
        const startCountOff = endCountOff + segCount * 2 + 2;
        const idDeltaOff = startCountOff + segCount * 2;
        const idRangeOffsetOff = idDeltaOff + segCount * 2;
        for (let i = 0; i < segCount; i++) {
          const end = this.readUshort(buff, endCountOff + i * 2);
          if (code <= end) {
            const start = this.readUshort(buff, startCountOff + i * 2);
            if (code < start) return 0;
            const idDelta = this.readShort(buff, idDeltaOff + i * 2);
            const idRangeOffset = this.readUshort(buff, idRangeOffsetOff + i * 2);
            if (idRangeOffset === 0) return (code + idDelta) & 0xFFFF;
            const glyphAddr = idRangeOffsetOff + i * 2 + idRangeOffset + (code - start) * 2;
            const gid = this.readUshort(buff, glyphAddr);
            return gid === 0 ? 0 : (gid + idDelta) & 0xFFFF;
          }
        }
        return 0;
      } else if (fmt === 12) {
        const nGroups = this.readUint(buff, subOff + 12);
        for (let i = 0; i < nGroups; i++) {
          const gOff = subOff + 16 + i * 12;
          const start = this.readUint(buff, gOff);
          const end = this.readUint(buff, gOff + 4);
          if (code >= start && code <= end) return this.readUint(buff, gOff + 8) + (code - start);
        }
      }
      return 0;
    }
  };

  function base64ToUint8Array(base64) {
    const data = window.atob(base64);
    const buff = new Uint8Array(data.length);
    for (let i = 0; i < data.length; ++i) buff[i] = data.charCodeAt(i);
    return buff;
  }

  // 网格化视觉大模型识字:每批最多 24 字,按 8 列带编号方格绘制,彻底避免超宽图片压缩与漏字错位
  async function recognizeBatchViaVisionAI(charsBatch, fontName) {
    const resMap = new Map();
    const cols = Math.min(8, charsBatch.length);
    const rows = Math.ceil(charsBatch.length / cols);
    const cellW = 72, cellH = 82;
    const canvas = document.createElement('canvas');
    canvas.width = cols * cellW;
    canvas.height = rows * cellH;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    charsBatch.forEach((ch, idx) => {
      const c = idx % cols;
      const r = Math.floor(idx / cols);
      const x = c * cellW, y = r * cellH;
      // 绘制浅灰边框防止字符粘连
      ctx.strokeStyle = '#e5e7eb';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, cellW - 1, cellH - 1);
      // 左上角绘制序号 (1..N)
      ctx.fillStyle = '#6b7280';
      ctx.font = '12px sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(String(idx + 1), x + 4, y + 3);
      // 中央绘制加密字体渲染出的真实汉字
      ctx.fillStyle = '#000000';
      ctx.font = `38px "${fontName}"`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ch, x + cellW / 2, y + cellH / 2 + 8);
    });

    const dataUrl = canvas.toDataURL('image/png');
    const promptText =
      `图片中有 ${charsBatch.length} 个带编号的方格(编号 1 到 ${charsBatch.length})，每个方格中央有 1 个汉字或字符。\n` +
      `请按编号顺序输出每个方格中的字符，格式严格为：1:字 2:字 3:字 ...（用空格分隔，不要输出任何解释或多余内容）。`;

    const payload = JSON.stringify({
      model: CONFIG.aiModel,
      messages: [{
        role: 'user',
        content: [
          { type: 'text', text: promptText },
          { type: 'image_url', image_url: { url: dataUrl } }
        ]
      }],
      temperature: 0.1,
      max_tokens: 1024
    });

    const respText = await cxFetch(CONFIG.aiUrl, {
      method: 'POST',
      data: payload,
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + CONFIG.aiKey },
      timeout: 25000
    });
    const obj = JSON.parse(respText);
    const out = ((obj.choices && obj.choices[0] && obj.choices[0].message && obj.choices[0].message.content) || '').trim();
    if (!out) return resMap;

    // 优先解析 "1:字 2:字" 编号映射(即使个别字漏认也不会影响后续编号对齐)
    const pairRegex = /(\d+)\s*[:：.、]\s*([^\s\d:：.、])/g;
    let match;
    while ((match = pairRegex.exec(out)) !== null) {
      const idx = parseInt(match[1], 10) - 1;
      const val = match[2];
      if (idx >= 0 && idx < charsBatch.length && val) {
        resMap.set(charsBatch[idx], val);
      }
    }

    // 兜底:若模型直接连续输出了纯字符
    if (resMap.size < charsBatch.length * 0.5) {
      const pure = out.replace(/[\d:：.、\s,，;；]/g, '');
      if (pure.length === charsBatch.length) {
        charsBatch.forEach((ch, i) => resMap.set(ch, pure[i]));
      }
    }
    return resMap;
  }

  async function recognizeGlyphsViaVisionAI(unresolvedChars, b64) {
    const totalMap = new Map();
    if (!CONFIG.aiEnabled || !CONFIG.aiKey || !unresolvedChars.length) return totalMap;
    try {
      const fontName = 'cxfontdec_' + Date.now();
      const ff = new FontFace(fontName, 'url(data:font/ttf;base64,' + b64 + ')');
      document.fonts.add(ff);
      await ff.load();
      await sleep(0.15);

      // 每 24 个字符分一批识别,确保极高准确率
      const batchSize = 24;
      for (let i = 0; i < unresolvedChars.length; i += batchSize) {
        const batch = unresolvedChars.slice(i, i + batchSize);
        let batchMap = await recognizeBatchViaVisionAI(batch, fontName);
        // 若单批未能全部识别,自动重试一次该批次
        if (batchMap.size < batch.length) {
          const retryChars = batch.filter((c) => !batchMap.has(c));
          if (retryChars.length > 0) {
            const retryMap = await recognizeBatchViaVisionAI(retryChars, fontName);
            for (const [k, v] of retryMap) batchMap.set(k, v);
          }
        }
        for (const [k, v] of batchMap) totalMap.set(k, v);
      }
      if (totalMap.size > 0) {
        const preview = Array.from(totalMap.values()).join('');
        log(`👁 视觉模型成功识别 ${totalMap.size}/${unresolvedChars.length} 个加密字: ${preview}`, 'ok');
      }
    } catch (e) {
      log('⚠ 视觉模型识字调用异常: ' + (e.message || e), 'warn');
    }
    return totalMap;
  }

  function extractFontBase64(win) {
    const styles = win.document.querySelectorAll('style');
    for (const st of styles) {
      const t = st.textContent || '';
      if (t.includes('font-cxsecret') || t.includes('cxsecret')) {
        const m = t.match(/base64,([\w\W]+?)'/);
        if (m) return m[1];
        const m2 = t.match(/base64,([\w\W]+?)"/);
        if (m2) return m2[1];
      }
    }
    return null;
  }

  async function decodeFont(win) {
    const els = Array.from(win.document.querySelectorAll('.font-cxsecret'));
    if (!els.length) return true;
    const b64 = extractFontBase64(win);
    if (!b64) {
      log('⚠ 未找到 font-cxsecret 字体定义', 'warn');
      return false;
    }

    let font = null;
    try {
      font = MiniTypr.parse(base64ToUint8Array(b64));
    } catch (e) {
      log('⚠ TTF 二进制解析异常: ' + (e.message || e), 'warn');
    }

    const uniqueChars = new Set();
    els.forEach((el) => {
      for (const ch of String(el.textContent || '')) {
        if (ch.trim()) uniqueChars.add(ch);
      }
    });

    const encryptedChars = [];
    let normalCount = 0;

    if (font) {
      for (const ch of uniqueChars) {
        const gid = MiniTypr.codeToGlyph(font, ch.charCodeAt(0));
        if (!gid) normalCount++;
        else encryptedChars.push(ch);
      }
    } else {
      uniqueChars.forEach((ch) => encryptedChars.push(ch));
    }

    if (encryptedChars.length === 0) {
      els.forEach((el) => el.classList.remove('font-cxsecret'));
      log(`🔓 字体检查完成:无实际加密字(${normalCount} 个普通字保持不变)`, 'ok');
      return true;
    }

    const resolved = await recognizeGlyphsViaVisionAI(encryptedChars, b64);
    const unresolvedFinal = encryptedChars.filter((c) => !resolved.has(c));

    els.forEach((el) => {
      let html = el.innerHTML;
      for (const [srcCh, dstCh] of resolved) {
        html = html.split(srcCh).join(dstCh);
      }
      for (const uCh of unresolvedFinal) {
        html = html.split(uCh).join('[?]');
      }
      el.innerHTML = html;
      el.classList.remove('font-cxsecret');
    });

    if (unresolvedFinal.length > 0) {
      const ratio = resolved.size / encryptedChars.length;
      if (CONFIG.aiEnabled && CONFIG.aiKey && (ratio >= 0.8 || unresolvedFinal.length <= 6)) {
        log(`⚠ 字体解密还原 ${resolved.size}/${encryptedChars.length} 字(剩余 ${unresolvedFinal.length} 字标为 [?]),启用 AI 上下文推理继续作答`, 'warn');
        return true;
      }
      log(`⚠ 字体解密不完整:仅还原 ${resolved.size}/${encryptedChars.length} 个加密字(其余 ${normalCount} 个普通字不变),已中止自动提交`, 'warn');
      return false;
    }

    log(`🔓 字体解密 100% 完成:精准还原 ${resolved.size}/${encryptedChars.length} 个加密字(其余 ${normalCount} 个普通字保持不变)`, 'ok');
    return true;
  }

  /* ==================== 视频弹题处理 ==================== */
  const QUIZ_SELECTORS = ['.TiMu', '.topic-item', '.ans-videoquiz', '.ans-topic', '#subtitle .TiMu', '.el-dialog .TiMu', '.popContent .TiMu', '.maskDiv .TiMu'];

  function heuristicFindQuiz(win) {
    let best = null;
    let bestLen = Infinity;
    let nodes;
    try { nodes = win.document.querySelectorAll('div, section, form, fieldset, ul'); } catch (e) { return null; }
    for (const el of nodes) {
      if (!isVisible(el)) continue;
      const t = String(el.textContent || '').trim();
      if (t.length < 8 || t.length > 900) continue;
      const nInputs = el.querySelectorAll('input[type=radio], input[type=checkbox]').length;
      const nLis = el.querySelectorAll('li').length;
      const optCount = nInputs || nLis;
      if (optCount < 2 || optCount > 8) continue;
      if (!/[?？]|（\s*）|\(\s*\)|__+/.test(t)) continue;
      if (t.length < bestLen) { bestLen = t.length; best = el; }
    }
    return best;
  }

  /* ==================== 每日刷课时长统计 ==================== */
  function getTodayStats() {
    try {
      const s = (typeof GM_getValue !== 'undefined')
        ? GM_getValue('cxDaily', null)
        : JSON.parse(localStorage.getItem('cxDaily') || 'null');
      const today = new Date().toDateString();
      if (s && s.date === today) return s;
      return { date: today, minutes: 0 };
    } catch (e) { return { date: new Date().toDateString(), minutes: 0 }; }
  }
  function saveTodayStats(s) {
    try {
      if (typeof GM_setValue !== 'undefined') GM_setValue('cxDaily', s);
      else localStorage.setItem('cxDaily', JSON.stringify(s));
    } catch (e) { /* ignore */ }
  }
  let dailyLimitReached = false;

  /* ==================== 任务点完成检测与视频条件检测 ==================== */
  // 检测单个任务点是否已被学习通标记为完成
  function isTaskFinished(parentEl, iframe) {
    try {
      if (parentEl) {
        if (parentEl.classList && parentEl.classList.contains('ans-job-finished')) return true;
        const icon = parentEl.querySelector('.ans-job-icon');
        if (icon && (icon.classList.contains('ans-job-finished') || /已完成/.test(icon.getAttribute('title') || '') || /已完成/.test(icon.textContent || ''))) return true;
      }
      if (iframe && iframe.contentWindow) {
        const w = iframe.contentWindow;
        if (typeof w.isUnFinishJob === 'function' && !w.isUnFinishJob()) return true;
        const innerF = w.document && w.document.querySelector('iframe');
        if (innerF && innerF.contentWindow) {
          const iw = innerF.contentWindow;
          if (iw.document && !iw.document.querySelector('button, .btnBlue, .jb_btn') && /已完成|成绩|重做|查看详情/.test(iw.document.body ? iw.document.body.textContent : '')) {
            return true;
          }
        }
      }
    } catch (e) { /* ignore */ }
    return false;
  }

  // 检测视频任务点的完成条件是否允许拖拽进度条(仅限「观看时长需 ≥ 总时长的 90%」且无「不可拖拽」字样)
  function canDragThisVideo(iframe, parentEl, cardsWin) {
    if (!CONFIG.dragVideoProgress) return false;
    try {
      const texts = [];
      if (parentEl) texts.push(parentEl.textContent || '');
      if (parentEl && parentEl.parentElement) texts.push(parentEl.parentElement.textContent || '');
      if (iframe && iframe.contentDocument && iframe.contentDocument.body) {
        texts.push(iframe.contentDocument.body.textContent || '');
      }
      if (cardsWin && cardsWin.document) {
        const condNodes = cardsWin.document.querySelectorAll('.ans-job-ct, .ans-cc, [class*="condition"], [class*="job"]');
        condNodes.forEach((n) => texts.push(n.textContent || ''));
      }
      const combined = texts.join(' ').replace(/\s+/g, ' ');
      // 如果明确包含不可拖拽/禁止拖拽/不能拖拽,直接禁止
      if (/不可拖拽|禁止拖拽|不能拖拽|不可快进|禁止快进/.test(combined)) {
        log('🔒 检测到「当前视频不可拖拽」限制,保持稳妥倍速播放', 'info');
        return false;
      }
      // 检查播放器底层属性 enableFastForward
      if (iframe) {
        const dataAttr = iframe.getAttribute('data') || '';
        if (/"enableFastForward"\s*:\s*0/.test(dataAttr)) {
          log('🔒 播放器属性禁止快进拖拽,保持稳妥倍速播放', 'info');
          return false;
        }
      }
      // 匹配完成条件 90%
      if (/90\s*%/.test(combined)) {
        log('⏩ 检测到完成条件为「时长 ≥ 90%」且允许拖拽,启用进度条跳跃策略', 'ok');
        return true;
      }
    } catch (e) { /* ignore */ }
    return false;
  }

  /* ==================== 任务点处理 ==================== */
 // 绕过「观看时不可离开或将页面最小化」检测:屏蔽失焦、最小化、鼠标移出窗口导致的自动暂停
  function enableBackgroundPlay(targetWin) {
    if (!targetWin || targetWin.__cxBgHooked) return;
    targetWin.__cxBgHooked = true;
    try {
      const doc = targetWin.document;
      Object.defineProperty(doc, 'hidden', { configurable: true, get: () => false });
      Object.defineProperty(doc, 'visibilityState', { configurable: true, get: () => 'visible' });
      Object.defineProperty(doc, 'webkitHidden', { configurable: true, get: () => false });
      doc.hasFocus = () => true;
      targetWin.hasFocus = () => true;
      const blockEvents = ['visibilitychange', 'webkitvisibilitychange', 'blur', 'focusout', 'mouseleave', 'mouseout', 'pagehide'];
      for (const ev of blockEvents) {
        targetWin.addEventListener(ev, (e) => { e.stopImmediatePropagation(); e.stopPropagation(); }, true);
        doc.addEventListener(ev, (e) => { e.stopImmediatePropagation(); e.stopPropagation(); }, true);
      }
      if (doc.body) {
        doc.body.addEventListener('mouseout', (e) => { e.stopImmediatePropagation(); e.stopPropagation(); }, true);
        doc.body.addEventListener('mouseleave', (e) => { e.stopImmediatePropagation(); e.stopPropagation(); }, true);
      }
    } catch (e) { /* ignore */ }
  }

  async function videoTask(iframe, outerWin, parentEl = null, forceSafeMode = false) {
    if (CONFIG.dailyLimitMinutes > 0) {
      const st = getTodayStats();
      if (st.minutes >= CONFIG.dailyLimitMinutes) {
        dailyLimitReached = true;
        log(`⏹ 今日刷课已达上限 ${CONFIG.dailyLimitMinutes} 分钟,自动停止(明天自动恢复)`, 'warn');
        return;
      }
      log(`⏱ 今日已刷约 ${st.minutes} 分钟 / 上限 ${CONFIG.dailyLimitMinutes} 分钟`);
    }
    await waitIframeLoaded(iframe);
    const win = iframe.contentWindow;
    // 对顶层窗口、章节卡片窗口、视频播放器窗口同时注入防离开/防最小化保护
    enableBackgroundPlay(window);
    enableBackgroundPlay(outerWin);
    enableBackgroundPlay(win);
    await waitElementLoaded(win, '#video_html5_api', 90000);
    let player = null;
    try { player = win.videojs('video_html5_api'); } catch (e) { /* ignore */ }
    if (!player) { log('无法获取播放器对象,跳过', 'err'); return; }

    // 若是保底重播模式,先将视频进度重置回 0
    if (forceSafeMode) {
      try { player.currentTime(0); } catch (e) { /* ignore */ }
    }

    try { player.muted(true); } catch (e) { /* ignore */ }
    try { player.playbackRate(CONFIG.speed); } catch (e) { /* ignore */ }
    try { player.play(); } catch (e) { /* ignore */ }

    const allowDrag = !forceSafeMode && canDragThisVideo(iframe, parentEl, outerWin);
    log(`▶ 开始播放视频(静音, ${CONFIG.speed}x 倍速${allowDrag ? ', 智能跳进度已就绪' : ''}${forceSafeMode ? ', 保底完整重播' : ''})`, 'ok');

    let dragAttempted = false;
    const playStartAt = Date.now();

    await new Promise((resolve) => {
      let finished = false;
      let timer = null;
      let quizBusy = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        clearInterval(timer);
        resolve();
      };
      timer = setInterval(async () => {
        if (quizBusy) return;
        quizBusy = true;
        try {
          if (!shuCourseAccess([win,outerWin,window])) { finish(); return; }
          if (player.paused()) {
            await tryPopupQuiz([win, outerWin, window], player);
          }
          // 若用户手动切换了章节导致当前视频 iframe 已脱离页面或已暂停,立即静默退出
          if (PAUSED || !iframe.isConnected || !win || !win.document) {
            finish();
            return;
          }
          if (typeof win.isUnFinishJob === 'function' && !win.isUnFinishJob()) {
            log('学习通报告本视频任务点已完成', 'ok');
            finish();
            return;
          }
          if (player.paused()) {
            try { player.play(); } catch (e) { /* ignore */ }
          }

          // 条件性拖动视频进度条:在前 10% 内正常播放满 6 秒后,随机跳到 90.5% ~ 93.5%
          if (allowDrag && !dragAttempted) {
            const dur = typeof player.duration === 'function' ? player.duration() : 0;
            const cur = typeof player.currentTime === 'function' ? player.currentTime() : 0;
            if (dur > 30 && cur > 0 && (Date.now() - playStartAt >= 6000 || cur >= dur * 0.03)) {
              dragAttempted = true;
              if (cur < dur * 0.85) {
                const targetRatio = 0.905 + Math.random() * 0.03; // 90.5% ~ 93.5%
                const targetSec = Math.floor(dur * targetRatio);
                log(`⏩ 从前 10% (${Math.round((cur / dur) * 100)}%) 随机拖动进度条至 ${(targetRatio * 100).toFixed(1)}% (${targetSec}s / ${Math.round(dur)}s)...`, 'info');
                try { player.currentTime(targetSec); } catch (e) { /* ignore */ }
                await sleep(1.8);
                const afterCur = typeof player.currentTime === 'function' ? player.currentTime() : 0;
                if (afterCur < dur * 0.85) {
                  log('⚠ 进度条被平台拉回,已自动回退为稳妥倍速播放策略', 'warn');
                } else {
                  log(`✓ 进度条成功跳至 ${Math.round((afterCur / dur) * 100)}%,按 ${CONFIG.speed}x 继续播放至结束`, 'ok');
                }
                try { player.playbackRate(CONFIG.speed); player.play(); } catch (e) { /* ignore */ }
              }
            }
          }
        } catch (e) { /* ignore */ }
        quizBusy = false;
      }, 2000);
      try { player.on('ended', () => { log('视频播放结束', 'ok'); finish(); }); } catch (e) { /* ignore */ }
    });

    try {
      const dur = typeof player.duration === 'function' ? player.duration() : 0;
      if (dur > 0) {
        const st = getTodayStats();
        st.minutes += Math.round(dur / 60);
        saveTodayStats(st);
        log(`⏱ 今日累计刷课约 ${st.minutes} 分钟`, 'info');
      }
    } catch (e) { /* ignore */ }
  }

  async function audioTask(iframe) {
    await waitIframeLoaded(iframe);
    const win = iframe.contentWindow;
    await waitElementLoaded(win, '#audio_html5_api', 90000);
    const audio = win.document.getElementById('audio_html5_api');
    audio.muted = true;
    audio.volume = 0;
    try { audio.play().catch(() => {}); } catch (e) { /* ignore */ }
    log('♪ 开始播放音频(静音)', 'ok');
    await new Promise((resolve) => {
      const timer = setInterval(() => {
        if (audio.ended) { clearInterval(timer); resolve(); return; }
        if (audio.paused) { try { audio.play().catch(() => {}); } catch (e) { /* ignore */ } }
      }, 2000);
      audio.addEventListener('ended', () => { clearInterval(timer); resolve(); });
    });
    log('✓ 音频任务播放结束');
  }

  async function pdfTask(iframe) {
    await waitIframeLoaded(iframe);
    const win = iframe.contentWindow;
    try {
      const pan = win.document.querySelector('#panView');
      if (pan && pan.contentWindow) {
        const pw = pan.contentWindow;
        pw.scrollTo(0, pw.document.body.scrollHeight);
        await sleep(1);
        pw.scrollTo(0, pw.document.body.scrollHeight);
      } else {
        win.scrollTo(0, win.document.body.scrollHeight);
      }
    } catch (e) { /* ignore */ }
    await sleep(1.5);
    log('✓ 文档任务处理完成');
  }

  async function imageTask(iframe) {
    await waitIframeLoaded(iframe);
    const win = iframe.contentWindow;
    try {
      win.scrollTo(0, win.document.body.scrollHeight);
      await sleep(0.5);
      win.scrollTo(0, 0);
    } catch (e) { /* ignore */ }
    log('🖼 图片任务:已打开并停留查看...', 'ok');
    await randomSleep(5, 8);
    log('✓ 图片任务处理完成');
  }

  /* ==================== 章节测验二次确认弹窗处理 (区分图2与图3) ==================== */
  async function workTask(iframe, cardsWin = null) {
    if (!shuCourseAccess([window,cardsWin])) return 'blocked';
    await waitIframeLoaded(iframe);
    const outerWin = await shuWaitQuizWindow(shuQuizContext(iframe.contentWindow),[window,cardsWin]);
    if (!outerWin) return 'blocked';
    let innerIframe = null;
    try { innerIframe = outerWin.document.querySelector('iframe'); } catch (e) { /* ignore */ }
    if (!innerIframe) { log('测验内层 iframe 未找到,跳过', 'warn'); return; }
    await waitIframeLoaded(innerIframe);
    const win = innerIframe.contentWindow;
    if (!shuRequireQuizDocument(win)) return 'blocked';
    if (!shuCourseAccess([win,outerWin,cardsWin,window])) return 'blocked';
    const graded = await shuReviewGraded(win,[win,outerWin,cardsWin,window]);
    if (graded !== 'not_graded') return graded;
    if (shuWorkPending.has(win.document)) { shuPause('本页已触发过提交，未读取到判分前停止重复提交。'); return 'blocked'; }
    await waitElementLoaded(win, '.TiMu, .questionLi', 30000);
    if (!shuRequireQuizDocument(win)) return 'blocked';
    if (win.document.querySelector('.font-cxsecret')) {
      log('🔐 测验检测到字体加密,正在自动解密...', 'warn');
      const decOk = await decodeFont(win);
      if (!decOk) {
        log('⚠ 字体解密未完全成功,跳过自动作答(暂存不乱提交)', 'warn');
        try { win.alert = () => {}; if (typeof win.noSubmit === 'function') win.noSubmit(); } catch (e) { /* ignore */ }
        return;
      }
    }
    let els = Array.from(win.document.querySelectorAll('.TiMu'));
    let workStyle = false;
    if (!els.length) {
      els = Array.from(win.document.querySelectorAll('.questionLi'));
      workStyle = true;
    }
    if (!els.length) { log('未找到题目', 'warn'); return; }
    log(`📝 章节测验${workStyle ? '(作业结构)' : ''},共 ${els.length} 题`, 'ok');
    const tasks = [];
    for (const el of els) {
      const q = workStyle ? extractWorkQuestion(el) : extractQuizQuestion(el);
      if (q) tasks.push({ q, el });
    }
    let okCount = 0;
    for (let i = 0; i < tasks.length; i++) {
      const { q, el } = tasks[i];
      await randomSleep(CONFIG.answerIntervalMin, CONFIG.answerIntervalMax);
      const answers = await getAnswers(q);
      const ok = setQuizAnswer(answers, q, el, win);
      recordQuestion(q, answers);
      if (ok) okCount++;
      log(`第 ${i + 1}/${tasks.length} 题(类型 ${q.type}) ${ok ? '✓ 已作答' : '✗ 无答案或未选中'}`, ok ? 'ok' : 'warn');
    }
    const coverage = els.length ? okCount / els.length : 0;
    // 若有任何题目未能成功选中作答,直接暂存不点提交(双重保险防漏答交卷)
    if (okCount < els.length) {
      shuPause(`还有 ${els.length - okCount} 道题未完成或未识别，停止交卷和切节。`);
      try { win.alert = () => {}; if (typeof win.noSubmit === 'function') win.noSubmit(); } catch (e) { /* ignore */ }
      return;
    }
    if (CONFIG.autoSubmit && coverage >= CONFIG.minAccuracy) {
      await randomSleep(CONFIG.submitDelayMin, CONFIG.submitDelayMax);
      log(`填写完成度（非正确率） ${Math.round(coverage * 100)}%,正在触发提交...`, 'ok');
      let submitted = false;
      // 先点击页面上的“提交”按钮以弹出确认框(图2/图3),若无按钮再调函数
      if (PAUSED || !shuCourseAccess([win,outerWin,cardsWin,window])) return 'blocked';
      shuWorkPending.add(win.document);
      const submitButtons = shuControls(win.document, SHU_SUBMIT);
      if (submitButtons.length === 1) { submitButtons[0].click(); submitted = true; }
      if (!submitted) {
        try {
          if (typeof win.btnBlueSubmit === 'function') { win.btnBlueSubmit(); submitted = true; }
          else if (typeof win.submitWork === 'function') { win.submitWork(); submitted = true; }
        } catch (e) { /* ignore */ }
      }
      if (submitted) {
        const res = await handleSubmitConfirmModal([win, outerWin, cardsWin, window], win);
        if (res === 'confirmed' || res === 'retry_notice') {
          log(res === 'retry_notice' ? '未达标提示已关闭，等待平台判分。' : '已点击确认提交且确认框已关闭，等待平台更新任务状态。', 'info');
        } else if (res === 'no_dialog') {
          // Direct-submit pages need an observable result or completed task marker.
          let complete = false;
          for (let i = 0; i < 24; i++) {
            if (shuGradedItems(win).some(x=>x.feedback) || isTaskFinished(iframe.parentElement, iframe) || !innerIframe.isConnected ||
                els.every(el => !el.isConnected || !isVisible(el))) { complete = true; break; }
            await sleep(0.25);
          }
          if (complete) log('提交后页面或任务状态已更新。', 'info');
          else shuPause('已触发提交，但未观察到确认框或完成状态；已暂停，避免误报完成。');
        } else {
          shuPause(res === 'aborted_unfinished' ? '平台提示有题目未答完，已停止交卷和切节。' : '交卷确认框未正常关闭，已暂停，避免漏交后切节。');
        }
      } else {
        shuPause('未找到唯一的提交入口，已暂停。');
      }
      if (submitted && !PAUSED) {
        for (let i=0;i<24;i++) {
          if (!shuCourseAccess([win,outerWin,cardsWin,window])) return 'blocked';
          if (shuGradedItems(win).some(x=>x.feedback)) return await shuReviewGraded(win,[win,outerWin,cardsWin,window]);
          await sleep(0.25);
        }
      }
    } else {
      log(`填写完成度（非正确率） ${Math.round(coverage * 100)}% 低于阈值 ${Math.round(CONFIG.minAccuracy * 100)}%,暂存不提交`, 'warn');
      try { win.alert = () => {}; if (typeof win.noSubmit === 'function') win.noSubmit(); } catch (e) { /* ignore */ }
    }
  }

  async function homeworkTask() {
    if (!shuCourseAccess()) return;
    if (shuGradedItems(window).some(x=>x.feedback)) { log('已到作业批改页，不再重复填写或自动提交。', 'info'); return; }
    initPanel();
    await waitElementLoaded(window, '.questionLi', 30000);
    if (window.document.querySelector('.font-cxsecret')) {
      log('🔐 作业检测到字体加密,正在自动解密...', 'warn');
      const decOk = await decodeFont(window);
      if (!decOk) {
        log('⚠ 作业字体解密不完整,停止自动填写以免填入乱码答案', 'warn');
        return;
      }
    }
    const els = Array.from(document.querySelectorAll('.questionLi'));
    if (!els.length) { log('未找到作业题目', 'warn'); return; }
    log(`📝 作业页,共 ${els.length} 题(填写后不会自动交卷,请检查后手动提交)`, 'ok');
    let okCount = 0;
    for (let i = 0; i < els.length; i++) {
      await randomSleep(CONFIG.answerIntervalMin, CONFIG.answerIntervalMax);
      const q = extractWorkQuestion(els[i]);
      if (!q) continue;
      const answers = await getAnswers(q);
      const ok = setQuizAnswer(answers, q, els[i], window);
      if (ok) okCount++;
      const size = (answers || []).join('').length;
      log(`第 ${i + 1}/${els.length} 题 ${ok ? `✓ 已作答(回读校验通过, ${size} 字)` : `✗ 写入失败或无可匹配答案(收到 ${size} 字)`}`, ok ? 'ok' : 'warn');
    }
    log(`作业填写完成(${okCount}/${els.length}),请人工检查后手动提交`);
  }

  /* ==================== 同小节多标签页(如「1 内容」「2 作业」)识别与切换 ==================== */
  function isTabActive(el) {
    if (!el) return false;
    const cls = (el.className || '') + ' ' + (el.parentElement ? el.parentElement.className || '' : '');
    if (/(^|\s)(active|cur|current|on|selected|ans-tab-active|prev_cur)(\s|$)/i.test(cls)) return true;
    try {
      const cs = el.ownerDocument.defaultView.getComputedStyle(el);
      const bg = cs.backgroundColor || '';
      // 图1激活态为蓝色胶囊按钮(rgb(58, 139, 255) 等高亮背景)
      const m = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
      if (m) {
        const r = Number(m[1]), g = Number(m[2]), b = Number(m[3]);
        if (b > 180 && r < 120) return true;
      }
    } catch (e) { /* ignore */ }
    return false;
  }

  // 在顶层 document 和章节 cardsWin 中查找同小节的顶部卡片标签组
  function findNextSubTab(cardsWin) {
    const docs = [document];
    if (cardsWin && cardsWin.document) docs.push(cardsWin.document);

    for (const doc of docs) {
      // 1) 标准学习通顶部卡片选择器
      const stdSelectors = [
        '.prev_ul li',
        '#prev_tab li',
        '.tabtags span',
        '.tabtags li',
        '.ans-cc-tab li',
        '.card_tab li'
      ];
      for (const sel of stdSelectors) {
        const list = Array.from(doc.querySelectorAll(sel)).filter(isVisible);
        if (list.length >= 2) {
          const curIdx = list.findIndex(isTabActive);
          if (curIdx >= 0 && curIdx + 1 < list.length) {
            return list[curIdx + 1];
          }
        }
      }

      // 2) 启发式匹配图1样式的「1 内容」「2 作业」同级标签组
      const candidates = Array.from(doc.querySelectorAll('li, span, a, div, button')).filter((el) => {
        if (!isVisible(el)) return false;
        if (el.children.length > 3) return false;
        const t = (el.textContent || '').trim();
        return /^\d+\s*\S+$/.test(t) && t.length <= 15;
      });
      for (const c of candidates) {
        const parent = c.parentElement;
        if (!parent) continue;
        const siblings = Array.from(parent.children).filter((s) => {
          if (!isVisible(s)) return false;
          const st = (s.textContent || '').trim();
          return /^\d+\s*\S+$/.test(st) && st.length <= 15;
        });
        if (siblings.length >= 2) {
          const curIdx = siblings.findIndex(isTabActive);
          if (curIdx >= 0 && curIdx + 1 < siblings.length) {
            return siblings[curIdx + 1];
          }
        }
      }
    }
    return null;
  }

  /* ==================== 章节主循环与保底重试 ==================== */
  let running = false;
  let lastIframeUrl = '';

  function clickByText(win, texts) {
    const nodes = win.document.querySelectorAll('button, a, div, span, li');
    for (const n of nodes) {
      const t = (n.textContent || '').trim();
      if (!t || t.length > 20) continue;
      for (const kw of texts) {
        if (t === kw || (t.includes(kw) && !n.querySelector('input'))) {
          try { n.click(); } catch (e) { /* ignore */ }
          return true;
        }
      }
    }
    return false;
  }

  // 切下一节:点击后自动检测并确认「当前章节还有任务点未完成，是否去完成？」弹窗中的「下一节」按钮
  async function topLevelQuiz() {
    if (!shuCourseAccess()) return;
    if ((await shuReviewGraded(window)) !== 'not_graded') return;
    const popupResult = shuPopupResult(document);
    if (popupResult) { await shuContinuePopup(popupResult, null); return; }
    if (document.querySelector('.font-cxsecret')) {
      await decodeFont(window);
    }
    const els = Array.from(document.querySelectorAll('.TiMu'));
    if (els.length) {
      log(`📝 检测到顶层测验(共 ${els.length} 题)`, 'ok');
      let okCount = 0;
      for (let i = 0; i < els.length; i++) {
        await randomSleep(CONFIG.answerIntervalMin, CONFIG.answerIntervalMax);
        const q = extractQuizQuestion(els[i]);
        if (!q) continue;
        const answers = await getAnswers(q);
        const ok = setQuizAnswer(answers, q, els[i], window);
        if (ok) okCount++;
        log(`第 ${i + 1}/${els.length} 题 ${ok ? '✓ 已作答' : '✗ 无答案'}`, ok ? 'ok' : 'warn');
      }
      log(`顶层测验作答完成(${okCount}/${els.length}),请留意提交按钮`, 'ok');
      return;
    }
    const container = heuristicFindQuiz(window);
    if (container) {
      const q = extractHeuristicQuestion(container);
      if (q && q.question) {
        log(`❓ 检测到顶层弹题: ${q.question.slice(0, 40)}...`, 'warn');
        const answers = await getAnswers(q);
        const ok = setHeuristicAnswer(answers, q, container);
        await shuFinishPopup(container, [window], ok);
      }
    }
  }

  // 执行单个任务点并附带「完成状态检测 + 保底重试一次 + 失败红字警告跳过」
  // 检查当前任务所属的章节卡片上下文是否仍然存活(未被人手切章或销毁)
  function isCardContextAlive(cardsWin, startUrl, node = null) {
    try {
      if (PAUSED || dailyLimitReached) return false;
      const topFrame = document.querySelector('#iframe');
      if (!topFrame || topFrame.contentWindow !== cardsWin) return false;
      if (!cardsWin || cardsWin.closed || !cardsWin.document) return false;
      if (startUrl && cardsWin.location.href !== startUrl) return false;
      if (node && !node.isConnected) return false;
      return true;
    } catch (e) {
      return false;
    }
  }

  // 执行单个任务点并附带「完成状态检测 + 保底重试一次 + 失败红字警告跳过」
  async function runSingleJobWithVerify(icon, cardsWin, startUrl) {
    if (!isCardContextAlive(cardsWin, startUrl, icon)) return;
    const parent = icon.parentElement;
    if (isTaskFinished(parent, null)) return;
    const iframe = parent ? parent.querySelector('iframe') : null;
    if (!iframe) { log('任务点无 iframe,跳过', 'warn'); return; }

    let info = {};
    try { info = JSON.parse(iframe.getAttribute('data') || '{}'); } catch (e) { /* ignore */ }
    const src = iframe.src || '';
    const taskName = info.name || info.title || src.slice(-36) || '未知任务点';

    const executeTaskOnce = async (isRetry) => {
      if (src.includes('/ananas/modules/video/index.html')) {
        if (!CONFIG.autoVideo) { log('视频任务已跳过(配置关闭)'); return 'skipped'; }
        await videoTask(iframe, cardsWin, parent, isRetry);
        return 'ran';
      } else if (src.includes('/ananas/modules/audio/index.html')) {
        if (!CONFIG.autoAudio) { log('音频任务已跳过(配置关闭)'); return 'skipped'; }
        await audioTask(iframe);
        return 'ran';
      } else if (src.includes('/ananas/modules/work/index.html')) {
        if (!CONFIG.autoWork) { log('测验任务已跳过(配置关闭)'); return 'skipped'; }
        const outcome = await workTask(iframe, cardsWin);
        return outcome === 'graded' || outcome === 'pending' ? 'skipped' : 'ran';
      } else if (src.includes('/ananas/modules/pdf/index.html')) {
        await pdfTask(iframe);
        return 'ran';
      } else if (src.includes('/ananas/modules/img/') || src.includes('/ananas/modules/image/') || src.includes('/ananas/modules/picture/') || /img.*index\.html/.test(src)) {
        await imageTask(iframe);
        return 'ran';
      } else {
        log('未知任务类型: ' + src, 'warn');
        return 'skipped';
      }
    };

    log(`开始任务点: ${taskName}`);
    try {
      const st = await executeTaskOnce(false);
      if (st === 'skipped') return;
    } catch (e) {
      if (!isCardContextAlive(cardsWin, startUrl, iframe)) return;
      log(`任务执行异常: ${e.message}`, 'err');
    }

    // 若在任务执行期间用户手动切换了章节或暂停,直接静默退出,不触发保底重试与报错
    if (!isCardContextAlive(cardsWin, startUrl, iframe)) {
      log(`ℹ 检测到章节已手动切换或暂停,中止旧任务「${taskName}」`, 'info');
      return;
    }

    // 等待 2.5 秒让学习通更新 DOM 任务点完成状态
    await sleep(2.5);
    if (!isCardContextAlive(cardsWin, startUrl, iframe)) return;
    if (isTaskFinished(parent, iframe)) {
      log(`✓ 任务点已完成确认: ${taskName}`, 'ok');
      return;
    }

    // 第一次未完成 → 启动保底策略重试一次(视频强制关闭进度条拖动,从头按倍速完整播完)
    log(`⚠ 任务点「${taskName}」尚未标记完成,启动保底策略重新尝试一次...`, 'warn');
    try {
      await executeTaskOnce(true);
    } catch (e) {
      if (!isCardContextAlive(cardsWin, startUrl, iframe)) return;
      log(`保底重试异常: ${e.message}`, 'err');
    }

    await sleep(2.5);
    if (!isCardContextAlive(cardsWin, startUrl, iframe)) return;
    if (isTaskFinished(parent, iframe)) {
      log(`✓ 保底重试成功,任务点已完成: ${taskName}`, 'ok');
    } else {
      setStatus('工作中(有未完成警告)', true);
      log(`❌ [未完成警告] 任务点「${taskName}」保底重试后仍未完成!请人工检查,已跳过并继续运行`, 'err');
    }
  }

  // 扫描并执行当前激活卡片标签页内的所有任务点
  async function newChapterLoop(cardsWin, startUrl = '') {
    log('🧭 检测到无传统任务点图标,尝试新版卡片或问卷/文本页适配...', 'info');
    const limitHit = () => {
      try {
        const txt = String(document.body ? document.body.textContent : '') + ' ' + String(cardsWin.document.body ? cardsWin.document.body.textContent : '');
        return txt.includes('今日视频任务点完成数已达上限');
      } catch (e) { return false; }
    };
    if (limitHit()) {
      log('⏹ 平台提示:今日视频任务点已达上限,跳过视频任务(明天恢复),只处理学习检测', 'warn');
    }

    await topLevelQuiz();
    if (!isCardContextAlive(cardsWin, startUrl)) return;

    // 1) 检查是否有新版「学习检测 / 学习测验」标签
    if (CONFIG.autoWork) {
      const tabClicked = clickByText(cardsWin, ['学习检测', '学习测验']);
      if (tabClicked) {
        await sleep(2);
        let workFrame = null;
        for (let i = 0; i < 15 && !workFrame; i++) {
          if (!isCardContextAlive(cardsWin, startUrl)) return;
          const fs = Array.from(cardsWin.document.querySelectorAll('iframe'));
          workFrame = fs.find((f) => /\/ananas\/modules\/work\//.test(String(f.src || ''))) || null;
          if (!workFrame) await sleep(1);
        }
        if (workFrame) {
          await workTask(workFrame, cardsWin);
          log('✓ 学习检测处理结束', 'ok');
        } else {
          await topLevelQuiz();
        }
      }
    }

    // 2) 检查是否存在视频/图片/文档模块 iframe(最多等待 3 秒,避免在问卷/纯文本页空等 20 秒)
    let allFrames = [];
    for (let i = 0; i < 3; i++) {
      if (!isCardContextAlive(cardsWin, startUrl)) return;
      try { allFrames = Array.from(cardsWin.document.querySelectorAll('iframe')); } catch (e) { allFrames = []; }
      if (allFrames.length > 0) break;
      await sleep(1);
    }

    if (!allFrames.length) {
      log('ℹ 当前小节无内嵌任务模块(如评估问卷/导读页),直接跳过', 'ok');
      return;
    }

    // 3) 视频模块处理
    if (!limitHit() && CONFIG.autoVideo) {
      const videoFrame = allFrames.find((f) => /\/ananas\/modules\/video\//.test(String(f.src || '')));
      if (videoFrame) {
        await videoTask(videoFrame, cardsWin, videoFrame.parentElement, false);
        if (!isCardContextAlive(cardsWin, startUrl, videoFrame)) return;
        await sleep(2.5);
        if (!isTaskFinished(videoFrame.parentElement, videoFrame)) {
          log('⚠ 视频任务点尚未标记完成,启动保底策略完整重播一次...', 'warn');
          await videoTask(videoFrame, cardsWin, videoFrame.parentElement, true);
          if (!isCardContextAlive(cardsWin, startUrl, videoFrame)) return;
          await sleep(2.5);
          if (!isTaskFinished(videoFrame.parentElement, videoFrame)) {
            setStatus('工作中(有未完成警告)', true);
            log('❌ [未完成警告] 当前小节视频任务点重试后仍未完成!已跳过并继续运行', 'err');
          }
        }
      }
    }

    // 4) 图片与 PDF 模块处理
    const imgFrame = allFrames.find((f) => /\/ananas\/modules\/(img|image|picture)\//.test(String(f.src || '')));
    if (imgFrame && isCardContextAlive(cardsWin, startUrl)) await imageTask(imgFrame);

    const pdfFrame = allFrames.find((f) => /\/ananas\/modules\/pdf\//.test(String(f.src || '')));
    if (pdfFrame && isCardContextAlive(cardsWin, startUrl)) await pdfTask(pdfFrame);
  }

  // 扫描并执行当前激活卡片标签页内的所有任务点
  async function processCurrentCardTab() {
    await waitElementLoaded(window, '#iframe', 30000);
    const cardsIframe = document.querySelector('#iframe');
    await waitIframeLoaded(cardsIframe);
    let cardsWin = null;
    let startUrl = '';
    try {
      cardsWin = cardsIframe.contentWindow;
      startUrl = cardsWin.location.href;
    } catch (e) {
      log('章节 iframe 无法访问(跨域),请确认页面域名与脚本匹配', 'err');
      return null;
    }
    try { if (typeof window.scroll2Job === 'function') window.scroll2Job(); } catch (e) { /* ignore */ }
    const icons = cardsWin.document.querySelectorAll('.ans-job-icon');
    if (!icons.length) {
      log('当前卡片未找到传统任务点图标,尝试新版知识卡片模式处理...', 'info');
      await newChapterLoop(cardsWin, startUrl);
      return cardsWin;
    }
    for (const icon of Array.from(icons)) {
      if (!isCardContextAlive(cardsWin, startUrl, icon)) {
        return cardsWin;
      }
      await runSingleJobWithVerify(icon, cardsWin, startUrl);
      await sleep(0.5);
    }
    if (isCardContextAlive(cardsWin, startUrl)) {
      log(`当前卡片扫描结束(共 ${icons.length} 个任务点)`, 'ok');
    }
    return cardsWin;
  }

  // 完整章节循环:自动遍历同小节内多个顶部标签页(如「1 内容」「2 作业」),全部完成后再切下一节
  async function chapterLoop() {
    let tabGuard = 0;
    let lastCardsWin = null;
    while (tabGuard < 10) {
      tabGuard++;
      if (PAUSED || dailyLimitReached) return false;
      lastCardsWin = await processCurrentCardTab();
      if (PAUSED || dailyLimitReached) return false;

      // 记录当前已处理完的卡片 URL
      try {
        const curF = document.querySelector('#iframe');
        if (curF && curF.contentWindow) lastIframeUrl = curF.contentWindow.location.href;
      } catch (e) { /* ignore */ }

      // 检查同一小节顶部是否还有下一个未遍历的标签页(如「2 作业」)
      const nextSubTab = findNextSubTab(lastCardsWin);
      if (nextSubTab) {
        const tabTitle = (nextSubTab.textContent || '').trim() || `第 ${tabGuard + 1} 标签页`;
        log(`→ 切换同小节顶部标签页: 「${tabTitle}」`, 'ok');
        try { nextSubTab.click(); } catch (e) { /* ignore */ }
        await sleep(3);
        continue;
      }
      break;
    }

    if (CONFIG.autoJump && !PAUSED && !dailyLimitReached) {
      await sleep(0.5);
      if (await clickNextSection(lastCardsWin)) {
        log('→ 本小节全部标签页已处理完毕,切换到下一章/下一节', 'ok');
        return true;
      } else {
        log('本次未能确认切节，保留当前章节；详见上一条目录/切节日志。', 'warn');
      }
    }
    return false;
  }

  function startWatch() {
    initPanel();
    enableBackgroundPlay(window);
    log('挂机引擎已启动,开始扫描任务点...', 'ok');
    setInterval(async () => {
      try {
        if (!shuCourseAccess() || PAUSED || running) return;
        const f = document.querySelector('#iframe');
        if (!f || !f.contentWindow) return;
        let url = '';
        try { url = f.contentWindow.location.href; } catch (e) { return; }
        if (!url || url === 'about:blank') return;
        if (url !== lastIframeUrl) {
          lastIframeUrl = url;
          running = true;
          setStatus('工作中');
          let jumpedToNext = false;
          try {
            jumpedToNext = await chapterLoop();
          } catch (e) {
            log('主循环异常: ' + e.message, 'err');
          }
          if (jumpedToNext) {
            await sleep(2);
            lastIframeUrl = '';
          }
          running = false;
          if (!PAUSED && !jumpedToNext) setStatus('待机');
        }
      } catch (e) { /* ignore */ }
    }, 2500);
  }

  // Course compatibility: scoped bilingual controls and observable transitions.
  const SHU_CONTROL = 'button,a,input[type="button"],input[type="submit"],[role="button"],.btn,.jb_btn,span,div';
  const SHU_SUBMIT = /^(提交|交卷|确认提交|submit|submit answers?|hand in)$/i;
  const SHU_CONFIRM = /^(提交|确定|确认|确认提交|submit|confirm|ok|yes|submit answers?)$/i;
  const SHU_CANCEL = /^(取消|cancel|no)$/i;
  const SHU_UNANSWERED = /未做完|未完成|未答|未作答|漏答|unanswered|not\s+(?:yet\s+)?(?:answered|completed|finished)|incomplete|haven['’]?t\s+answered/i;
  const SHU_PROMPT = /确认提交|确定提交|是否提交|提交[？?]|submit\s*[?？]|(?:confirm|sure|want|wish).*\b(?:submit|hand in)\b/i;

  function shuLabel(el) {
    return String(el.value || el.textContent || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim();
  }

  function shuControls(root, pattern) {
    const nodes = Array.from(root.querySelectorAll(SHU_CONTROL)).filter(el =>
      isVisible(el) && !el.closest(':disabled,[aria-disabled="true"]') &&
      !el.closest('#cx-panel,#cxCfgPanel') && pattern.test(shuLabel(el)));
    // Pick the innermost matching control, so a wrapper and its button are never clicked twice.
    return nodes.filter(el => !nodes.some(other => other !== el && el.contains(other)));
  }

  function shuDocuments(wins) {
    const docs = new Set();
    for (const w of wins) { try { if (w && w.document) docs.add(w.document); } catch (e) {} }
    return [...docs];
  }

  function shuSubmitDialogs(wins) {
    const matches = [];
    for (const doc of shuDocuments(wins)) {
      for (const el of doc.querySelectorAll('[role="dialog"],.popDiv,.maskDiv,.el-dialog,.layui-layer,section,div')) {
        if (!isVisible(el) || el.closest('#cx-panel,#cxCfgPanel')) continue;
        const text = String(el.textContent || '').replace(/\s+/g, ' ').trim();
        if (text.length > 600 || !(SHU_PROMPT.test(text) || SHU_UNANSWERED.test(text))) continue;
        const confirm = shuControls(el, SHU_CONFIRM), cancel = shuControls(el, SHU_CANCEL);
        // Generic divs must contain a Cancel control: do not mistake the quiz body for a dialog.
        if (confirm.length === 1 && (cancel.length || el.matches('[role="dialog"],.popDiv,.el-dialog,.layui-layer')))
          matches.push({el, text, confirm: confirm[0], cancel: cancel[0]});
      }
    }
    return matches.filter(m => !matches.some(n => n !== m && m.el.contains(n.el)));
  }

  function shuPause(message) {
    PAUSED = true;
    setStatus('已暂停', true);
    log(message, 'err');
  }

  async function handleSubmitConfirmModal(wins, workWin) {
    // Poll for delayed dialogs in the quiz iframe, its parents, and the top page.
    for (let i = 0; i < 24; i++) {
      if (PAUSED || !shuCourseAccess(wins)) return 'blocked';
      const gradeNotice = await shuDismissGradeNotice(wins);
      if (gradeNotice === 'dismissed') return 'retry_notice';
      if (gradeNotice === 'blocked') return 'blocked';
      const dialogs = shuSubmitDialogs(wins);
      const unfinished = dialogs.find(m => SHU_UNANSWERED.test(m.text));
      if (unfinished) {
        if (unfinished.cancel) unfinished.cancel.click();
        log('检测到未答完提示，已取消交卷。', 'warn');
        return 'aborted_unfinished';
      }
      if (dialogs.length > 1) return 'blocked';
      if (dialogs.length === 1) {
        const {el, confirm} = dialogs[0];
        confirm.click();
        for (let j = 0; j < 24; j++) {
          await sleep(0.25);
          const noticeAfterSubmit = await shuDismissGradeNotice(wins);
          if (noticeAfterSubmit === 'dismissed') return 'retry_notice';
          if (noticeAfterSubmit === 'blocked') return 'blocked';
          if (!el.isConnected || !isVisible(el)) return 'confirmed';
          if (SHU_UNANSWERED.test(el.textContent || '')) return 'aborted_unfinished';
        }
        return 'blocked';
      }
      await sleep(0.25);
    }
    // No opaque submitCheckTimes() fallback: absence of a dialog is not proof of success.
    return 'no_dialog';
  }

  function shuPopupScope(container) {
    let scope = container;
    while (scope && scope.tagName !== 'HTML') {
      const buttons = shuControls(scope, SHU_SUBMIT);
      if (buttons.length === 1) return {scope, button: buttons[0]};
      if (buttons.length > 1) return null;
      // A video frame's body is a valid boundary, but do not climb into unrelated windows.
      scope = scope.parentElement;
    }
    return null;
  }

  function shuChapterId(el) {
    for (const attr of ['data-chapterid','data-chapter-id','chapterid','data-knowledgeid','data-knowledge-id','knowledgeid']) {
      const value = el.getAttribute(attr); if (value && /^\d+$/.test(value)) return value;
    }
    const id = (el.id || '').match(/^(?:cur|knowledge|chapter)[_-]?(\d+)$/i);
    if (id) return id[1];
    try {
      const href = el.getAttribute('href');
      if (href && !/^javascript:/i.test(href)) {
        const url = new URL(href, el.ownerDocument.URL);
        if (url.origin !== location.origin || !/studentstudy/.test(url.pathname)) return '';
        return url.searchParams.get('chapterId') || url.searchParams.get('chapterid') || '';
      }
    } catch (e) {}
    return '';
  }

  function shuChapterEntries() {
    const rootSelectors = '#coursetree,#chapterList,.chapter-list,.catalog-list,.posCatalog_list,.posCatalog,.catalog,[role="tree"]';
    const roots = Array.from(document.querySelectorAll(rootSelectors));
    // Older course trees expose cur<chapterId>/getTeacherAjax without a named tree root.
    const candidates = new Set(document.querySelectorAll('[id^="cur"],[id^="knowledge"],[data-chapterid],[data-chapter-id],a[href*="chapterId="],a[href*="chapterid="],[onclick*="getTeacherAjax"],[onclick*="getStudentAjax"]'));
    for (const root of roots) for (const el of root.querySelectorAll('a,li,div,span,[role="treeitem"]')) candidates.add(el);
    const entries = [];
    for (const el of candidates) {
      if (!isVisible(el) || el.closest('#cx-panel,#cxCfgPanel') || el.getAttribute('aria-disabled') === 'true') continue;
      const title = String(el.getAttribute('title') || el.textContent || '').trim();
      if (!title || title.length > 180) continue;
      let id = shuChapterId(el);
      const action = el.matches('a[href],[onclick],[role="treeitem"]') ? el : el.querySelector('a[href],[onclick],[role="treeitem"]');
      if (!action) continue;
      if (!id) id = shuChapterId(action);
      // Entries without an ID must be numbered clickable leaves inside a recognized chapter tree.
      if (!id && (!roots.some(r => r.contains(el)) || !/^\d+(?:\.\d+)+\s*\S/.test(title))) continue;
      if (action.disabled || action.getAttribute('aria-disabled') === 'true' || /(^|\s)(disabled|locked)(\s|$)/i.test(action.className || '')) continue;
      entries.push({el, action, id, title});
    }
    entries.sort((a,b) => a.el === b.el ? 0 : a.el.compareDocumentPosition(b.el) & 4 ? -1 : 1);
    return entries.filter((e,i) => !entries.some((other,j) => j < i && (other.action === e.action || (e.id && other.id === e.id))));
  }

  function shuEntryActive(e) {
    // Restrict ancestor inspection to a row, never an entire selected tree/group.
    const nodes = [e.el, e.action];
    const row = e.el.closest('.posCatalog_li,li,[role="treeitem"]'); if (row) nodes.push(row);
    return nodes.some(n => n.getAttribute('aria-current') === 'page' || n.getAttribute('aria-selected') === 'true' ||
      /(^|\s)(active|cur|current|selected|on|posCatalog_active|posCatalog_select)(\s|$)/i.test(n.className || '') ||
      !!n.querySelector('.posCatalog_active,.posCatalog_select,[aria-current="page"]'));
  }

  function shuCurrentEntry(entries) {
    const p = new URL(location.href).searchParams;
    const id = p.get('chapterId') || p.get('chapterid');
    // SPA navigation can leave the address bar stale; an unambiguous selected row wins.
    const active = entries.filter(shuEntryActive);
    if (active.length === 1) return active[0];
    return entries.find(e => id && e.id === id) || null;
  }

  function shuNextDirectoryEntry() {
    const entries = shuChapterEntries();
    const current = shuCurrentEntry(entries);
    return current ? entries[entries.indexOf(current) + 1] || null : null;
  }

  function shuNavigationStamp() {
    let frameURL = '';
    try { frameURL = document.querySelector('#iframe')?.contentWindow?.location.href || ''; } catch (e) {}
    const entry = shuCurrentEntry(shuChapterEntries());
    return [location.href, frameURL, entry ? (entry.id || entry.title) : ''].join('|');
  }

  function shuSectionDocuments(cardsWin) {
    let frameWin = null;
    try { frameWin = document.querySelector('#iframe')?.contentWindow; } catch (e) {}
    // Only the chapter shell and its cards frame; quiz pagination lives in deeper frames.
    return shuDocuments([window, cardsWin, frameWin]).filter(doc => {
      try {
        for (let frame = doc.defaultView.frameElement; frame; frame = frame.ownerDocument.defaultView.frameElement)
          if (!isVisible(frame)) return false;
        return true;
      } catch (e) { return false; }
    });
  }

  function shuIsSectionControl(el) {
    return !el.closest('.TiMu,.questionLi,.topic-item,.ans-videoquiz,.ans-topic,[role="dialog"],.el-dialog,.layui-layer,.pagination,[role="navigation"][aria-label*="pagination" i]');
  }

  function shuPairedSectionNext(el) {
    if (!shuIsSectionControl(el)) return false;
    // Bare "Next" is accepted only beside Previous/上一节, outside question controls.
    // Check a local navigation group, not a Previous elsewhere in the entire page.
    for (let group = el.parentElement; group && group !== el.ownerDocument.body; group = group.parentElement) {
      if (group.querySelector('.TiMu,.questionLi,.topic-item,input[type="radio"],input[type="checkbox"],textarea')) return false;
      if (shuLabel(group).length > 180) return false;
      const previous = shuControls(group, /^(previous|prev|上一节|上一章|上一页)$/i).filter(shuIsSectionControl);
      const next = shuControls(group, /^next$/i).filter(shuIsSectionControl);
      if (previous.length === 1 && next.length === 1 && next[0] === el) return true;
    }
    return false;
  }

  function shuFindSectionNext(cardsWin) {
    for (const doc of shuSectionDocuments(cardsWin)) {
      const explicit = Array.from(doc.querySelectorAll('.nextChapter')).filter(el =>
        isVisible(el) && !el.closest(':disabled,[aria-disabled="true"]') && shuIsSectionControl(el));
      if (explicit.length === 1) return explicit[0];
      const named = shuControls(doc, /^(下一节|下一章|next chapter|next section)$/i).filter(shuIsSectionControl);
      if (named.length === 1) return named[0];
      const plain = shuControls(doc, /^next$/i).filter(shuPairedSectionNext);
      if (plain.length === 1) return plain[0];
    }
    return null;
  }

  async function clickNextSection(cardsWin = null) {
    if (!shuCourseAccess([window,cardsWin])) return false;
    const wins = [window, cardsWin];
    if (shuSubmitDialogs(wins).length) { shuPause('交卷确认框尚未处理，暂不切换章节。'); return false; }
    const before = shuNavigationStamp();
    const nextEntry = shuNextDirectoryEntry();
    const nextButton = shuFindSectionNext(cardsWin);
    const targets = [nextButton, nextEntry?.action].filter((e,i,a) => e && a.indexOf(e) === i);
    if (!targets.length) { log('未找到可确认的下一节：目录已到末尾、未加载或当前章节无法定位。', 'warn'); return false; }
    for (const target of targets) {
      if (PAUSED || !target.isConnected) return false;
      if (target === nextEntry?.action) log('通过章节目录切换到：' + nextEntry.title, 'info');
      else log('通过章节导航按钮切换：' + shuLabel(target) + (target.ownerDocument === document ? '（主页面）' : '（章节 iframe）'), 'info');
      target.scrollIntoView({block:'nearest'});
      target.click();
      for (let i = 0; i < 32; i++) {
        await sleep(0.25);
        if (shuNavigationStamp() !== before) return true;
        for (const doc of shuDocuments(wins)) {
          const dialogs = Array.from(doc.querySelectorAll('[role="dialog"],.popDiv,.el-dialog,.layui-layer,div')).filter(el => {
            const text = el.textContent || '';
            return isVisible(el) && text.length < 400 && /还有任务点未完成|是否去完成|未完成任务点|unfinished task|incomplete task/i.test(text);
          });
          for (const dlg of dialogs) {
            const next = shuControls(dlg, /^(下一节|下一章|next section|next chapter|next)$/i);
            if (next.length === 1 && !next[0].__cxNavClicked) { next[0].__cxNavClicked = true; next[0].click(); }
          }
        }
      }
    }
    log('已点击切节入口，但未观察到章节变化；停止连续点击。', 'warn');
    return false;
  }

  const SHU_CONTINUE = /^(继续|继续学习|继续播放|continuing|continue|continue learning|continue watching|resume)$/i;

  function shuPopupOptions(el) {
    const controls = Array.from(el.querySelectorAll('input[type="radio"],input[type="checkbox"]'));
    if (controls.length) return controls.map(control => {
      const node = control.closest('li,.option,[role="option"],label') || control.labels?.[0] || control.parentElement;
      return {control,node,text:clean(node.textContent || '')};
    });
    return Array.from(el.querySelectorAll('li,[role="radio"],[role="checkbox"]'))
      .filter(node => isVisible(node) && !node.querySelector('li,[role="radio"],[role="checkbox"]'))
      .map(node => ({control:null,node,text:clean(node.textContent || '')}));
  }

  function shuPopupType(el, rows, fallback = '0') {
    if (rows.some(r => r.control?.type === 'checkbox' || r.node.getAttribute('role') === 'checkbox')) return '1';
    const norm = t => t.replace(/^[A-H][、.．:)\s]+/i, '').trim();
    if (rows.length === 2 && rows.every(r => /^(正确|对|√|true|错误|错|×|false)$/i.test(norm(r.text)))) return '3';
    return fallback;
  }

  function extractHeuristicQuestion(el) {
    try {
      const rows = shuPopupOptions(el);
      if (rows.length < 2 || rows.length > 8 || rows.some(r => !r.text)) return null;
      let text = String(el.textContent || '');
      for (const r of rows) text = text.split(r.node.textContent || '').join('');
      text = clean(text).replace(/Total\s+\d+\s+questions\s*,?\s*correctly answered\s+\d+\s+questions/ig, '')
        .replace(/^(?:Multiple choice question|Single choice question|True or false)\s*/i, '').trim();
      if (!text) return null;
      return {question:text.slice(0,2000),options:rows.map(r=>r.text),type:shuPopupType(el,rows)};
    } catch (e) { return null; }
  }

  function shuPopupQuestion(el) {
    const q = extractQuizQuestion(el) || extractHeuristicQuestion(el);
    if (!q) return null;
    const rows = shuPopupOptions(el);
    q.type = shuPopupType(el,rows,q.type);
    if (rows.length) q.options = rows.map(r=>r.text);
    return q;
  }

  function setHeuristicAnswer(answerArr, q, el) {
    const rows = shuPopupOptions(el);
    if (!rows.length || rows.length !== q.options.length) return false;
    let indices;
    if (String(q.type) === '3') {
      const answer = String(answerArr[0] || '').trim();
      const truth = /^(正确|对|√|true|t|是)$/i.test(answer);
      if (!truth && !/^(错误|错|×|false|f|否)$/i.test(answer)) return false;
      indices = rows.map((r,i)=>({i,value:classifyBoolOption(r.node,i,rows.length)}))
        .filter(r=>r.value===(truth?'true':'false')).map(r=>r.i);
    } else indices = matchAnswer(answerArr,q.options);
    indices = [...new Set(indices)];
    if (!indices.length || (String(q.type)!=='1' && indices.length!==1)) return false;
    if (CONFIG.deliberateErrorRate > 0 && Math.random() < CONFIG.deliberateErrorRate) {
      const wrong = rows.map((_,i)=>i).filter(i=>!indices.includes(i));
      if (wrong.length) { indices=[wrong[Math.floor(Math.random()*wrong.length)]]; log('按配置概率选择错误选项', 'info'); }
    }
    const selected = r => r.control ? r.control.checked : isNodeSelected(r.node);
    // Checkboxes are toggles: do not click an already selected answer a second time.
    for (let i=0;i<rows.length;i++) {
      const r=rows[i], want=indices.includes(i);
      if (selected(r)===want) continue;
      if (r.control?.type==='radio' && !want) continue;
      if (r.control) r.control.click(); else clickOptionNode(r.node);
    }
    return rows.every((r,i)=>selected(r)===indices.includes(i));
  }

  function shuPopupKey(el) {
    const q = shuPopupQuestion(el);
    return q ? JSON.stringify([q.type,q.question,q.options]) : '';
  }

  function wasHandledRecently(el) {
    return !!el.__cxHandledAt && Date.now()-el.__cxHandledAt<60000 && el.__cxHandledKey===shuPopupKey(el);
  }

  function shuPopupResult(root) {
    const buttons=shuControls(root,SHU_CONTINUE);
    for (const button of buttons) {
      for (let scope=button.parentElement;scope && scope.tagName!=='HTML';scope=scope.parentElement) {
        const text=String(scope.textContent||'');
        const evidence=/Looking back|回看|正确答案|参考答案|(?:^|[\s:：])Answer\s*[:：]|What a pity|Keep up the good work/i.test(text);
        if (evidence && shuControls(scope,SHU_CONTINUE).length===1 && !shuControls(scope,SHU_SUBMIT).length) {
          // Result actions must belong to a video quiz with answer controls, not a generic page footer.
          if (scope.querySelector('input[type="radio"],input[type="checkbox"],[role="radio"],[role="checkbox"]'))
            return {scope,button};
        }
        if (scope===root) break;
      }
    }
    return null;
  }

  async function shuContinuePopup(result,player) {
    if (!shuCourseAccess([window,result.scope.ownerDocument.defaultView])) return false;
    const {scope,button}=result;
    log('检测到视频弹题结果页，点击「'+shuLabel(button)+'」继续。','info');
    button.click();
    for (let i=0;i<32;i++) {
      await sleep(0.25);
      if (!button.isConnected || !isVisible(button)) {
        log('✓ 视频弹题结果页已退出','ok');
        if (!scope.isConnected || !isVisible(scope)) {
          try { if(player)player.play(); } catch(e) {}
        }
        return true;
      }
    }
    shuPause('已点击 Continuing/继续，但结果页没有退出；已暂停，避免重复点击。');
    return false;
  }

  async function tryPopupQuiz(wins,player) {
    if (PAUSED || !shuCourseAccess(wins)) return false;
    // Process a result before scanning questions or consulting the recent-answer cache.
    for (const doc of shuDocuments(wins)) {
      const result=shuPopupResult(doc);
      if (result) return await shuContinuePopup(result,player);
    }
    for (const doc of shuDocuments(wins)) {
      let container=null;
      for (const sel of QUIZ_SELECTORS) {
        container=Array.from(doc.querySelectorAll(sel)).find(el=>isVisible(el)&&!wasHandledRecently(el));
        if(container)break;
      }
      if(!container)container=heuristicFindQuiz(doc.defaultView);
      if(!container||wasHandledRecently(container))continue;
      const q=shuPopupQuestion(container);
      if(!q)continue;
      const key=shuPopupKey(container);
      container.__cxHandledAt=Date.now();container.__cxHandledKey=key;
      log('检测到视频弹题（'+(q.type==='1'?'多选':q.type==='3'?'判断':'单选')+'）：'+q.question.slice(0,60),'info');
      const answers=await getAnswers(q);
      if(PAUSED||!container.isConnected||!isVisible(container)||shuPopupKey(container)!==key)return false;
      const ok=setHeuristicAnswer(answers,q,container);
      recordQuestion(q,answers);
      return await shuFinishPopup(container,wins,ok,player);
    }
    return false;
  }

  async function shuFinishPopup(container,wins,ok,player=null) {
    if (!shuCourseAccess(wins)) return false;
    const existing=shuPopupResult(container.ownerDocument);
    if(existing)return await shuContinuePopup(existing,player);
    if(!ok){shuPause('弹题答案未能完整选中，停止提交。');return false;}
    const inputs=Array.from(container.querySelectorAll('input[type="radio"],input[type="checkbox"]'));
    if(inputs.length&&!inputs.some(n=>n.checked)){shuPause('弹题选项未实际选中，停止提交。');return false;}
    const entry=shuPopupScope(container);
    if(!entry){shuPause('找不到当前弹题唯一的 Submit/提交入口，已暂停。');return false;}
    entry.button.click();
    for(let i=0;i<40;i++){
      await sleep(0.25);
      // The result can replace the question node; inspect the live document first.
      const result=shuPopupResult(entry.scope.ownerDocument);
      if(result)return await shuContinuePopup(result,player);
      if(!entry.scope.isConnected||!isVisible(entry.scope)){
        log('✓ 视频弹题已提交，答题层已关闭','ok');
        try{if(player)player.play();}catch(e){}
        return true;
      }
      if(shuSubmitDialogs(wins).length){
        const outcome=await handleSubmitConfirmModal(wins,container.ownerDocument.defaultView);
        if(outcome!=='confirmed')break;
      }
      // Do not treat changed text or a hidden Submit button alone as completion.
    }
    shuPause('已点击弹题 Submit，但未观察到答题层关闭或可继续的结果页；已暂停。');
    return false;
  }

  let shuCourseDenied = false;
  const shuReviewLedger = new Map();
  const shuAnswerMemo = new Map();
  const shuWorkPending = new WeakSet();
  const SHU_RETRY_LIMIT = 5;

  function shuCourseAccess(wins=[window]) {
    if(!shuSiteAllowed())return false;
    if(shuCourseDenied)return false;
    const queue=shuDocuments(wins),seen=new Set();
    while(queue.length&&seen.size<100){
      const doc=queue.shift();if(seen.has(doc))continue;seen.add(doc);
      const title=String(doc.title||'').trim(), body=String(doc.body?.innerText||'').trim();
      const errorTitle=/^(?:error\s*[:：-]?\s*)?403(?:\s*[-:：]?\s*(?:forbidden|access denied))?$/i;
      const heading=Array.from(doc.querySelectorAll('h1,h2')).some(n=>isVisible(n)&&errorTitle.test(n.textContent.trim()));
      if(errorTitle.test(title)||heading||(/^(?:403\s*[-:：]?\s*(?:forbidden|access denied))\b/i.test(body)&&body.length<1500)){
        shuCourseDenied=true;shuPause('学习通页面显示 403，已停止请求和点击。本次页面会话不再自动重试；请先确认网站恢复访问。');return false;
      }
      for(const frame of doc.querySelectorAll('iframe')){try{if(frame.contentDocument)queue.push(frame.contentDocument);}catch(e){}}
    }
    return true;
  }

  function shuQuestionKey(q){return JSON.stringify([String(q.type),clean(q.question),q.options||[]]);}

  async function getAnswers(q){
    if(!shuCourseAccess()||PAUSED)return [];
    const key=shuQuestionKey(q);
    if(shuAnswerMemo.has(key))return (await shuAnswerMemo.get(key)).slice();
    const request=getAnswersUncached(q);shuAnswerMemo.set(key,request);
    try{
      const answers=await request;
      if(!answers.length)shuAnswerMemo.delete(key);
      if(shuAnswerMemo.size>200)shuAnswerMemo.delete(shuAnswerMemo.keys().next().value);
      return answers.slice();
    }catch(e){shuAnswerMemo.delete(key);throw e;}
  }

  function shuFeedback(el){
    const text=String(el.textContent||'');
    if(!/(?:My\s*Answer|我的答案)\s*[:：]/i.test(text))return null;
    const marker=pattern=>Array.from(el.querySelectorAll('[class],[title],[aria-label],img')).some(n=>{
      if(!isVisible(n))return false;
      return pattern.test([n.getAttribute('class'),n.getAttribute('title'),n.getAttribute('aria-label'),n.getAttribute('alt')].filter(Boolean).join(' '));
    });
    const wrong=marker(/(?:^|[\s_-])(?:cuo|wrong|incorrect|error)(?:$|[\s_-])|回答错误|答案错误|答错/i);
    const right=marker(/(?:^|[\s_-])(?:dui|right|correct)(?:$|[\s_-])|回答正确|答案正确|答对/i);
    const letters=shuFeedbackLetters(el,text);
    return {state:wrong&&!right?'wrong':right&&!wrong?'right':'unknown',letters};
  }

  function shuGradeStem(text) {
    return clean(text||'').replace(/^\s*\d+\s*[.、．]?\s*/,'')
      .replace(/^(?:【[^】]*】|\[(?:Single[_ ]Choice|Multiple[_ ]Choice|True[_ ]or[_ ]False|判断题|单选题|多选题)\])\s*/i,'')
      .replace(/\s+/g,'').trim();
  }

  function shuGradeOptions(options) {
    return (options||[]).map(t=>clean(t).replace(/^[A-H]\s*[.、．:：)]\s*/i,'').replace(/\s+/g,''));
  }

  function shuGradeIdentity(el,q) {
    const questionId=el.getAttribute('data-questionid')||el.getAttribute('data-question-id')||el.getAttribute('questionid')||'';
    const id=questionId||el.id||'';
    const title=el.querySelector('.Zy_TItle,.fontLabel,.mark_name,.question-title,.question_title,.stem');
    // Use rendered text for result matching: innerHTML can change entities/line breaks.
    const rendered=value=>{
      const node=el.ownerDocument.createElement('template');node.innerHTML=value||'';
      // Keep image/formula identity and avoid activating resources while decoding HTML.
      for(const image of node.content.querySelectorAll('img'))image.replaceWith('[img:'+image.getAttribute('src')+':'+(image.getAttribute('alt')||'')+']');
      for(const math of node.content.querySelectorAll('sub,sup'))math.replaceWith('['+math.tagName+':'+math.textContent+']');
      for(const br of node.content.querySelectorAll('br'))br.replaceWith(' ');
      return node.content.textContent||'';
    };
    return {id,questionId,stem:shuGradeStem(rendered(q?.question)||title?.textContent||''),options:shuGradeOptions((q?.options||[]).map(rendered))};
  }

  function shuGradedItems(win){
    const doc=shuReadableDocument(win);if(!doc)return [];
    let els=Array.from(doc.querySelectorAll('.TiMu'));
    if(!els.length)els=Array.from(doc.querySelectorAll('.questionLi'));
    return els.filter(isVisible).map(el=>{
      // Read-only results need not retain the form's hidden answertype or option controls.
      const q=extractQuizQuestion(el)||extractWorkQuestion(el);
      if(q && q.options.length===2 && q.options.map(shuBoolValue).includes(true) && q.options.map(shuBoolValue).includes(false))q.type='3';
      return {el,q,identity:shuGradeIdentity(el,q),feedback:shuFeedback(el)};
    });
  }

  function shuMatchGradedItem(before,items) {
    const prior=before.identity||shuGradeIdentity(before.el,before.q);
    const matches=items.filter(item=>{
      const current=item.identity||shuGradeIdentity(item.el,item.q);
      const sameId=prior.id&&current.id&&prior.id===current.id;
      const sameStem=prior.stem&&current.stem&&prior.stem===current.stem;
      if(!sameId&&!sameStem)return false;
      if(prior.questionId&&current.questionId&&prior.questionId!==current.questionId)return false;
      // DOM row IDs can change on a result-page rerender. Require complete content
      // agreement to fall back from different row IDs; never use position alone.
      if(prior.id&&current.id&&prior.id!==current.id&&
        !(sameStem&&prior.options.length&&current.options.length))return false;
      if(sameId&&prior.stem&&current.stem&&!sameStem)return false;
      // Ignore presentation-only A./A、 prefixes, but never accept a changed option order.
      if(prior.options.length&&current.options.length&&JSON.stringify(prior.options)!==JSON.stringify(current.options))return false;
      return true;
    });
    return matches.length===1?matches[0]:null;
  }

  function shuFreshGradeMatches(before,after,changes,priorGrade) {
    if(after.length!==before.length||!after.length||JSON.stringify(after.map(x=>x.feedback))===priorGrade)return false;
    if(after.some(x=>!x.feedback||x.feedback.state==='unknown'||!x.feedback.letters))return false;
    const paired=before.map(item=>shuMatchGradedItem(item,after));
    if(paired.some(x=>!x)||new Set(paired).size!==before.length)return false;
    return changes.every(change=>{
      const current=shuMatchGradedItem(change,after);
      return current&&current.feedback.letters===change.candidate.letters;
    });
  }

  function shuQuizTaskComplete(win) {
    // Only a task wrapper containing this quiz, never another completed video/task.
    try {
      for(let frame=win.frameElement;frame;frame=frame.ownerDocument.defaultView.frameElement){
        for(let row=frame.parentElement;row&&row!==frame.ownerDocument.body;row=row.parentElement){
          const icons=row.querySelectorAll('.ans-job-icon');
          if(!icons.length)continue;
          if(icons.length!==1)break;
          const icon=icons[0];
          if(!icon.parentElement.contains(frame))break;
          return row.classList.contains('ans-job-finished')||icon.classList.contains('ans-job-finished')||
            /已完成/.test(icon.getAttribute('title')||'');
        }
      }
    }catch(e){}
    return false;
  }

  function shuCompletedGradeMatches(before,after,win,wasComplete) {
    if(wasComplete||before.length!==after.length||!shuPassedQuizResult(win,after))return false;
    const paired=before.map(item=>shuMatchGradedItem(item,after));
    return paired.every(Boolean)&&new Set(paired).size===before.length;
  }

  function shuPassedQuizResult(win,items,wins=[win,window]) {
    if(PAUSED||!shuCourseAccess(wins)||!shuQuizTaskComplete(win))return false;
    const doc=shuReadableDocument(win);if(!doc)return false;
    if(!items.length||items.some(x=>!['right','wrong'].includes(x.feedback?.state)))return false;
    if(shuControls(doc,SHU_SUBMIT).length||shuSubmitDialogs(wins).length||shuGradeNotices(wins).length)return false;
    // A visible retry requirement contradicts completion; wait for a consistent result.
    if(SHU_GRADE_NOTICE.test(doc.body?.innerText||''))return false;
    return true;
  }

  function shuFinishPassedQuiz(win) {
    shuWorkPending.delete(win.document);
    log('平台已确认当前测验完成（不要求全部答对），结束重试并返回 Next 切换流程。','ok');
    return 'graded';
  }

  function shuGradeMismatch(before,after,changes) {
    if(before.length!==after.length)return '题目数量 '+before.length+' → '+after.length;
    const unknown=after.filter(x=>!x.feedback||x.feedback.state==='unknown'||!x.feedback.letters).length;
    if(unknown)return '有 '+unknown+' 题的判分或作答文本未识别';
    if(before.some(item=>!shuMatchGradedItem(item,after)))return '题号、题干或选项不能唯一对应';
    if(changes.some(item=>shuMatchGradedItem(item,after)?.feedback?.letters!==item.candidate.letters))return '平台作答记录与本轮候选不一致';
    return '判分尚未更新';
  }

  function shuCandidate(q,tried){
    const n=(q.options||[]).length;if(!['0','1','3'].includes(String(q.type))||n<2||n>8)return null;
    const choices=String(q.type)==='1'?Array.from({length:(1<<n)-1},(_,i)=>i+1):Array.from({length:n},(_,i)=>1<<i);
    for(const mask of choices){
      const letters=Array.from({length:n},(_,i)=>mask&(1<<i)?String.fromCharCode(65+i):'').join('');
      if(tried.has(letters))continue;
      let answers=letters.split('');
      if(String(q.type)==='3'){
        const option=clean(q.options[letters.charCodeAt(0)-65]).replace(/^[A-H][、.．:)\s]+/i,'');
        if(/^(错误|错|false|×)$/i.test(option))answers=['错误'];
        else if(/^(正确|对|true|√)$/i.test(option))answers=['正确'];
        else return null;
      }
      return {letters,answers};
    }
    return null;
  }

  async function shuReviewGraded(win,wins=[win,window]){
    const quizContext=shuQuizContext(win);
    win=await shuWaitQuizWindow(quizContext,wins);
    if(!win)return 'blocked';
    wins=[win,...wins];
    if(!shuCourseAccess(wins))return 'blocked';
    if((await shuDismissGradeNotice(wins))==='blocked'){shuPause('未达标提示无法关闭，已暂停。');return 'blocked';}
    let items=shuGradedItems(win);
    if(!items.some(x=>x.feedback))return 'not_graded';
    if(items.length && items.every(x=>x.feedback?.state==='right' && x.feedback.letters)) {
      shuWorkPending.delete(win.document);
      log('平台结果页已确认全部答对，结束测验处理并返回章节切换流程。','ok');
      return 'graded';
    }
    if(shuPassedQuizResult(win,items,wins))return shuFinishPassedQuiz(win);
    // A result page must never fall back to another fresh AI run.
    if(items.some(x=>!x.q||!x.feedback||x.feedback.state==='unknown')){
      shuPause('已到批改结果页，但无法可靠读取每题的对错标记。停止重复问 AI 和提交。');return 'blocked';
    }
    const key=JSON.stringify([new URL(win.location.href).pathname,new URL(location.href).searchParams.get('chapterId'),items.map(x=>shuQuestionKey(x.q))]);
    let ledger=shuReviewLedger.get(key);
    if(!ledger){ledger={count:0,tried:new Map(),busy:false,pending:false};shuReviewLedger.set(key,ledger);}
    if(ledger.busy)return 'pending';
    if(ledger.pending){shuPause('上次提交的判分尚未确认，停止重复提交。');return 'blocked';}
    ledger.busy=true;
    try{
      while(!PAUSED&&shuCourseAccess(wins)){
        win=await shuWaitQuizWindow(quizContext,wins,true);
        if(!win)return 'blocked';
        wins=[win,...wins.filter(w=>w!==win)];
        if(shuPassedQuizResult(win,items,wins)){ledger.pending=false;return shuFinishPassedQuiz(win);}
        const wrong=items.filter(x=>x.feedback.state==='wrong');
        if(!wrong.length){shuWorkPending.delete(win.document);log('平台结果页已确认全部答对，结束测验处理并返回章节切换流程。','ok');return 'graded';}
        if(!CONFIG.autoSubmit){log('平台仍有错题；自动提交已关闭，保留结果页。','warn');return 'graded';}
        if(ledger.count>=SHU_RETRY_LIMIT){shuPause('已达到每份测验最多额外 5 次尝试的上限，停止提交。');return 'blocked';}
        const buttons=shuControls(win.document,SHU_SUBMIT);
        if(buttons.length!==1){
          // Grading can arrive before the task icon changes. Do not require a
          // resubmit control on a final result page, and never click Next on score alone.
          if(!buttons.length){
            for(let i=0;i<20;i++){
              await sleep(0.25);
              const currentWin=await shuWaitQuizWindow(quizContext,wins,true);
              if(!currentWin)return 'blocked';
              win=currentWin;wins=[win,...wins.filter(w=>w!==win)];
              const result=shuGradedItems(win);
              if(shuPassedQuizResult(win,result,wins)){ledger.pending=false;return shuFinishPassedQuiz(win);}
              if(shuControls(win.document,SHU_SUBMIT).length)break;
            }
          }
          shuPause('批改页没有唯一且可用的重新提交按钮，且未确认当前测验已完成；停止候选尝试。');return 'blocked';
        }
        if(wrong.some(x=>!x.q)){shuPause('成绩页仍有错题，但已无可识别的作答控件，停止重提。');return 'blocked';}
        const changes=[];
        for(const item of wrong){
          if(!item.feedback.letters){shuPause('无法读取平台判错的原答案，停止猜测。');return 'blocked';}
          const id=shuQuestionKey(item.q);let tried=ledger.tried.get(id);if(!tried){tried=new Set();ledger.tried.set(id,tried);}
          tried.add(item.feedback.letters);
          const candidate=shuCandidate(item.q,tried);
          if(!candidate){shuPause('可用候选答案已试完或题型不支持，停止提交。');return 'blocked';}
          changes.push({...item,id,tried,candidate});
        }
        log('依据平台判错记录尝试新候选；保留已判对题目。额外尝试 '+(ledger.count+1)+'/5。','warn');
        await sleep(5);
        if(PAUSED||!shuCourseAccess(wins)||!shuRequireQuizDocument(win))return 'blocked';
        if(!buttons[0].isConnected||items.some(x=>!x.el.isConnected)){shuPause('等待期间页面已变化，停止本轮候选尝试。');return 'blocked';}
        for(const item of changes){
          if(!setHeuristicAnswer(item.candidate.answers,item.q,item.el)){shuPause('结果页选项不能可靠修改，停止重新提交。');return 'blocked';}
        }
        // Reserve before clicking, including a failed request: never repeat the same candidate blindly.
        for(const item of changes)item.tried.add(item.candidate.letters);
        const priorGrade=JSON.stringify(shuGradedItems(win).map(x=>x.feedback));
        const wasComplete=shuQuizTaskComplete(win);
        ledger.count++;ledger.pending=true;buttons[0].click();
        const confirmation=await handleSubmitConfirmModal(wins,win);
        if(['blocked','aborted_unfinished'].includes(confirmation)){shuPause('重提确认未完成，停止尝试。');return 'blocked';}
        let fresh=null;
        for(let i=0;i<40;i++){
          if(!shuCourseAccess(wins)||PAUSED)return 'blocked';
          if((await shuDismissGradeNotice(wins))==='blocked'){shuPause('未达标提示无法关闭，已暂停。');return 'blocked';}
          const currentWin=await shuWaitQuizWindow(quizContext,wins,true);
          if(!currentWin)return 'blocked';
          if(currentWin!==win){wins=wins.map(w=>w===win?currentWin:w);win=currentWin;}
          const next=shuGradedItems(win);
          if(shuFreshGradeMatches(items,next,changes,priorGrade)){fresh=next;break;}
          if(shuCompletedGradeMatches(items,next,win,wasComplete)){
            log('当前测验已由平台标记完成，且已核对同一份测验的判分，结束候选尝试。','ok');
            fresh=next;break;
          }
          await sleep(0.25);
        }
        if(!fresh){shuPause('未读取到本轮候选对应的新判分（'+shuGradeMismatch(items,shuGradedItems(win),changes)+'），停止重复提交。');return 'blocked';}
        ledger.pending=false;items=fresh;
      }
      return 'blocked';
    }finally{ledger.busy=false;}
  }

  const SHU_GRADE_NOTICE = /please\s+do\s+it\s+again\s+without\s+reaching\s+the\s+line|未达(?:到)?标[^。！？]{0,40}(?:重做|重新作答)|未达到[^。！？]{0,30}(?:通过线|及格线|合格线)[^。！？]{0,30}(?:重做|重新作答)/i;

  function shuGradeNotices(wins) {
    const matches=[];
    for(const doc of shuDocuments(wins)) {
      for(const el of doc.querySelectorAll('[role="dialog"],.popDiv,.maskDiv,.el-dialog,.layui-layer,div')) {
        if(!isVisible(el)||el.closest('#cx-panel,#cxCfgPanel'))continue;
        const text=String(el.textContent||'').replace(/\s+/g,' ').trim();
        if(text.length>600||!SHU_GRADE_NOTICE.test(text)||SHU_UNANSWERED.test(text))continue;
        const ok=shuControls(el,/^(ok|确定|确认)$/i),cancel=shuControls(el,/^(cancel|取消)$/i);
        const button=ok.length===1?ok[0]:!ok.length&&cancel.length===1?cancel[0]:null;
        if(button&&(cancel.length||el.matches('[role="dialog"],.popDiv,.maskDiv,.el-dialog,.layui-layer')))
          matches.push({el,button});
      }
    }
    return matches.filter(m=>!matches.some(n=>n!==m&&m.el.contains(n.el)));
  }

  async function shuDismissGradeNotice(wins) {
    if(PAUSED||!shuCourseAccess(wins))return 'blocked';
    const notices=shuGradeNotices(wins);
    if(!notices.length)return 'none';
    if(notices.length!==1)return 'blocked';
    const {el,button}=notices[0];
    log('检测到未达标重做提示，自动点击「'+shuLabel(button)+'」。','info');
    button.click();
    for(let i=0;i<24;i++) {
      await sleep(0.25);
      if(PAUSED||!shuCourseAccess(wins))return 'blocked';
      if(!el.isConnected||!isVisible(el)||!SHU_GRADE_NOTICE.test(el.textContent||''))return 'dismissed';
    }
    log('已点击未达标提示按钮，但弹窗未关闭，停止重复点击。','warn');
    return 'blocked';
  }

  function shuBoolValue(text) {
    const value=clean(text||'').replace(/^[A-H]\s*[、.．:)\s]+/i,'').trim();
    if(/^(true|正确|对|√)$/i.test(value))return true;
    if(/^(false|错误|错|×)$/i.test(value))return false;
    return null;
  }

  function shuFeedbackLetters(el,text) {
    const tail=text.split(/(?:My\s*Answer|我的答案)\s*[:：]/i)[1];
    if(tail==null)return '';
    const raw=tail.trim();
    // Match words before letters: False must never be parsed as option F.
    const boolean=raw.match(/^(true|false|正确|错误|对|错|√|×)(?=$|[\s\d:：]|Right|score|knowledge|正确答案|知识点)/i);
    if(boolean){
      const q=extractQuizQuestion(el)||extractWorkQuestion(el);
      const rows=shuPopupOptions(el);
      const options=rows.length===2?rows.map(r=>r.text):(q?.options||[]);
      const values=options.map(shuBoolValue);
      if(values.length!==2||!values.includes(true)||!values.includes(false))return '';
      const desired=shuBoolValue(boolean[1]);
      return String.fromCharCode(65+values.indexOf(desired));
    }
    const letters=raw.match(/^([A-H](?:[\s,，、]*[A-H])*)(?=$|[^A-Za-z]|Right\s*answer|score|knowledge)/i);
    return letters?[...new Set(letters[1].toUpperCase().match(/[A-H]/g))].sort().join(''):'';
  }

  function shuReadableDocument(win) {
    try{return win&&win.document||null;}catch(e){return null;}
  }

  function shuRequireQuizDocument(win) {
    const doc=shuReadableDocument(win);
    if(!doc)shuPause('测验 iframe 正在跳转或已跨域，暂时无法读取。已停止本轮重提，请在页面恢复后继续。');
    return doc;
  }

  function shuQuizContext(win) {
    let frame=null;
    try{frame=win.frameElement;}catch(e){}
    return {win,frame,parent:frame?.parentElement||null,id:frame?.id||'',topURL:location.href};
  }

  function shuCurrentQuizWindow(context) {
    if(location.href!==context.topURL)return null;
    if(!context.frame)return context.win;
    if(context.frame.isConnected)return context.frame.contentWindow;
    if(!context.parent?.isConnected)return null;
    const frames=Array.from(context.parent.querySelectorAll(':scope > iframe'));
    const matches=context.id?frames.filter(f=>f.id===context.id):frames;
    if(matches.length!==1)return null;
    context.frame=matches[0];return context.frame.contentWindow;
  }

  async function shuWaitQuizWindow(context,wins=[],requireQuestions=false) {
    let announced=false;
    for(let i=0;i<40;i++) {
      if(PAUSED||!shuCourseAccess([window,...wins]))return null;
      if(location.href!==context.topURL){log('章节已切换，中止旧测验的等待。','info');return null;}
      const current=shuCurrentQuizWindow(context);
      const doc=shuReadableDocument(current);
      if(doc && (!requireQuestions || doc.querySelector('.TiMu,.questionLi'))) {
        if(!shuCourseAccess([window,current,...wins]))return null;
        context.win=current;return current;
      }
      if(!announced){log('测验页面正在跳转，等待成绩页恢复读取（最多 10 秒，不重复提交）。','info');announced=true;}
      await sleep(0.25);
    }
    shuPause('等待测验页面恢复超时：仍不可读或未加载题目。已暂停，本轮不会再次提交。');
    return null;
  }

  /* ==================== 路由 ==================== */
  let shuEngineStarted=false;
  function shuActivatePage() {
    initPanel();
    const supported=/\/mycourse\/studentstudy|\/work\/(doHomeWorkNew|dowork)/.test(location.pathname);
    const allowed=shuSiteAllowed();
    logPanel?.classList.toggle('cx-compact',!allowed||!supported);
    const toggle=shuUiById('cxToggleBtn');
    if(toggle){toggle.textContent=(!allowed||!supported)?'展开':'收起';toggle.setAttribute('aria-expanded',String(allowed&&supported));}
    if(!allowed){setStatus('未启用');log('当前网站未启用自动任务，可在设置中加入刷课网址。');return;}
    if(!supported){setStatus('等待课程页');log('网站已启用。请进入学习通的课程章节页。');return;}
    if(shuEngineStarted)return;
    shuEngineStarted=true;
    startReporterHeartbeat();
    if(/\/mycourse\/studentstudy/.test(location.pathname)){
      if(!location.href.includes('mooc2=1')){
        const target=new URL(location.href);target.searchParams.set('mooc2','1');location.href=target.href;return;
      }
      startWatch();
    }else{homeworkTask();}
  }
  (function main() {
    shuActivatePage();
  })();
})();
