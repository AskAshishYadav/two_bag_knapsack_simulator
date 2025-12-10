/* Two-Bag Knapsack – Full game loop with pre-game screen, timer, and results modal.
*/

function safeGet(id){
  const el = document.getElementById(id);
  if (!el) console.error(`Missing element: #${id}`);
  return el;
}

/* Item types with emojis and pill class */
const ITEM_TYPES = [
  { key: "cash", label: "Cash", icon: "💵" },
  { key: "camera", label: "Camera", icon: "📷" },
  { key: "food", label: "Food Rations", icon: "🥫" },
  { key: "book", label: "Book", icon: "📚" },
  { key: "key", label: "Key", icon: "🔑" },
  { key: "apple", label: "Apple", icon: "🍎" },
  { key: "stone", label: "Precious Stone", icon: "💎" },
  { key: "laptop", label: "Laptop", icon: "💻" },
  { key: "watch", label: "Watch", icon: "⌚" },
  { key: "gold", label: "Gold Bar", icon: "🪙" },
  { key: "medicine", label: "Medicine", icon: "💊" },
  { key: "map", label: "Map", icon: "🗺️" },
  { key: "compass", label: "Compass", icon: "🧭" },
  { key: "trophy", label: "Trophy", icon: "🏆" },
];

let itemsEl;
let bag1Container, bag2Container;
let cap1Input, cap2Input;
let progressFill1, progressPct1, totalWeightEl1, capacityLabel1, totalValueEl1, capacityStatusEl1;
let progressFill2, progressPct2, totalWeightEl2, capacityLabel2, totalValueEl2, capacityStatusEl2;
let totalValueEl, timerEl;
let resetBtn, submitBtn;
let preGameScreen, gameContent, startBtn, gameInfo;
let resultsModal, modalOverlay, modalContent, resultValue, resultTime, resultOptimalStatus, resultOptimalValue, showOptimalInModalBtn, playAgainBtn;
let backgroundContainer, headerTitle, gameObjective;
let dropSound, submitSound;

let data = { items: [], cap1: 0.33, cap2: 0.40 }; // Store ratios now
const state = {
  assignment: {},
  optimalAssignment: {},
  draggingItemId: null,
  sourceBag: null,
  flyGhostEl: null,
  started: false,
  startTime: null,
  timerIntervalId: null,
  isTouch: false,
};

function rand(min,max){ return Math.floor(Math.random()*(max-min+1))+min; }
function clamp(x,a,b){ return Math.max(a, Math.min(b, x)); }

// Generic function to safely play any sound
function playSound(sound) {
  if (sound) {
    sound.currentTime = 0;
    sound.play().catch(error => console.error("Audio playback error:", error));
  }
}

function genInstance(){
  try {
    // 1. Generate items first
    const shuffledTypes = [...ITEM_TYPES].sort(() => 0.5 - Math.random());
    const n = shuffledTypes.length;
    data.items = Array.from({length:n}, (_,i)=>{
      const t = shuffledTypes[i];
      const weight = rand(50, 70);
      const minRatio = 1.667;
      const maxRatio = 2.0;
      const minValue = Math.ceil(weight * minRatio);
      const maxValue = Math.floor(weight * maxRatio);
      const value = rand(minValue, maxValue);
      
      return {
        id: i+1,
        name: String.fromCharCode(65 + (i % 26)),
        type: t.key, typeLabel: t.label, icon: t.icon,
        value: value, weight: weight,
      };
    });

    // 2. Calculate total weight of all items
    const totalWeightOfAllItems = data.items.reduce((sum, item) => sum + item.weight, 0);

    // 3. Read capacity ratios and calculate absolute capacities
    const ratio1 = cap1Input && cap1Input.value !== "" ? Number(cap1Input.value) : 0.33;
    const ratio2 = cap2Input && cap2Input.value !== "" ? Number(cap2Input.value) : 0.40;
    
    // Clamp the ratios to be within a sensible range (e.g., 10% to 100%)
    data.cap1 = Math.round(clamp(ratio1, 0.1, 1.0) * totalWeightOfAllItems);
    data.cap2 = Math.round(clamp(ratio2, 0.1, 1.0) * totalWeightOfAllItems);

    state.assignment = {};
    renderAll();
    console.log(`Generated ${n} items (total weight: ${totalWeightOfAllItems}). Bag capacities set to ${data.cap1} and ${data.cap2}.`);
  } catch (e) {
    console.error("genInstance failed:", e);
  }
}

function renderAll(){
  renderItems();
  updateStats();
}

function renderItems(){
  if (!itemsEl) return;
  itemsEl.innerHTML = "";
  data.items.forEach(item => {
    const itemWrapper = document.createElement("div");
    itemWrapper.className = "item";
    
    const card = document.createElement("div");
    card.className = "item-card";
    card.dataset.id = String(item.id);
    const assigned = (state.assignment[item.id] ?? null) !== null;
    card.classList.toggle("assigned", assigned);
    
    if (state.isTouch) {
      card.setAttribute("draggable", false);
    } else {
      card.setAttribute("draggable", !assigned);
    }

    const icon = document.createElement("span");
    icon.className = "item-icon";
    icon.textContent = item.icon;
    
    const stats = document.createElement("div");
    stats.className = "item-stats";
    stats.innerHTML = `<span class="money-bag">💰</span><strong>${item.value}</strong> &nbsp; weight:<strong>${item.weight}</strong>`;

    const handleDragStart = (ev) => {
      if (assigned) { ev.preventDefault(); return; }
      state.draggingItemId = item.id;
      state.sourceBag = null;
      card.classList.add("dragging");
      createFlyGhost(card);
      highlightDropZones(true);
    };

    if (state.isTouch) {
      card.addEventListener("touchstart", (ev) => {
        handleDragStart(ev);
        const touch = ev.touches[0];
        moveFlyGhost(touch.clientX, touch.clientY);
        ev.preventDefault();
      }, { passive: false });
    } else {
      card.addEventListener("dragstart", (ev)=>{
        handleDragStart(ev);
        ev.dataTransfer.setData("text/plain", String(item.id));
        ev.dataTransfer.effectAllowed = "move";
      });
      card.addEventListener("dragend", ()=>{
        state.draggingItemId = null;
        card.classList.remove("dragging");
        destroyFlyGhost();
        highlightDropZones(false);
      });
    }

    card.appendChild(icon);
    card.appendChild(stats);
    itemWrapper.appendChild(card);
    itemsEl.appendChild(itemWrapper);
  });
}


function createFlyGhost(cardEl){
  destroyFlyGhost();
  const ghost = cardEl.cloneNode(true);
  ghost.classList.add("fly-ghost");
  document.body.appendChild(ghost);
  state.flyGhostEl = ghost;
  
  // This is a fix for a drag issue. When dragging from a bag, the ghost element might be a smaller
  // version without stats visible. We ensure the ghost has the same appearance as a full item card.
  ghost.style.width = cardEl.offsetWidth + 'px';
  ghost.style.height = cardEl.offsetHeight + 'px';

  if (!state.isTouch) {
    // The 'drag' event fires only once, which is a neat trick to position the ghost
    // relative to the cursor at the very start of the drag operation.
    document.addEventListener('drag', (ev) => {
      moveFlyGhost(ev.clientX, ev.clientY);
    }, { once: true });
  }
}

function moveFlyGhost(x, y) {
  if (state.flyGhostEl) {
    state.flyGhostEl.style.left = `${x}px`;
    state.flyGhostEl.style.top = `${y}px`;
  }
}

function destroyFlyGhost(){
  if (state.flyGhostEl){
    state.flyGhostEl.remove();
    state.flyGhostEl = null;
  }
}

function highlightDropZones(active){
  [bag1Container, bag2Container, itemsEl].forEach(el=>{
    if (!el) return;
    const isSource = Number(el.dataset.bag) === state.sourceBag;
    if (active && !isSource) {
      el.classList.add("drag-over");
    } else {
      el.classList.remove("drag-over");
    }
  });
}

function handleDrop(itemId, targetBagNo) {
  if (!itemId || state.sourceBag === targetBagNo) return;
  
  playSound(dropSound);

  if (targetBagNo === 0) { // Unassign
    delete state.assignment[itemId];
  } else {
    state.assignment[itemId] = targetBagNo;
  }
  
  renderAll();
  const targetEl = targetBagNo === 1 ? bag1Container : (targetBagNo === 2 ? bag2Container : itemsEl);
  if(targetEl) bounce(targetEl);
}


function enableDropZone(el, bagNo){
  if (!el) return;
  el.dataset.bag = String(bagNo); // 0 for itemsEl, 1 for bag1, 2 for bag2

  if (!state.isTouch) {
    el.addEventListener("dragover", (ev)=>{
      if (state.sourceBag !== bagNo) {
        ev.preventDefault();
        ev.dataTransfer.dropEffect = "move";
      }
    });
    el.addEventListener("drop", (ev)=>{
      ev.preventDefault();
      el.classList.remove("drag-over");
      const idStr = ev.dataTransfer.getData("text/plain");
      handleDrop(Number(idStr), bagNo);
    });
  }
}

function enableUnassignZone(el){
    if (!el) return;
    el.dataset.bag = "0";

    if (!state.isTouch) {
        el.addEventListener("dragover", (ev)=>{
            ev.preventDefault();
            ev.dataTransfer.dropEffect = "move";
        });
        el.addEventListener("drop", (ev)=>{
            ev.preventDefault();
            el.classList.remove("drag-over");
            const idStr = ev.dataTransfer.getData("text/plain");
            const itemId = Number(idStr);
            if (itemId && state.assignment[itemId]) {
                handleDrop(itemId, 0);
            }
        });
    }
}


function bounce(el){
  el.style.transition = "transform .18s ease";
  el.style.transform = "translateY(-3px)";
  setTimeout(()=>{ el.style.transform = "translateY(0)"; }, 180);
}

function updateStats(){
  const items1 = data.items.filter(it=> (state.assignment[it.id] ?? null) === 1);
  const items2 = data.items.filter(it=> (state.assignment[it.id] ?? null) === 2);

  const wt1 = items1.reduce((s,it)=>s+it.weight,0);
  const val1 = items1.reduce((s,it)=>s+it.value,0);
  const wt2 = items2.reduce((s,it)=>s+it.weight,0);
  const val2 = items2.reduce((s,it)=>s+it.value,0);

  // Bag 1 Stats
  capacityLabel1.textContent = String(data.cap1);
  totalWeightEl1.textContent = String(wt1);
  totalValueEl1.textContent = String(val1);
  const pct1 = data.cap1 > 0 ? Math.min(100, Math.round((wt1 / data.cap1) * 100)) : 0;
  progressFill1.style.width = `${pct1}%`;
  progressPct1.textContent = `${pct1}%`;
  capacityStatusEl1.textContent = wt1 <= data.cap1 ? "within capacity" : "over capacity";
  capacityStatusEl1.className = wt1 <= data.cap1 ? "status ok" : "status over";

  // Bag 2 Stats
  capacityLabel2.textContent = String(data.cap2);
  totalWeightEl2.textContent = String(wt2);
  totalValueEl2.textContent = String(val2);
  const pct2 = data.cap2 > 0 ? Math.min(100, Math.max(0, Math.round((wt2 / data.cap2) * 100))) : 0;
  progressFill2.style.width = `${pct2}%`;
  progressPct2.textContent = `${pct2}%`;
  capacityStatusEl2.textContent = wt2 <= data.cap2 ? "within capacity" : "over capacity";
  capacityStatusEl2.className = wt2 <= data.cap2 ? "status ok" : "status over";

  // Global Stats
  totalValueEl.textContent = String(val1 + val2);

  // Render bag contents
  renderBagContents(bag1Container, items1, wt1, data.cap1, 1);
  renderBagContents(bag2Container, items2, wt2, data.cap2, 2);
}

function renderBagContents(container, items, totalWeight, capacity, bagNo) {
  if (!container) return;
  container.innerHTML = ''; // Clear previous contents

  // Create and add the fill bar
  const fill = document.createElement('div');
  fill.className = 'bag-fill';
  const fillPct = capacity > 0 ? Math.min(100, (totalWeight / capacity) * 100) : 0;
  fill.style.height = `${fillPct}%`;
  fill.classList.toggle('over', totalWeight > capacity);
  container.appendChild(fill);

  // Add item icons
  items.forEach(item => {
    const itemEl = document.createElement('div');
    itemEl.className = 'bag-item';
    itemEl.dataset.id = item.id;

    if (state.isTouch) {
        itemEl.setAttribute('draggable', false);
    } else {
        itemEl.setAttribute('draggable', true);
    }

    const icon = document.createElement("span");
    icon.className = "item-icon";
    icon.textContent = item.icon;

    const stats = document.createElement("div");
    stats.className = "item-stats";
    stats.innerHTML = `💰<strong>${item.value}</strong> &nbsp; ⚖️<strong>${item.weight}</strong>`;

    const handleDragStart = (ev) => {
        ev.stopPropagation();
        state.draggingItemId = item.id;
        state.sourceBag = bagNo;
        itemEl.classList.add('dragging');
        
        const masterCard = itemsEl.querySelector(`.item-card[data-id="${item.id}"]`);
        if (masterCard) {
            createFlyGhost(masterCard);
        } else {
            createFlyGhost(itemEl); 
        }

        highlightDropZones(true);
    };
    
    if (state.isTouch) {
      itemEl.addEventListener('touchstart', (ev) => {
        handleDragStart(ev);
        const touch = ev.touches[0];
        moveFlyGhost(touch.clientX, touch.clientY);
        ev.preventDefault();
      }, { passive: false });
    } else {
      itemEl.addEventListener('dragstart', (ev) => {
        handleDragStart(ev);
        ev.dataTransfer.setData("text/plain", String(item.id));
        ev.dataTransfer.effectAllowed = "move";
      });

      itemEl.addEventListener('dragend', () => {
        itemEl.classList.remove('dragging');
        state.draggingItemId = null;
        state.sourceBag = null;
        highlightDropZones(false);
        destroyFlyGhost();
      });
    }
    
    itemEl.appendChild(icon);
    itemEl.appendChild(stats);
    container.appendChild(itemEl);
  });
}

function dpOptimalAssignment(items, cap1, cap2){
  const n = items.length;
  const dp = Array.from({length: n+1}, () => Array.from({length: cap1+1}, () => Array(cap2+1).fill(0)));
  const choice = Array.from({length: n+1}, () => Array.from({length: cap1+1}, () => Array(cap2+1).fill(0)));

  for (let i = 1; i <= n; i++){
    const { weight: w, value: v } = items[i-1];
    for (let c1 = 0; c1 <= cap1; c1++){
      for (let c2 = 0; c2 <= cap2; c2++){
        let best = dp[i-1][c1][c2]; let where = 0;
        if (w <= c1) { const cand = dp[i-1][c1 - w][c2] + v; if (cand > best) { best = cand; where = 1; } }
        if (w <= c2) { const cand = dp[i-1][c1][c2 - w] + v; if (cand > best) { best = cand; where = 2; } }
        dp[i][c1][c2] = best; choice[i][c1][c2] = where;
      }
    }
  }

  const assignMap = {}; let c1 = cap1, c2 = cap2;
  for (let i = n; i >= 1; i--){
    const ch = choice[i][c1][c2];
    if (ch === 1) { assignMap[items[i-1].id] = 1; c1 -= items[i-1].weight; }
    else if (ch === 2) { assignMap[items[i-1].id] = 2; c2 -= items[i-1].weight; }
    else { assignMap[items[i-1].id] = null; }
  }
  return { total: dp[n][cap1][cap2], assignMap };
}

function showOptimalAnswer(){
  const { assignMap } = dpOptimalAssignment(data.items, data.cap1, data.cap2);
  state.assignment = assignMap;
  renderAll();
}

function formatMs(ms){
  const sec = Math.floor(ms / 1000);
  const minutes = Math.floor(sec / 60);
  const seconds = sec % 60;
  const tenths = Math.floor((ms % 1000) / 100);
  return `${String(minutes).padStart(2,"0")}:${String(seconds).padStart(2,"0")}.${tenths}`;
}

function startGame() {
  // Unlock both sounds on the first user interaction (start game button click)
  [dropSound, submitSound].forEach(sound => {
    if (sound && sound.paused) {
      sound.volume = 0;
      sound.play().catch(()=>{}); // Play and immediately ignore any errors
      sound.pause();
      sound.currentTime = 0;
      sound.volume = 1.0;
    }
  });

  state.started = true;
  state.startTime = Date.now();
  
  preGameScreen.classList.add("hidden");
  headerTitle.classList.add("hidden");
  gameObjective.classList.remove("hidden");
  gameContent.classList.remove("hidden");
  gameInfo.classList.remove("hidden");
  
  createBackgroundIcons('in-game');

  if (state.timerIntervalId) clearInterval(state.timerIntervalId);
  state.timerIntervalId = setInterval(() => { timerEl.textContent = formatMs(Date.now() - state.startTime); }, 100);
  
  genInstance();
}

function submitSolution() {
  if (!state.started) return;

  // Play submit sound first
  playSound(submitSound);

  clearInterval(state.timerIntervalId);
  state.started = false;
  const elapsed = Date.now() - state.startTime;

  const wt1 = data.items.filter(it => state.assignment[it.id] === 1).reduce((s, it) => s + it.weight, 0);
  const wt2 = data.items.filter(it => state.assignment[it.id] === 2).reduce((s, it) => s + it.weight, 0);

  if (wt1 > data.cap1 || wt2 > data.cap2) {
    alert("Cannot submit solution. One or both bags are over capacity!");
    state.started = true;
    state.timerIntervalId = setInterval(() => { timerEl.textContent = formatMs(Date.now() - state.startTime); }, 100);
    return;
  }

  const totalValue = data.items.filter(it => state.assignment[it.id]).reduce((s, it) => s + it.value, 0);
  const { total: optimalTotal, assignMap: optimalAssignMap } = dpOptimalAssignment(data.items, data.cap1, data.cap2);
  state.optimalAssignment = optimalAssignMap;
  
  const isOptimal = totalValue === optimalTotal;

  resultValue.textContent = totalValue;
  resultTime.textContent = formatMs(elapsed); 
  resultOptimalValue.textContent = optimalTotal;
  resultOptimalStatus.textContent = isOptimal ? "Congratulations! You found the optimal solution!" : "Good try! Not quite optimal.";
  
  modalContent.classList.remove('optimal', 'not-optimal');
  modalContent.classList.add(isOptimal ? 'optimal' : 'not-optimal');
  
  resultsModal.classList.remove("hidden");
}

function playAgain() {
  resultsModal.classList.add("hidden");
  gameContent.classList.add("hidden"); gameInfo.classList.add("hidden");
  headerTitle.classList.remove("hidden"); gameObjective.classList.add("hidden");
  preGameScreen.classList.remove("hidden");
  
  createBackgroundIcons('pre-game');
  
  // Also remove class from modal for next time
  modalContent.classList.remove('optimal', 'not-optimal');

  state.started = false; if(state.timerIntervalId) clearInterval(state.timerIntervalId);
}

function createBackgroundIcons(mode) {
  if (!backgroundContainer) return;
  backgroundContainer.innerHTML = "";
  backgroundContainer.className = mode === 'pre-game' ? 'pre-game-bg' : 'in-game-bg';
  const icons = ITEM_TYPES.map(it => it.icon);
  const numIcons = mode === 'pre-game' ? 20 : 30;
  const animationDuration = mode === 'pre-game' ? -20 : -40;

  for (let i = 0; i < numIcons; i++) {
    const iconEl = document.createElement("span");
    iconEl.className = "bg-icon"; iconEl.textContent = icons[i % icons.length];
    iconEl.style.left = `${Math.random() * 100}vw`;
    if (mode === 'in-game') { iconEl.style.top = `${Math.random() * 100}vh`; }
    iconEl.style.animationDelay = `${Math.random() * animationDuration}s`;
    iconEl.style.fontSize = `${rand(24, 60)}px`;
    backgroundContainer.appendChild(iconEl);
  }
}

function setupTouchEvents() {
    let currentOverEl = null;

    document.addEventListener('touchmove', (ev) => {
        if (!state.draggingItemId) return;

        const touch = ev.touches[0];
        moveFlyGhost(touch.clientX, touch.clientY);

        const overEl = document.elementFromPoint(touch.clientX, touch.clientY);
        let dropTarget = overEl ? overEl.closest('.drop-zone, .items-list') : null;
        
        if (currentOverEl !== dropTarget) {
            if (currentOverEl) currentOverEl.classList.remove('drag-over');
            if (dropTarget) {
                const targetBagNo = Number(dropTarget.dataset.bag);
                if (state.sourceBag !== targetBagNo) {
                    dropTarget.classList.add('drag-over');
                }
            }
            currentOverEl = dropTarget;
        }
    }, { passive: false });

    document.addEventListener('touchend', (ev) => {
        if (!state.draggingItemId) return;

        if (currentOverEl) {
            const targetBagNo = Number(currentOverEl.dataset.bag);
            if (state.sourceBag !== targetBagNo) {
                 handleDrop(state.draggingItemId, targetBagNo);
            }
            currentOverEl.classList.remove('drag-over');
        }

        const draggingCard = document.querySelector(`.item-card.dragging, .bag-item.dragging`);
        if(draggingCard) draggingCard.classList.remove('dragging');

        destroyFlyGhost();
        highlightDropZones(false);
        state.draggingItemId = null;
        state.sourceBag = null;
        currentOverEl = null;
    });
}

document.addEventListener("DOMContentLoaded", ()=>{
  state.isTouch = 'ontouchstart' in window;

  // Disable right-click context menu on the page
  document.addEventListener('contextmenu', event => event.preventDefault());

  itemsEl = safeGet("items");
  bag1Container = safeGet("bag1Container");
  bag2Container = safeGet("bag2Container");
  
  cap1Input = safeGet("cap1Input");
  cap2Input = safeGet("cap2Input");

  progressFill1 = safeGet("progressFill1");
  progressPct1 = safeGet("progressPct1");
  totalWeightEl1 = safeGet("totalWeight1");
  capacityLabel1 = safeGet("capacityLabel1");
  totalValueEl1 = safeGet("totalValue1");
  capacityStatusEl1 = safeGet("capacityStatus1");

  progressFill2 = safeGet("progressFill2");
  progressPct2 = safeGet("progressPct2");
  totalWeightEl2 = safeGet("totalWeight2");
  capacityLabel2 = safeGet("capacityLabel2");
  totalValueEl2 = safeGet("totalValue2");
  capacityStatusEl2 = safeGet("capacityStatus2");

  totalValueEl = safeGet("totalValue");
  timerEl = safeGet("timer");

  resetBtn = safeGet("resetBtn");
  submitBtn = safeGet("submitBtn");

  preGameScreen = safeGet("pre-game-screen");
  gameContent = safeGet("game-content");
  startBtn = safeGet("startBtn");
  
  gameInfo = safeGet("game-info");
  headerTitle = document.querySelector("header h1");
  gameObjective = safeGet("game-objective");

  resultsModal = safeGet("results-modal");
  modalOverlay = safeGet("modal-overlay");
  modalContent = safeGet("modal-content");
  resultValue = safeGet("result-value");
  resultTime = safeGet("result-time");
  resultOptimalStatus = safeGet("result-optimal-status");
  resultOptimalValue = safeGet("result-optimal-value");
  showOptimalInModalBtn = safeGet("showOptimalInModalBtn");
  playAgainBtn = safeGet("playAgainBtn");
  backgroundContainer = safeGet("background-container");

  // A light "pop" sound for dropping an item
  const dropSoundBase64 = "data:audio/wav;base64,UklGRmIAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAAARnZW5lcmljIHNwbGFzaC53YXZkYXRhqIAAAP//AgQE/v8MAPv/AwAE/v8z//4+//4rAAEo//8BAA0A9v8eAAE0//4eAA0A9v8YAAEp//8zAAD6/+H/GQADAAAAAgH//zn/+v8EAP7/BAAE/v8eAAEqAAE0//4ZAAEA+v8G//4z//4sAA0A9v8eAAD6/+H/GQA0//4BAA0A9v8ZAAD6/+H/GQADAAAAAgH//zn/+v8EAP7/BAAE/v8eAAEqAAE0//4ZAAEA+v8G//4z//4sAA0A9v8eAAD6/+H/GQA0//4BAA0A9v8ZAAD6/+H/GQADAAAAAgH//zn/+v8EAP7/BAAE/v8eAAEqAAE0//4ZAAEA+v8G//4z//4sAA0A9v8eAAD6/+H/GQA0//4BAA0A9v8ZAAD6/+H/GQADAAAAAgH//zn/+v8EAP7/BAAE/v8eAAEqAAE0//4ZAAEA+v8G//4z//4sAA0A9v8eAAD6/+H/GQA0//4BAA0A9v8ZAAD6/+H/GQADAAAAAgH//zn/+v8EAP7/BAAE/v8eAAEqAAE0//4ZAAEA+v8G//4z//4sAA0A9v8eAAD6/+H/GQA0//4BAA0A9v8ZAAD6/+H/GQADAAAAAgH//zn/+v8EAP7/BAAE/v8eAAEqAAE0//4ZAAEA+v8G//4z//4sAA0A9v8eAAD6/+H/GQA0//4BAA0A9v8ZAAD6/+H/GQADAAAAAgH//zn/+v8EAP7/BAAE/v8eAAEqAAE0//4ZAAEA+v8G//4z//4sAA0A9v8eAAD6/+H/GQA0//4BAA0A9v8ZAAD6/+H/GQADAAAAAgH//zn/+v8EAP7/BAAE/v8eAAEqAAE0//4ZAAEA+v8G//4z//4sAA0A9v8eAAD6/+H/GQA0//4BAA0A9v8ZAAD6/+H/GQADAAAAAgH//zn/+v8EAP7/BAAE/v8eAAEqAAE0//4ZAAEA+v8G//4z//4sAA0A9v8eAAD6/+H/GQA0//4BAA0A9v8ZAAD6/+H/GQADAAAAAgH//zn/+v8EAP7/BAAE/v8eAAEqAAE0//4ZAAEA+v8G//4z//4sAA0A9v8eAAD6/+H/GQA0//4BAA0A9v8ZAAD6/+H/GQADAAAAAgH//zn/+v8EAP7/BAAE/v8eAAEqAAE0//4ZAAEA+v8G//4z//4sAA0A9v8eAAD6/+H/GQA0//4BAA0A9v8ZAAD6/+H/GQA0//4A=";
  dropSound = new Audio(dropSoundBase64);

  // A "success" or "chime" sound for submitting the solution
  const submitSoundBase64 = "data:audio/wav;base64,UklGRlAAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YfQAAAAAAP/+AgAA//8CAP7/BgD9/wAAAPz/AwAA/P8EAP3/BgD+/wIA/v8AAP/+AgD//wIA/v8GAP3/AAAA/P8DAAD8/wQA/f8GAP7/AgD+/wAA//4CAP/+AgAA/v8GAP3/AAAA/P8DAAD8/wQA/f8GAP7/AgD+/wAA//4CAP/+AgAA/v8GAP3/AAAA/P8DAAD8/wQA/f8GAP7/AgD+/wAA//4CAP/+AgAA/v8GAP3/AAAA/P8DAAD8/wQA/f8GAP7/AgD+/wAA//4CAP/+AgAA/v8GAP3/AAAA/P8DAAD8/wQA/f8GAP7/AgD+/wAA//4CAP/+AgAA/v8GAP3/AAAA/P8DAAD8/wQA/f8GAP7/AgD+/wAA//4CAP/+AgAA/v8GAP3/AAAA/P8DAAD8/wQA/f8GAP7/AgD+/wAA//4CAP/+AgAA/v8GAP3/AAAA/P8DAAD8/wQA/f8GAP7/AgD+/wAA//4CAP/+AgAA/v8GAP3/AAAA/P8DAAD8/wQA/f8GAP7/AgD+/wAA//4CAP/+AgAA/v8GAP3/AAAA/P8DAAD8/wQA/f8GAP7/AgD+/wAA//4CAP/+AgAA/v8GAP3/AAAA/P8DAAD8/wQA/f8GAP7/AgD+/wAA//8=";
  submitSound = new Audio(submitSoundBase64);

  startBtn.addEventListener("click", startGame);
  submitBtn.addEventListener("click", submitSolution);
  resetBtn.addEventListener("click", genInstance);
  
  modalOverlay.addEventListener("click", playAgain);
  playAgainBtn.addEventListener("click", playAgain);
  showOptimalInModalBtn.addEventListener("click", () => {
    showOptimalAnswer();
    resultsModal.classList.add("hidden");
  });

  cap1Input.addEventListener("change", genInstance);
  cap2Input.addEventListener("change", genInstance);

  enableDropZone(bag1Container, 1);
  enableDropZone(bag2Container, 2);
  enableUnassignZone(itemsEl);

  if (state.isTouch) {
    setupTouchEvents();
  }
  
  createBackgroundIcons('pre-game');
  genInstance(); // Generate an initial set of items on page load
});