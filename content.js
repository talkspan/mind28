/* Mind28 – content.js v1.0 (technically 1.1 but shush) */
(() => {
    const findChatBox = () => document.querySelector('textarea[data-id="root"], textarea#prompt-textarea, div[contenteditable="true"]');
    const findSendBtn = () => document.querySelector('button[data-testid*="send-button"]');
    const getBoxValue = box => box.tagName === 'TEXTAREA' ? box.value : box.textContent;
    let modalOpen = false, savedHTML = "", savedPlainText = "";

    async function shouldShowModal() {
        const { extensionEnabled = true, frequency = 'every', intervalMinutes = 90 } = await chrome.storage.sync.get();
        if (!extensionEnabled) return false;
        switch (frequency) {
            case 'always': return true;
            case 'daily': { const { lastShownDate } = await chrome.storage.local.get('lastShownDate'); return lastShownDate !== new Date().toLocaleDateString(); }
            case 'every': { const { lastIntervalTS = 0 } = await chrome.storage.local.get('lastIntervalTS'); return Date.now() - lastIntervalTS >= intervalMinutes * 60_000; }
            default: return false;
        }
    }
    async function markModalAsShown() {
        const { frequency } = await chrome.storage.sync.get();
        if (frequency === 'daily') { await chrome.storage.local.set({ lastShownDate: new Date().toLocaleDateString() }); }
        else if (frequency === 'every') { await chrome.storage.local.set({ lastIntervalTS: Date.now() }); }
    }
    function handleKeyDown(e) { if (e.key === 'Enter' && !e.shiftKey && e.target === findChatBox()) { interceptSend(e); } }
    function handleClick(e) { const btn = findSendBtn(); if (btn && btn.contains(e.target)) { interceptSend(e); } }
    function addInterceptionListeners() { document.addEventListener('keydown', handleKeyDown, true); document.addEventListener('click', handleClick, true); }
    function removeInterceptionListeners() { document.removeEventListener('keydown', handleKeyDown, true); document.removeEventListener('click', handleClick, true); }
    function interceptSend(e) {
        const box = findChatBox();
        if (!box || getBoxValue(box).trim().length === 0) return;
        e.preventDefault(); e.stopImmediatePropagation(); removeInterceptionListeners();
        shouldShowModal().then(show => { if (show) { triggerPause(box); } else { resume(box, box.innerHTML, false); } });
    }
    function triggerPause(box) {
        if (modalOpen) return;
        modalOpen = true; savedPlainText = getBoxValue(box); savedHTML = box.tagName === 'TEXTAREA' ? box.value : box.innerHTML;
        if (box.tagName === 'TEXTAREA') {
            const nativeInputValueSetter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
            nativeInputValueSetter.call(box, ''); box.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
        } else { box.innerHTML = ''; }
        showModal(() => resume(box, savedHTML));
    }
    function resume(box, html, mark = true) {
        if (mark) { markModalAsShown(); }
        modalOpen = false;
        if (box.tagName === 'TEXTAREA') { const nativeInputValueSetter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set; nativeInputValueSetter.call(box, html); }
        else { box.innerHTML = html; }
        placeCursorEnd(box); box.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
        let attempts = 0; const maxAttempts = 100;
        const tryToSend = () => {
            const btn = findSendBtn();
            if (btn && !btn.disabled) { btn.click(); setTimeout(addInterceptionListeners, 500); }
            else if (attempts < maxAttempts) { attempts++; requestAnimationFrame(tryToSend); }
            else { console.error("Mind28: Could not send prompt. Re-enabling listeners."); addInterceptionListeners(); }
        };
        requestAnimationFrame(tryToSend);
    }

    async function saveScore(scoreValue) {
        const { scores = [] } = await chrome.storage.local.get('scores');
        const newScore = { date: new Date().toISOString(), value: scoreValue };
        scores.push(newScore);
        while (scores.length > 100) {
            scores.shift();
        }
        await chrome.storage.local.set({ scores });
    }

    function showModal(onContinue) {
        const modal = document.createElement('div'); modal.id = 'mind28-modal'; document.body.appendChild(modal);
        const card = document.createElement('div'); card.className = 'mind28-card'; modal.innerHTML = '<div class="mind28-overlay"></div>';
        modal.querySelector('.mind28-overlay').appendChild(card);
        card.innerHTML = `<h2>ATTENTION CHECK</h2><p class="mind28-prompt">Without looking, can you recall the prompt you just wrote?</p><textarea id="mind28-recall-txt" placeholder="Type what you remember..."></textarea><button id="mind28-reveal-btn" disabled>Reveal & Compare</button>`;
        const recallInput = card.querySelector('#mind28-recall-txt'); const revealBtn = card.querySelector('#mind28-reveal-btn');
        setTimeout(() => card.classList.add('visible'), 10); setTimeout(() => recallInput.focus(), 20);
        recallInput.addEventListener('input', () => { revealBtn.disabled = recallInput.value.trim().length === 0; revealBtn.classList.toggle('active', !revealBtn.disabled); });
        recallInput.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (!revealBtn.disabled) revealBtn.click(); } });
        
        revealBtn.addEventListener('click', async () => {
            onContinue();
            const recalled = recallInput.value;
            const score = calculateRecallScore(savedPlainText, recalled);
            
            await saveScore(score);

            let fb = { text: 'Good Effort', className: 'tier-bad' };
            if (score > 80) fb = { text: 'Excellent Memory!', className: 'tier-good' };
            else if (score > 40) fb = { text: 'Great Recall!', className: 'tier-ok' };
            card.innerHTML = `<div class="mind28-score-container score-reveal-item"><div class="mind28-score-circle" style="--score:0"><span class="mind28-score-percent">0%</span></div><h3 class="${fb.className}">${fb.text}</h3></div><div class="mind28-comparison-box score-reveal-item"><div><h4>Your Original Prompt:</h4><p></p></div><div><h4>What You Remembered:</h4><p></p></div></div>`;
            card.querySelector('.mind28-comparison-box div:first-child p').textContent = savedPlainText;
            card.querySelector('.mind28-comparison-box div:last-child p').textContent = recalled || '(You didn\'t type anything.)';
            const circle = card.querySelector('.mind28-score-circle'); const percent = card.querySelector('.mind28-score-percent'); const items = card.querySelectorAll('.score-reveal-item');
            
            setTimeout(() => {
                circle.style.setProperty('--score', score);
                animateValue(percent, 0, score, 1000);
                items.forEach((it, i) => setTimeout(() => it.classList.add('visible'), i * 150));
            }, 100);

            setTimeout(() => {
                card.classList.remove('visible');
                setTimeout(() => modal.remove(), 300);
            }, 2500);
        });
        injectStyles();
    }

    function calculateRecallScore(a, b) { a = a.trim().toLowerCase(); b = b.trim().toLowerCase(); if (!a.length || !b.length) return 0; const m = Array(b.length + 1).fill(null).map(() => Array(a.length + 1).fill(0)); for (let j = 1; j <= b.length; j++) for (let i = 1; i <= a.length; i++) m[j][i] = a[i - 1] === b[j - 1] ? m[j - 1][i - 1] + 1 : Math.max(m[j - 1][i], m[j][i - 1]); return Math.min(100, Math.round((m[b.length][a.length] / a.length) * 100)); }
    function placeCursorEnd(el) { el.focus(); if (el.isContentEditable) { const r = document.createRange(); const s = window.getSelection(); r.selectNodeContents(el); r.collapse(false); s.removeAllRanges(); s.addRange(r); } else { el.selectionStart = el.selectionEnd = el.value.length; } }
    function animateValue(el, start, end, dur) { let t0 = null; const step = (t) => { if (!t0) t0 = t; const progress = Math.min((t - t0) / dur, 1); const easedProgress = 1 - Math.pow(1 - progress, 3); const currentValue = Math.floor(start + (end - start) * easedProgress); el.textContent = `${currentValue}%`; if (progress < 1) { requestAnimationFrame(step); } else { el.classList.add('finished'); } }; requestAnimationFrame(step); }
    function injectStyles() { if (document.getElementById('mind28-style')) return; const s = document.createElement('style'); s.id = 'mind28-style'; s.textContent = `@keyframes m28fade{to{opacity:1}}@keyframes m28pop{0%{transform:scale(1)}80%{transform:scale(1.15)}100%{transform:scale(1)}}#mind28-modal .mind28-overlay{position:fixed;inset:0;background:rgba(10,10,10,.7);backdrop-filter:blur(8px);display:flex;justify-content:center;align-items:center;z-index:9999999;opacity:0;animation:m28fade .3s forwards}#mind28-modal .mind28-card{background:#111;color:#EAEAEA;border-radius:16px;padding:28px;width:92%;max-width:480px;font-family:'Inter',sans-serif;border:1px solid #333;box-shadow:0 0 50px rgba(157,93,255,.15);text-align:center;transform:translateY(20px) scale(.98);opacity:0;transition:all .3s}#mind28-modal .mind28-card.visible{transform:translateY(0) scale(1);opacity:1}#mind28-modal h2{margin:0 0 10px;font-size:16px;color:#9D5DFF;font-weight:700;text-transform:uppercase;letter-spacing:1px}#mind28-modal h3{margin:0;font-size:14px;font-weight:600;transition:color .3s}#mind28-modal .mind28-prompt{font-size:18px;margin:18px 0}#mind28-modal textarea{width:100%;min-height:80px;padding:12px;font-size:14px;border:1px solid #444;border-radius:8px;background:#1E1E1E;color:#EAEAEA;resize:none;box-sizing:border-box}#mind28-modal textarea:focus{outline:none;border-color:#9D5DFF;box-shadow:0 0 15px rgba(157,93,255,.2)}#mind28-modal button{width:100%;margin-top:16px;padding:12px;font-size:16px;font-weight:600;border:none;border-radius:8px;background:#333;color:#666;cursor:not-allowed}#mind28-modal button.active{background:#9D5DFF;color:#fff;cursor:pointer;box-shadow:0 5px 15px rgba(157,93,255,.2)}#mind28-modal button.active:hover{filter:brightness(1.1)}.mind28-score-container{display:flex;flex-direction:column;align-items:center;gap:12px;margin-bottom:20px}.mind28-score-circle{position:relative;width:100px;height:100px;border-radius:50%;background:conic-gradient(from 0deg,#9D5DFF calc(var(--score)*1%),#2a2a2a 0);display:grid;place-items:center;transition:background 1s cubic-bezier(.25,1,.5,1);box-shadow:0 0 20px rgba(157,93,255,.3)}.mind28-score-circle::before{content:'';position:absolute;width:86px;height:86px;background:#111;border-radius:50%}.mind28-score-percent{position:relative;font-size:30px;font-weight:700;color:#EAEAEA}.mind28-score-percent.finished{animation:m28pop .4s cubic-bezier(.25,1,.5,1)}.mind28-comparison-box{display:grid;gap:12px;text-align:left;background:#181818;padding:16px;border-radius:8px;border:1px solid #333;margin-top:16px}.mind28-comparison-box p{margin:0;font-size:13px;color:#ccc;word-break:break-word;line-height:1.5}.tier-good{color:#28a745}.tier-ok{color:#9D5DFF}.tier-bad{color:#dc3545}.score-reveal-item{opacity:0;transform:translateY(10px);transition:opacity .4s ease,transform .4s ease}.score-reveal-item.visible{opacity:1;transform:translateY(0)}`; document.head.appendChild(s); }
    const obs = new MutationObserver((_m, o) => { if (findChatBox()) { addInterceptionListeners(); o.disconnect(); } });
    obs.observe(document.body, { childList: true, subtree: true });
})();