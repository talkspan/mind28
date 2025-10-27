/* Mind28 – content.js v2.1 (AI Word Choice Edition) */
(() => {
    // --- Helper Functions ---
    const findChatBox = () => document.querySelector('textarea[data-id="root"], textarea#prompt-textarea, div[contenteditable="true"]');
    const findSendBtn = () => document.querySelector('button[data-testid*="send-button"]');
    const getBoxValue = box => box.tagName === 'TEXTAREA' ? box.value : box.textContent;
    let modalOpen = false, savedPlainText = "", savedHTML = "";

    // --- Chrome AI API Integration ---
    let aiSession = null;
    async function getAiSession() {
        if (aiSession) return aiSession;
        try {
            if (window.ai && await window.ai.canCreateTextSession() === 'readily') {
                aiSession = await window.ai.createTextSession();
                return aiSession;
            }
        } catch (e) {
            console.error("Mind28: AI session could not be created.", e);
        }
        return null;
    }

    // --- Core Interception Logic ---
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

    async function triggerPause(box) {
        if (modalOpen) return;
        modalOpen = true;
        savedPlainText = getBoxValue(box);
        savedHTML = box.tagName === 'TEXTAREA' ? box.value : box.innerHTML;

        // Clear the chat box
        if (box.tagName === 'TEXTAREA') {
            const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
            nativeSetter.call(box, ''); box.dispatchEvent(new InputEvent('input', { bubbles: true }));
        } else { box.innerHTML = ''; }

        const session = await getAiSession();
        if (session) {
            showWordChoiceModal(session, () => resume(box, savedHTML));
        } else {
            // Fallback if AI is not available - just resume without a pause
            console.log("Mind28: AI not available, resuming.");
            resume(box, savedHTML, true); // Mark as shown to avoid loop
        }
    }

    async function showWordChoiceModal(session, onContinue) {
        const modal = createModalBase();
        const card = modal.querySelector('.mind28-card');
        card.innerHTML = `<h2>CONCEPT CHECK</h2><p class="mind28-prompt">Analyzing your prompt...</p>`;
        setTimeout(() => card.classList.add('visible'), 10);

        try {
            // This is the prompt sent to the on-device Gemini Nano model
            const aiPrompt = `
                Analyze the user's prompt below. Your task is to generate a list of 6 single words for a multiple-choice question. The words must represent different levels of semantic relatedness to the prompt's core topic.

                USER PROMPT: "${savedPlainText}"

                Follow these instructions precisely:
                1.  Word 1 (100% related): A single keyword that is the absolute central topic of the prompt.
                2.  Word 2 (80% related): A single word that is highly related but slightly more general or a sub-topic.
                3.  Word 3 (60% related): A single word that is conceptually connected but not a primary theme.
                4.  Word 4 (40% related): A single word that is tangentially related or a broader category.
                5.  Word 5 (20% related): A single word that is very loosely connected, almost abstractly.
                6.  Word 6 (0% related): A single, common English word that is completely random and unrelated.

                Provide the output as a single, comma-separated line with no extra text, numbering, or labels. The words should be in order of relatedness from 100% to 0%.`;

            const response = await session.prompt(aiPrompt);
            const words = response.split(',').map(w => w.trim());

            if (words.length < 6) throw new Error("AI did not return enough words.");

            const choices = [
                { word: words[0], score: 100 }, { word: words[1], score: 80 },
                { word: words[2], score: 60 }, { word: words[3], score: 40 },
                { word: words[4], score: 20 }, { word: words[5], score: 0 }
            ];

            // Shuffle the choices so the answer isn't always first
            for (let i = choices.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [choices[i], choices[j]] = [choices[j], choices[i]];
            }

            // --- Display the Word Choice UI ---
            let buttonsHTML = choices.map(c => `<button class="mind28-word-btn" data-score="${c.score}">${c.word}</button>`).join('');
            card.innerHTML = `
                <h2>CONCEPT CHECK</h2>
                <p class="mind28-prompt">Which word best resonates with your prompt?</p>
                <div class="mind28-word-container">${buttonsHTML}</div>`;

            card.querySelectorAll('.mind28-word-btn').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const score = parseInt(btn.dataset.score);
                    await saveScore(score);
                    showScoreFeedback(card, score, onContinue);
                });
            });

        } catch (error) {
            console.error("Mind28: Error during AI word generation.", error);
            // If AI fails, just continue the process to not block the user.
            onContinue();
            setTimeout(() => modal.remove(), 100);
        }
    }

    function showScoreFeedback(card, score, onContinue) {
        let fb = { text: 'Good Effort', className: 'tier-bad' };
        if (score > 80) fb = { text: 'Excellent Focus!', className: 'tier-good' };
        else if (score > 40) fb = { text: 'Great Recall!', className: 'tier-ok' };

        card.innerHTML = `
            <div class="mind28-score-container score-reveal-item">
                <div class="mind28-score-circle" style="--score:0"><span class="mind28-score-percent">0%</span></div>
                <h3 class="${fb.className}">${fb.text}</h3>
            </div>`;
        
        const circle = card.querySelector('.mind28-score-circle');
        const percent = card.querySelector('.mind28-score-percent');
        const items = card.querySelectorAll('.score-reveal-item');
        
        setTimeout(() => {
            circle.style.setProperty('--score', score);
            animateValue(percent, 0, score, 1000);
            items.forEach((it, i) => setTimeout(() => it.classList.add('visible'), i * 150));
        }, 100);

        setTimeout(() => {
            card.classList.remove('visible');
            setTimeout(() => {
                onContinue(); // Continue to send the prompt
                document.getElementById('mind28-modal').remove();
            }, 300);
        }, 2000); // Shorter delay than before
    }

    // --- UTILITY AND UI FUNCTIONS ---

    function createModalBase() {
        let modal = document.getElementById('mind28-modal');
        if (modal) { modal.innerHTML = ''; }
        else {
            modal = document.createElement('div');
            modal.id = 'mind28-modal';
            document.body.appendChild(modal);
        }
        modal.innerHTML = '<div class="mind28-overlay"><div class="mind28-card"></div></div>';
        injectStyles();
        return modal;
    }

    function resume(box, html, mark = true) {
        if (mark) { markModalAsShown(); }
        modalOpen = false;
        if (box.tagName === 'TEXTAREA') {
            const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
            nativeSetter.call(box, html);
        } else { box.innerHTML = html; }
        placeCursorEnd(box);
        box.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));

        let attempts = 0; const maxAttempts = 100;
        const tryToSend = () => {
            const btn = findSendBtn();
            if (btn && !btn.disabled) { btn.click(); setTimeout(addInterceptionListeners, 500); }
            else if (attempts < maxAttempts) { attempts++; requestAnimationFrame(tryToSend); }
            else { console.error("Mind28: Could not send prompt."); addInterceptionListeners(); }
        };
        requestAnimationFrame(tryToSend);
    }
    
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

    async function saveScore(scoreValue) {
        const { scores = [] } = await chrome.storage.local.get('scores');
        scores.push({ date: new Date().toISOString(), value: scoreValue });
        if (scores.length > 100) scores.shift();
        await chrome.storage.local.set({ scores });
    }

    function placeCursorEnd(el) { el.focus(); if (el.isContentEditable) { const r = document.createRange(); const s = window.getSelection(); r.selectNodeContents(el); r.collapse(false); s.removeAllRanges(); s.addRange(r); } else { el.selectionStart = el.selectionEnd = el.value.length; } }
    function animateValue(el, start, end, dur) { let t0 = null; const step = (t) => { if (!t0) t0 = t; const p = Math.min((t - t0) / dur, 1); el.textContent = `${Math.floor(start + (end - start) * (1-Math.pow(1-p,3)))}%`; if (p < 1) requestAnimationFrame(step); else el.classList.add('finished'); }; requestAnimationFrame(step); }

    function injectStyles() {
        if (document.getElementById('mind28-style')) return;
        const s = document.createElement('style'); s.id = 'mind28-style';
        s.textContent = `@keyframes m28fade{to{opacity:1}}@keyframes m28pop{0%{transform:scale(1)}80%{transform:scale(1.15)}100%{transform:scale(1)}}#mind28-modal .mind28-overlay{position:fixed;inset:0;background:rgba(10,10,10,.7);backdrop-filter:blur(8px);display:flex;justify-content:center;align-items:center;z-index:9999999;opacity:0;animation:m28fade .3s forwards}#mind28-modal .mind28-card{background:#111;color:#EAEAEA;border-radius:16px;padding:28px;width:92%;max-width:480px;font-family:'Inter',sans-serif;border:1px solid #333;box-shadow:0 0 50px rgba(157,93,255,.15);text-align:center;transform:translateY(20px) scale(.98);opacity:0;transition:all .3s}#mind28-modal .mind28-card.visible{transform:translateY(0) scale(1);opacity:1}#mind28-modal h2{margin:0 0 10px;font-size:16px;color:#9D5DFF;font-weight:700;text-transform:uppercase;letter-spacing:1px}#mind28-modal h3{margin:0;font-size:14px;font-weight:600;transition:color .3s}#mind28-modal .mind28-prompt{font-size:18px;margin:18px 0}#mind28-modal textarea{width:100%;min-height:80px;padding:12px;font-size:14px;border:1px solid #444;border-radius:8px;background:#1E1E1E;color:#EAEAEA;resize:none;box-sizing:border-box}#mind28-modal textarea:focus{outline:none;border-color:#9D5DFF;box-shadow:0 0 15px rgba(157,93,255,.2)}#mind28-modal button{width:100%;margin-top:16px;padding:12px;font-size:16px;font-weight:600;border:none;border-radius:8px;background:#333;color:#666;cursor:not-allowed}#mind28-modal button.active{background:#9D5DFF;color:#fff;cursor:pointer;box-shadow:0 5px 15px rgba(157,93,255,.2)}#mind28-modal button.active:hover{filter:brightness(1.1)}.mind28-score-container{display:flex;flex-direction:column;align-items:center;gap:12px;margin-bottom:20px}.mind28-score-circle{position:relative;width:100px;height:100px;border-radius:50%;background:conic-gradient(from 0deg,#9D5DFF calc(var(--score)*1%),#2a2a2a 0);display:grid;place-items:center;transition:background 1s cubic-bezier(.25,1,.5,1);box-shadow:0 0 20px rgba(157,93,255,.3)}.mind28-score-circle::before{content:'';position:absolute;width:86px;height:86px;background:#111;border-radius:50%}.mind28-score-percent{position:relative;font-size:30px;font-weight:700;color:#EAEAEA}.mind28-score-percent.finished{animation:m28pop .4s cubic-bezier(.25,1,.5,1)}.mind28-comparison-box{display:grid;gap:12px;text-align:left;background:#181818;padding:16px;border-radius:8px;border:1px solid #333;margin-top:16px}.mind28-comparison-box p{margin:0;font-size:13px;color:#ccc;word-break:break-word;line-height:1.5}.tier-good{color:#28a745}.tier-ok{color:#9D5DFF}.tier-bad{color:#dc3545}.score-reveal-item{opacity:0;transform:translateY(10px);transition:opacity .4s ease,transform .4s ease}.score-reveal-item.visible{opacity:1;transform:translateY(0)}
            /* ADD THESE NEW STYLES for the word choice buttons */
            .mind28-word-container { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 24px; }
            .mind28-word-btn { background: #1E1E1E; color: #EAEAEA; border: 1px solid #444; border-radius: 8px; padding: 14px; font-size: 15px; cursor: pointer; transition: all .2s; }
            .mind28-word-btn:hover { background: #2a2a2a; border-color: #9D5DFF; }
        `;
        document.head.appendChild(s);
    }

    // --- Initializer ---
    const obs = new MutationObserver((_m, o) => { if (findChatBox()) { addInterceptionListeners(); o.disconnect(); } });
    obs.observe(document.body, { childList: true, subtree: true });
})();