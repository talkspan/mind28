/* Mind28 - popup.js v1 (Health Meter - Display Logic) */
document.addEventListener('DOMContentLoaded', () => {
    const statusDiv = document.getElementById('status');
    const enableToggle = document.getElementById('extensionEnabled');
    const mainSettings = document.getElementById('main-settings');
    const frequencyGroup = document.getElementById('frequency-options');
    const intervalInput = document.getElementById('interval-mins');
    const countdownRow = document.getElementById('countdown-row');
    const countdownSpan = document.getElementById('countdown');
    let countdownTimer = null;

    const healthMeterContainer = document.getElementById('health-meter-container');
    const healthMeterBar = document.getElementById('health-meter-bar');
    const healthMeterLabel = document.getElementById('health-meter-label');

    const showStatus = () => { statusDiv.style.opacity='1'; setTimeout(()=>statusDiv.style.opacity='0',1400); };

    const saveOptions = () => {
        const selFreq = frequencyGroup.querySelector('.selected').dataset.value;
        const opts = { extensionEnabled: enableToggle.checked, frequency: selFreq };
        if (selFreq==='every') { opts.intervalMinutes = Math.max(1, Math.min(128, parseInt(intervalInput.value)||90)); }
        chrome.storage.sync.set(opts, showStatus);
        updateCountdown();
    };

    const restoreOptions = () => {
        const defaults = { extensionEnabled: true, frequency: 'every', intervalMinutes: 90 };
        chrome.storage.sync.get(defaults, cfg => {
            enableToggle.checked = cfg.extensionEnabled;
            mainSettings.classList.toggle('disabled',!cfg.extensionEnabled);
            document.querySelectorAll('#frequency-options .option-card').forEach(c=>c.classList.toggle('selected',c.dataset.value===cfg.frequency));
            intervalInput.value = cfg.intervalMinutes;
            intervalInput.disabled = cfg.frequency!=='every';
            intervalInput.style.opacity = cfg.frequency==='every'?'1':'0.55';
            updateCountdown();
            updateHealthMeter();
        });
    };

    function updateHealthMeter() {
        chrome.storage.local.get('scores', ({ scores }) => {
            if (!scores || scores.length === 0) {
                healthMeterContainer.style.display = 'none';
                return;
            }

            const total = scores.reduce((sum, score) => sum + score.value, 0);
            const average = Math.round(total / scores.length);
            
            healthMeterContainer.style.display = 'block';
            healthMeterLabel.textContent = `${average}%`;
            
            setTimeout(() => {
                healthMeterBar.style.width = `${average}%`;
            }, 100);
        });
    }

    function updateCountdown(){
        clearInterval(countdownTimer);
        chrome.storage.sync.get(['frequency','intervalMinutes','extensionEnabled'], ({frequency,intervalMinutes,extensionEnabled}) => {
            const show = extensionEnabled && frequency==='every';
            countdownRow.style.display = show ? 'block' : 'none';
            if (!show) return;
            const mins = intervalMinutes||90;
            async function tick(){
                const { lastIntervalTS=0 } = await chrome.storage.local.get('lastIntervalTS');
                const msLeft = mins*60_000 - (Date.now()-lastIntervalTS);
                if (msLeft<=0){ countdownSpan.textContent='Due now!'; return; }
                const h=Math.floor(msLeft/3_600_000); const m=Math.floor((msLeft%3_600_000)/60_000); const s=Math.floor((msLeft%60_000)/1000);
                countdownSpan.textContent = `${h.toString().padStart(2,'0')} : ${m.toString().padStart(2,'0')} : ${s.toString().padStart(2,'0')}`;
            }
            tick(); countdownTimer=setInterval(tick,1000);
        });
    }

    enableToggle.addEventListener('change',() => {
        mainSettings.classList.toggle('disabled',!enableToggle.checked);
        saveOptions();
    });

    function pick(group,e){
        const c=e.target.closest('.option-card'); if(!c||c.classList.contains('selected'))return;
        group.querySelector('.selected').classList.remove('selected');
        c.classList.add('selected');
        intervalInput.disabled = c.dataset.value!=='every';
        intervalInput.style.opacity = c.dataset.value==='every'?'1':'0.55';
        saveOptions();
    }
    frequencyGroup.addEventListener('click', e => pick(frequencyGroup,e));

    intervalInput.addEventListener('change', saveOptions);
    intervalInput.addEventListener('keydown', e => { if(e.key==='Enter'){ intervalInput.blur(); saveOptions(); } });

    restoreOptions();
});