/* Oblivion AI — Android app (Capacitor). Chat runs directly against TurboRouter with Claude Haiku 4.5. */
(function(){
  'use strict';

  const CFG = window.OBLIVION_AI_CONFIG || {};
  const STORE_KEY = 'oblivion_app_chats_v1';
  const ACTIVE_KEY = 'oblivion_app_active_v1';
  const MODEL_LABEL = CFG.modelLabel || 'Claude Haiku 4.5';
  const SYSTEM_PROMPT = [
    'You are Oblivion AI, the assistant in the Oblivion AI app. Oblivion is a Lua and Luau deobfuscator.',
    'Help with Lua, Luau, obfuscation, deobfuscation, scripting and how to use the Oblivion site and API.',
    'Give clear, practical answers. Use short code examples when they help.',
    'Refuse requests that ask for malware, phishing, account theft or other clearly harmful code.',
  ].join(' ');
  const MODEL_CHAR_BUDGET = 900000;
  const SAVE_MESSAGE_CHARS = 20000;
  const MAX_HISTORY_MESSAGES = 20;
  const MAX_TOKENS = 2048;

  const $ = id => document.getElementById(id);
  let chats = loadChats();
  let activeId = '';
  let attachments = [];
  let busy = false;
  let abortCtrl = null;
  let statusTimer = null;
  let rafPending = false;

  /* ---------- storage ---------- */
  function loadChats(){
    try{
      const raw = JSON.parse(localStorage.getItem(STORE_KEY) || '[]');
      if(!Array.isArray(raw)) return [];
      return raw.filter(c => c && typeof c === 'object' && Array.isArray(c.messages)).map(c => ({
        id: String(c.id || uid()),
        title: String(c.title || 'Chat'),
        createdAt: Number(c.createdAt) || Date.now(),
        updatedAt: Number(c.updatedAt) || Date.now(),
        messages: c.messages.filter(m => m && (m.role === 'user' || m.role === 'assistant')).map(m => ({
          role: m.role,
          content: typeof m.content === 'string' ? m.content : '',
          display: typeof m.display === 'string' ? m.display : '',
          files: Array.isArray(m.files) ? m.files.map(f => ({ name: String(f && f.name || 'file'), size: Number(f && f.size) || 0 })) : undefined,
          error: typeof m.error === 'string' ? m.error : undefined,
        })),
      }));
    }catch(_){ return []; }
  }
  function saveChats(){
    const trim = c => {
      const messages = c.messages.map(m => {
        const out = { role: m.role, content: m.content };
        if(m.display) out.display = m.display;
        if(m.files && m.files.length) out.files = m.files;
        if(m.error) out.error = m.error;
        if(out.content.length > SAVE_MESSAGE_CHARS) out.content = out.content.slice(0, SAVE_MESSAGE_CHARS) + '\n[... shortened in saved history ...]';
        return out;
      });
      return { id: c.id, title: c.title, createdAt: c.createdAt, updatedAt: c.updatedAt, messages };
    };
    let list = chats.map(trim);
    for(let tries = 0; tries < 12; tries++){
      try{
        localStorage.setItem(STORE_KEY, JSON.stringify(list));
        return;
      }catch(_){
        if(list.length <= 1) return;
        list = list.slice(0, Math.max(1, list.length - 1));
      }
    }
  }

  /* ---------- helpers ---------- */
  function uid(){ return 'c_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8); }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function formatBytes(n){
    n = Number(n) || 0;
    if(n >= 1048576) return (n / 1048576).toFixed(1).replace(/\.0$/, '') + ' MB';
    if(n >= 1024) return Math.round(n / 1024) + ' KB';
    return n + ' B';
  }
  function setStatus(msg, bad){
    const el = $('status'); if(!el) return;
    if(statusTimer){ clearTimeout(statusTimer); statusTimer = null; }
    if(!msg){ el.classList.add('hidden'); el.textContent = ''; return; }
    el.textContent = msg;
    el.classList.toggle('hidden', false);
    statusTimer = setTimeout(() => { el.classList.add('hidden'); el.textContent = ''; }, bad === false ? 2600 : 6000);
  }
  function activeChat(){
    let c = chats.find(x => x.id === activeId);
    if(!c){
      c = chats.find(x => x.id === localStorage.getItem(ACTIVE_KEY)) || chats[0] || null;
      activeId = c ? c.id : '';
    }
    return c;
  }
  function ensureActiveChat(){
    let c = activeChat();
    if(c) return c;
    c = { id: uid(), title: 'New chat', createdAt: Date.now(), updatedAt: Date.now(), messages: [] };
    chats.unshift(c);
    activeId = c.id;
    localStorage.setItem(ACTIVE_KEY, activeId);
    return c;
  }
  function setBusy(on){
    busy = !!on;
    const b = $('btnSend');
    if(b){ b.textContent = busy ? 'Stop' : 'Send'; b.classList.toggle('stop', busy); }
  }

  /* ---------- markdown (small, safe) ---------- */
  function inlineText(raw){
    const seg = String(raw || '').split(/(`[^`\n]+`)/g);
    return seg.map(s => {
      if(/^`[^`\n]+`$/.test(s)) return '<code>' + esc(s.slice(1, -1)) + '</code>';
      let h = esc(s);
      h = h.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
      h = h.replace(/(^|\s)\*([^*\n]+)\*(?=\s|[.,!?]|$)/g, '$1<em>$2</em>');
      h = h.replace(/https?:\/\/[^\s<>"'()]+/g, u => '<a href="' + u + '" target="_blank" rel="noopener">' + u + '</a>');
      const lines = h.split('\n').map(line => {
        if(/^\s*[-*]\s+/.test(line)) return '<span class="li">• ' + line.replace(/^\s*[-*]\s+/, '') + '</span>';
        if(/^\s*\d+\.\s+/.test(line)) return '<span class="li">' + line + '</span>';
        return line;
      });
      return '<div class="md-block">' + lines.join('<br>') + '</div>';
    }).join('');
  }
  function renderMarkdown(src){
    const text = String(src || '');
    const parts = [];
    const fence = /```([^\n`]*)\n?([\s\S]*?)```/g;
    let last = 0, m;
    while((m = fence.exec(text))){
      if(m.index > last) parts.push({ type: 'text', text: text.slice(last, m.index) });
      parts.push({ type: 'code', lang: m[1].trim(), text: m[2] });
      last = fence.lastIndex;
    }
    if(last < text.length) parts.push({ type: 'text', text: text.slice(last) });
    return parts.map(p => {
      if(p.type === 'code') return '<pre><code>' + esc(p.text.replace(/\n$/, '')) + '</code></pre>';
      return inlineText(p.text);
    }).join('');
  }

  /* ---------- rendering ---------- */
  function renderAttachments(){
    const box = $('attachments'); if(!box) return;
    box.classList.toggle('hidden', !attachments.length);
    box.innerHTML = attachments.map((f, i) =>
      '<span class="att-chip"><span>' + esc(f.name) + '</span><em>' + formatBytes(f.size) + '</em>' +
      '<button type="button" data-rm="' + i + '" aria-label="Remove ' + esc(f.name) + '">×</button></span>'
    ).join('');
    box.querySelectorAll('[data-rm]').forEach(b => {
      b.onclick = () => { attachments.splice(Number(b.getAttribute('data-rm')), 1); renderAttachments(); };
    });
  }

  function welcomeHTML(){
    const sug = [
      'Explain how Luraph obfuscation works.',
      'Write a Lua script that reads a JSON file.',
      'What is the difference between Lua and Luau?',
      'How do I deobfuscate a script on Oblivion?',
    ];
    return '<div class="welcome">' +
      '<div class="welcome-logo">O</div>' +
      '<h2>Oblivion AI</h2>' +
      '<p>Claude Haiku 4.5, ready for Lua, Luau and obfuscation questions. Attach text files with the paperclip.</p>' +
      '<div class="suggestions">' + sug.map(s => '<button type="button" class="suggestion" data-sug="' + esc(s) + '">' + esc(s) + '</button>').join('') + '</div>' +
    '</div>';
  }

  function messageHTML(m, isLast){
    if(m.role === 'user'){
      const text = m.display || m.content || '';
      const files = (m.files || []).map(f => '<span class="file-tag">' + esc(f.name) + ' · ' + formatBytes(f.size) + '</span>').join('');
      return '<div class="msg user"><div class="bubble">' + esc(text) + (files ? '<div class="files">' + files + '</div>' : '') + '</div></div>';
    }
    let body;
    if(m.error){
      return '<div class="msg assistant error"><span class="avatar">O</span><div class="bubble">⚠ ' + esc(m.error) + '</div></div>';
    }
    if(!m.content){
      body = '<span class="typing"><i></i><i></i><i></i></span>';
    } else {
      body = renderMarkdown(m.content) + (isLast && busy ? '<span class="cursor"></span>' : '');
    }
    return '<div class="msg assistant"><span class="avatar">O</span><div class="bubble">' + body + '</div></div>';
  }

  function renderMessages(){
    const box = $('messages'); if(!box) return;
    const chat = activeChat();
    if(!chat || !chat.messages.length){
      box.innerHTML = welcomeHTML();
      box.querySelectorAll('[data-sug]').forEach(b => {
        b.onclick = () => { const inp = $('input'); inp.value = b.getAttribute('data-sug'); autoGrow(); inp.focus(); };
      });
      return;
    }
    box.innerHTML = chat.messages.map((m, i) => messageHTML(m, i === chat.messages.length - 1)).join('');
    scrollBottom();
  }
  function scheduleRender(){
    if(rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => { rafPending = false; renderMessages(); });
  }
  function scrollBottom(){
    const box = $('messages'); if(box) box.scrollTop = box.scrollHeight;
  }

  function renderChatList(){
    const box = $('chatList'); if(!box) return;
    if(!chats.length){
      box.innerHTML = '<p class="chat-empty">No chats yet. Start one below.</p>';
      return;
    }
    const list = chats.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    box.innerHTML = list.map(c => {
      const t = c.updatedAt ? timeLabel(c.updatedAt) : '';
      return '<div class="chat-item' + (c.id === activeId ? ' active' : '') + '" data-chat="' + esc(c.id) + '">' +
        '<button type="button" class="chat-open" data-open="' + esc(c.id) + '">' +
          '<span class="chat-title">' + esc(c.title || 'Chat') + '</span>' +
          '<span class="chat-time">' + esc(t) + '</span>' +
        '</button>' +
        '<button type="button" class="chat-del" data-del="' + esc(c.id) + '" aria-label="Delete chat">×</button>' +
      '</div>';
    }).join('');
    box.querySelectorAll('[data-open]').forEach(b => {
      b.onclick = () => { if(busy) return; activeId = b.getAttribute('data-open'); localStorage.setItem(ACTIVE_KEY, activeId); closeDrawer(); renderChatList(); renderMessages(); };
    });
    box.querySelectorAll('[data-del]').forEach(b => {
      b.onclick = ev => {
        ev.stopPropagation();
        if(busy) return;
        const id = b.getAttribute('data-del');
        chats = chats.filter(c => c.id !== id);
        if(activeId === id){ activeId = chats[0] ? chats[0].id : ''; localStorage.setItem(ACTIVE_KEY, activeId); }
        saveChats(); renderChatList(); renderMessages();
      };
    });
  }
  function timeLabel(ts){
    const d = new Date(ts), now = new Date();
    const sameDay = d.toDateString() === now.toDateString();
    const hh = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    if(sameDay) return 'Today ' + hh;
    return String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0') + '. ' + hh;
  }

  /* ---------- drawer ---------- */
  function openDrawer(){ const d = $('drawer'); if(!d) return; d.classList.add('open'); d.setAttribute('aria-hidden', 'false'); renderChatList(); }
  function closeDrawer(){ const d = $('drawer'); if(!d) return; d.classList.remove('open'); d.setAttribute('aria-hidden', 'true'); }

  function newChat(){
    const cur = activeChat();
    if(cur && !cur.messages.length){ closeDrawer(); renderMessages(); $('input').focus(); return; }
    const chat = { id: uid(), title: 'New chat', createdAt: Date.now(), updatedAt: Date.now(), messages: [] };
    chats.unshift(chat);
    activeId = chat.id;
    localStorage.setItem(ACTIVE_KEY, activeId);
    saveChats(); renderChatList(); renderMessages(); closeDrawer();
    const inp = $('input'); if(inp) inp.focus();
  }

  /* ---------- API ---------- */
  function capHttp(){
    try{
      const C = window.Capacitor;
      if(!C) return null;
      return (C.Plugins && C.Plugins.CapacitorHttp) || C.CapacitorHttp || null;
    }catch(_){ return null; }
  }
  function replyFromJson(data){
    const ch = data && data.choices && data.choices[0];
    const msg = ch && ch.message;
    let txt = msg && msg.content;
    if(Array.isArray(txt)) txt = txt.map(p => typeof p === 'string' ? p : (p && p.text) || '').join('');
    return typeof txt === 'string' ? txt : '';
  }
  function errorFromText(t, status){
    let msg = '';
    try{ const j = JSON.parse(t); msg = (j && j.error && (j.error.message || (typeof j.error === 'string' ? j.error : ''))) || (j && j.message) || ''; }catch(_){}
    return String(msg || ('HTTP ' + status));
  }

  // Streaming first (SSE). If the phone/WebView blocks it (CORS), fall back to native HTTP (no stream).
  async function requestAI(messages, onText, signal){
    const base = String(CFG.apiBase || 'https://turborouter.net/v1').replace(/\/+$/, '');
    const url = base + '/chat/completions';
    const key = String(CFG.apiKey || '');
    const model = CFG.model || 'claude-haiku-4-5';
    const fullMessages = [{ role: 'system', content: SYSTEM_PROMPT }, ...messages];
    const askBody = { model, messages: fullMessages, max_tokens: MAX_TOKENS };

    let firstError = null;
    try{
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + key,
          'Accept': 'text/event-stream',
        },
        body: JSON.stringify(Object.assign({}, askBody, { stream: true })),
        signal,
      });
      if(!res.ok){
        const t = await res.text().catch(() => '');
        firstError = new Error(errorFromText(t, res.status));
      } else if(res.body && res.body.getReader){
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = '', out = '';
        while(true){
          const r = await reader.read();
          if(r.done) break;
          buf += dec.decode(r.value, { stream: true });
          let idx;
          while((idx = buf.indexOf('\n')) >= 0){
            const line = buf.slice(0, idx).trim();
            buf = buf.slice(idx + 1);
            if(!line || line.startsWith(':') || !line.startsWith('data:')) continue;
            const data = line.slice(5).trim();
            if(!data || data === '[DONE]') continue;
            try{
              const j = JSON.parse(data);
              const ch = j.choices && j.choices[0];
              const d = ch && (ch.delta || ch.message);
              let piece = d && d.content;
              if(Array.isArray(piece)) piece = piece.map(p => typeof p === 'string' ? p : (p && p.text) || '').join('');
              if(typeof piece === 'string' && piece){
                out += piece;
                onText(out);
              }
            }catch(_){}
          }
        }
        if(out) return out;
        firstError = new Error('The AI service sent an empty answer. Try again.');
      } else {
        firstError = new Error('Streaming is not supported on this device.');
      }
    }catch(e){
      if(e && e.name === 'AbortError') throw e;
      firstError = e;
    }
    if(signal && signal.aborted){ const e = new Error('Stopped'); e.name = 'AbortError'; throw e; }

    // Fallback 1: native Capacitor HTTP (no CORS, no streaming).
    const Cap = capHttp();
    if(Cap && typeof Cap.post === 'function'){
      try{
        const r = await Cap.post({
          url,
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key },
          data: Object.assign({}, askBody, { stream: false }),
          connectTimeout: 30000,
          readTimeout: 180000,
        });
        if(r.status < 200 || r.status >= 300){
          const d = r.data;
          const msg = (d && d.error && (d.error.message || (typeof d.error === 'string' ? d.error : ''))) || ('HTTP ' + r.status);
          throw new Error(String(msg));
        }
        const txt = replyFromJson(typeof r.data === 'string' ? JSON.parse(r.data) : r.data);
        if(txt.trim()){ onText(txt); return txt; }
        throw new Error('The AI service sent an empty answer. Try again.');
      }catch(e2){
        if(e2 && e2.name === 'AbortError') throw e2;
        throw new Error(String(e2 && e2.message || firstError && firstError.message || 'The AI service did not answer.'));
      }
    }

    // Fallback 2: plain non-stream request (browser only, e.g. local preview).
    try{
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key },
        body: JSON.stringify(Object.assign({}, askBody, { stream: false })),
        signal,
      });
      const t = await res.text();
      if(!res.ok) throw new Error(errorFromText(t, res.status));
      let j = null; try{ j = JSON.parse(t); }catch(_){}
      const txt = replyFromJson(j);
      if(txt.trim()){ onText(txt); return txt; }
      throw new Error('The AI service sent an empty answer. Try again.');
    }catch(e3){
      if(e3 && e3.name === 'AbortError') throw e3;
      const primary = firstError && firstError.message;
      throw new Error(String(primary || (e3 && e3.message) || 'The AI service did not answer. Try again.'));
    }
  }

  /* ---------- send ---------- */
  function buildUserContent(question, files){
    const q = question || ('Look at the attached ' + (files.length === 1 ? 'file' : 'files') + '.');
    if(!files.length) return q;
    let budget = Math.max(0, MODEL_CHAR_BUDGET - q.length);
    const blocks = [];
    for(const f of files){
      const header = '[Attached file: ' + f.name + ']\n';
      const room = budget - header.length;
      if(room <= 0){
        blocks.push('[Attached file: ' + f.name + ' — not sent: the context limit was reached.]');
        continue;
      }
      let text = f.text, note = '';
      if(text.length > room){
        text = text.slice(0, Math.max(0, room));
        note = '\n[... file shortened to fit the AI context. Total size: ' + formatBytes(f.size) + ' ...]';
      }
      const block = header + text + note;
      blocks.push(block);
      budget -= block.length;
    }
    return blocks.join('\n\n') + '\n\n' + q;
  }

  function stopGeneration(){
    if(abortCtrl){ try{ abortCtrl.abort(); }catch(_){} }
  }

  async function sendMessage(){
    if(busy){ stopGeneration(); return; }
    const inp = $('input');
    const question = inp.value.trim();
    if(!question && !attachments.length){ setStatus('Type a message or attach a file first.', true); inp.focus(); return; }
    const chat = ensureActiveChat();
    const filesMeta = attachments.map(f => ({ name: f.name, size: f.size }));
    const display = question || ('Look at the attached ' + (attachments.length === 1 ? 'file' : 'files') + '.');
    const userMsg = { role: 'user', content: buildUserContent(question, attachments), display, files: filesMeta.length ? filesMeta : undefined };
    if(!chat.messages.some(m => m.role === 'user')){
      chat.title = display.replace(/\s+/g, ' ').slice(0, 48) || 'New chat';
    }
    chat.messages.push(userMsg);
    chat.updatedAt = Date.now();
    attachments = [];
    renderAttachments();
    inp.value = '';
    autoGrow();
    setStatus('');
    const assistantMsg = { role: 'assistant', content: '' };
    chat.messages.push(assistantMsg);
    setBusy(true);
    abortCtrl = new AbortController();
    renderChatList();
    renderMessages();
    try{
      const history = chat.messages
        .filter(m => m !== assistantMsg && !m.error && String(m.content || '').trim())
        .slice(-MAX_HISTORY_MESSAGES)
        .map(m => ({ role: m.role, content: m.content }));
      const reply = await requestAI(history, soFar => {
        assistantMsg.content = soFar;
        scheduleRender();
      }, abortCtrl.signal);
      assistantMsg.content = reply;
      if(!reply.trim()) throw new Error('The AI service sent an empty answer. Try again.');
    }catch(e){
      if(e && e.name === 'AbortError'){
        if(!assistantMsg.content) assistantMsg.content = '_Stopped._';
      } else {
        assistantMsg.content = '';
        assistantMsg.error = String(e && e.message || e || 'Request failed.');
      }
    }finally{
      setBusy(false);
      abortCtrl = null;
      chat.updatedAt = Date.now();
      saveChats();
      renderChatList();
      renderMessages();
    }
  }

  /* ---------- input ---------- */
  function autoGrow(){
    const ta = $('input'); if(!ta) return;
    ta.style.height = 'auto';
    ta.style.height = Math.min(160, Math.max(44, ta.scrollHeight)) + 'px';
  }
  function wire(){
    renderAttachments();
    renderChatList();
    renderMessages();

    $('btnMenu').onclick = openDrawer;
    $('drawerBg').onclick = closeDrawer;
    $('btnDrawerClose').onclick = closeDrawer;
    $('btnNew').onclick = newChat;
    $('btnNewChat').onclick = newChat;
    $('btnSend').onclick = sendMessage;
    $('btnAttach').onclick = () => $('fileInput').click();

    $('fileInput').addEventListener('change', async e => {
      const files = Array.from(e.target.files || []);
      e.target.value = '';
      if(!files.length) return;
      let added = 0, skipped = 0;
      for(const f of files){
        try{
          const text = await f.text();
          if(text.includes('\u0000')){ skipped++; continue; }
          attachments.push({ name: f.name || 'file', size: typeof f.size === 'number' && f.size ? f.size : text.length, text });
          added++;
        }catch(_){ skipped++; }
      }
      renderAttachments();
      if(added) setStatus(added + (added === 1 ? ' file attached.' : ' files attached.'), false);
      if(skipped) setStatus(skipped + (skipped === 1 ? ' file skipped: only text files work.' : ' files skipped: only text files work.'), true);
    });

    const ta = $('input');
    ta.addEventListener('input', autoGrow);
    ta.addEventListener('keydown', e => {
      if(e.key === 'Enter' && !e.shiftKey && !e.isComposing){
        e.preventDefault();
        sendMessage();
      }
    });
    autoGrow();
    const ml = $('modelLine');
    if(ml) ml.textContent = MODEL_LABEL + ' · Cloud';

    // Persist the active chat id when the app goes to the background.
    document.addEventListener('visibilitychange', () => {
      try{ localStorage.setItem(ACTIVE_KEY, activeId || ''); }catch(_){}
    });
  }

  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();
})();
