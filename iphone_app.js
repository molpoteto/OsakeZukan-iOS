// app.js
const STORAGE_KEY = 'osake_zukan_data';
const TAGS_KEY = 'osake_zukan_tags_v2';

const SAKE_TYPES = ['日本酒', 'ビール', 'ワイン', '焼酎', 'ウイスキー', 'リキュール', 'その他'];
const TYPE_EMOJIS = {
    '日本酒': '🍶', 'ビール': '🍺', 'ワイン': '🍷', '焼酎': '🍠',
    'ウイスキー': '🥃', 'リキュール': '🍸', 'その他': '🍹'
};

const DEFAULT_TAGS = {
    '日本酒': [{text:'辛口', color:'#ffb3ba'}, {text:'甘口', color:'#ffdfba'}, {text:'フルーティ', color:'#ffffba'}, {text:'すっきり', color:'#baffc9'}, {text:'どっしり', color:'#bae1ff'}],
    'ビール': [{text:'苦味', color:'#ffb3ba'}, {text:'フルーティ', color:'#ffffba'}, {text:'香ばしい', color:'#ffdfba'}, {text:'キレ', color:'#baffc9'}, {text:'コク', color:'#bae1ff'}],
    'ワイン': [{text:'渋み', color:'#ffb3ba'}, {text:'酸味', color:'#baffc9'}, {text:'フルーティ', color:'#ffffba'}, {text:'重口', color:'#bae1ff'}, {text:'軽口', color:'#ffdfba'}],
    '焼酎': [{text:'芋の香り', color:'#e6ccff'}, {text:'麦の香り', color:'#ffdfba'}, {text:'すっきり', color:'#baffc9'}, {text:'まろやか', color:'#ffffba'}, {text:'クセつよ', color:'#ffb3ba'}],
    'ウイスキー': [{text:'スモーキー', color:'#e6ccff'}, {text:'ピート', color:'#ffb3ba'}, {text:'フルーティ', color:'#ffffba'}, {text:'甘い香り', color:'#ffdfba'}, {text:'樽香', color:'#bae1ff'}],
    'リキュール': [{text:'甘い', color:'#ffdfba'}, {text:'酸味', color:'#baffc9'}, {text:'フルーティ', color:'#ffffba'}, {text:'濃厚', color:'#bae1ff'}, {text:'さっぱり', color:'#e6ccff'}],
    'その他': [{text:'甘口', color:'#ffdfba'}, {text:'辛口', color:'#ffb3ba'}, {text:'すっきり', color:'#baffc9'}, {text:'濃厚', color:'#bae1ff'}, {text:'個性的', color:'#e6ccff'}]
};

let sakes = [];
let customTags = {};

let currentFilter = { query: '', type: [], flavors: [] };
let viewMode = 'grid';
let editingSakeId = null;
let currentDetailId = null;

// DOM Elements
const screens = document.querySelectorAll('.screen');
const navBtns = document.querySelectorAll('.nav-btn');
const dexGrid = document.getElementById('dex-grid');
const dexList = document.getElementById('dex-list');
const todayContainer = document.getElementById('today-container');
const detailScreen = document.getElementById('screen-detail');

// IndexedDB Wrapper
const DB_NAME = 'osake_zukan_db';
const DB_VERSION = 1;
let db;

function initDB() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = e => {
            db = e.target.result;
            if (!db.objectStoreNames.contains('data')) {
                db.createObjectStore('data');
            }
        };
        request.onsuccess = e => {
            db = e.target.result;
            resolve();
        };
        request.onerror = e => reject(e);
    });
}

function idbGet(key) {
    return new Promise((resolve, reject) => {
        const tx = db.transaction('data', 'readonly');
        const req = tx.objectStore('data').get(key);
        req.onsuccess = () => resolve(req.result);
        req.onerror = e => reject(e);
    });
}

function idbSet(key, val) {
    return new Promise((resolve, reject) => {
        const tx = db.transaction('data', 'readwrite');
        const req = tx.objectStore('data').put(val, key);
        req.onsuccess = () => resolve();
        req.onerror = e => reject(e);
    });
}

async function loadData() {
    await initDB();
    
    let idbSakes = await idbGet(STORAGE_KEY);
    let idbTags = await idbGet(TAGS_KEY);

    // Migration from localStorage if IndexedDB is empty
    if (!idbSakes) {
        const lsSakes = localStorage.getItem(STORAGE_KEY);
        sakes = lsSakes ? JSON.parse(lsSakes) : [];
        if (sakes.length > 0) await idbSet(STORAGE_KEY, sakes);
    } else {
        sakes = idbSakes;
    }

    if (!idbTags) {
        const lsTags = localStorage.getItem(TAGS_KEY);
        customTags = lsTags ? JSON.parse(lsTags) : {};
        
        // Migrate old string arrays if from very old version
        let oldTags = JSON.parse(localStorage.getItem('osake_zukan_tags'));
        if(oldTags && Object.keys(customTags).length === 0) {
            Object.keys(oldTags).forEach(t => {
                customTags[t] = oldTags[t].map(tagStr => ({ text: tagStr, color: getRandomPastelColor() }));
            });
        }
        await idbSet(TAGS_KEY, customTags);
    } else {
        customTags = idbTags;
    }

    // Ensure all types exist
    SAKE_TYPES.forEach(t => { 
        if(!customTags[t]) customTags[t] = []; 
    });
}

async function saveData() { await idbSet(STORAGE_KEY, sakes); }
async function saveTags() { await idbSet(TAGS_KEY, customTags); }

function generateZukanNumber(brewery, name) {
    const key = `${brewery}-${name}`;
    const existing = sakes.find(s => `${s.brewery}-${s.name}` === key);
    if (existing && existing.id !== editingSakeId) return existing.number;
    const maxNum = sakes.reduce((max, s) => Math.max(max, s.number), 0);
    return maxNum + 1;
}

function getRandomPastelColor() {
    return `hsl(${Math.floor(Math.random() * 360)}, 70%, 85%)`;
}

function getTagColor(type, text) {
    const def = DEFAULT_TAGS[type]?.find(t => t.text === text);
    if (def) return def.color;
    const cst = customTags[type]?.find(t => t.text === text);
    if (cst) return cst.color;
    return 'var(--card2)';
}

function getTypeDisplay(type) {
    return `${TYPE_EMOJIS[type] || ''} ${type}`.trim();
}

// Navigation
function showScreen(id) {
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    screens.forEach(s => s.classList.remove('active'));
    document.getElementById(`screen-${id}`).classList.add('active');
    
    navBtns.forEach(btn => {
        if(btn.dataset.target === id) btn.classList.add('active');
        else btn.classList.remove('active');
    });

    if (id === 'dex') renderDex();
    if (id === 'today') renderToday();
    if (id === 'tags') renderTagManager();
}

navBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        if (btn.dataset.target) showScreen(btn.dataset.target);
    });
});

// Render Dex
function renderDex() {
    dexGrid.innerHTML = '';
    dexList.innerHTML = '';

    let filtered = sakes.filter(sake => {
        const q = currentFilter.query.toLowerCase();
        const matchQuery = sake.name.toLowerCase().includes(q) 
            || sake.brewery.toLowerCase().includes(q)
            || sake.type.toLowerCase().includes(q)
            || sake.flavors.some(f => f.toLowerCase().includes(q));
        const matchType = currentFilter.type.length === 0 || currentFilter.type.includes(sake.type);
        const matchFlavor = currentFilter.flavors.length === 0 || currentFilter.flavors.some(f => sake.flavors.includes(f));
        return matchQuery && matchType && matchFlavor;
    });

    if (filtered.length === 0) {
        const emptyState = `<div class="empty-state"><div class="empty-icon">🍶</div><div class="empty-title">まだお酒がいませんわ</div><div class="empty-desc">新しいお酒に出会ったら、登録してくださいませ。</div></div>`;
        dexGrid.innerHTML = emptyState;
        dexList.innerHTML = emptyState;
        return;
    }

    filtered.forEach(sake => {
        const typeClass = `type-${getTypeClass(sake.type)}`;
        const stars = '★'.repeat(sake.rating) + '☆'.repeat(5 - sake.rating);
        const imageHtml = sake.images[0] ? `<img src="${sake.images[0]}" alt="${sake.name}">` : `<div class="card-img-placeholder">🍶</div>`;

        // Grid
        const card = document.createElement('div');
        card.className = `dex-card natsuki-${sake.rating}`;
        card.innerHTML = `
            <div class="card-img-wrap">
                <div class="card-num">No.${String(sake.number).padStart(3, '0')}</div>
                ${imageHtml}
            </div>
            <div class="card-body">
                <div class="card-name">${sake.name}</div>
                <div class="card-type-badge ${typeClass}">${getTypeDisplay(sake.type)}</div>
                <div class="card-stars">${stars}</div>
            </div>
        `;
        card.onclick = () => showDetail(sake.id);
        dexGrid.appendChild(card);

        // List
        const listItem = document.createElement('div');
        listItem.className = 'list-item';
        const listImageHtml = sake.images[0] ? `<img src="${sake.images[0]}" class="list-thumb">` : `<div class="list-thumb-empty">🍶</div>`;
        listItem.innerHTML = `
            ${listImageHtml}
            <div class="list-info">
                <div class="list-num">No.${String(sake.number).padStart(3, '0')}</div>
                <div class="list-name">${sake.name}</div>
                <div class="list-type">${getTypeDisplay(sake.type)}</div>
            </div>
            <div class="list-stars">${stars}</div>
        `;
        listItem.onclick = () => showDetail(sake.id);
        dexList.appendChild(listItem);
    });

    dexGrid.style.display = viewMode === 'grid' ? 'grid' : 'none';
    dexList.style.display = viewMode === 'list' ? 'flex' : 'none';
}

function getTypeClass(type) {
    const map = {'日本酒':'nihonshu','ビール':'beer','ワイン':'wine','焼酎':'shochu','ウイスキー':'whisky','リキュール':'liqueur','その他':'other'};
    return map[type] || 'other';
}

document.querySelectorAll('.view-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
        document.querySelectorAll('.view-btn').forEach(b => b.classList.remove('active'));
        e.currentTarget.classList.add('active');
        viewMode = e.currentTarget.dataset.view;
        renderDex();
    });
});

document.getElementById('search-input').addEventListener('input', (e) => {
    currentFilter.query = e.target.value;
    renderDex();
});

document.querySelectorAll('#dex-filter-types .chip').forEach(chip => {
    chip.addEventListener('click', (e) => {
        document.querySelectorAll('#dex-filter-types .chip').forEach(c => c.classList.remove('active'));
        e.currentTarget.classList.add('active');
        const type = e.currentTarget.dataset.type;
        currentFilter.type = type === 'all' ? [] : [type];
        renderDex();
    });
});

// Detail Screen
function showDetail(id) {
    const sake = sakes.find(s => s.id === id);
    if (!sake) return;
    currentDetailId = id;

    document.getElementById('detail-num').textContent = `No.${String(sake.number).padStart(3, '0')}`;
    document.getElementById('detail-name').textContent = sake.name;
    document.getElementById('detail-brewery').textContent = sake.brewery || '不明';
    document.getElementById('detail-place').textContent = sake.place || '不明';
    document.getElementById('detail-date').textContent = sake.date || '不明';
    document.getElementById('detail-encounters').textContent = sake.encounterCount;
    document.getElementById('detail-good-food').textContent = sake.goodFood || '特になし';
    document.getElementById('detail-bad-food').textContent = sake.badFood || '特になし';
    document.getElementById('detail-desc').textContent = sake.description || 'まだ説明がありませんわ。';
    
    document.getElementById('detail-stars').innerHTML = '★'.repeat(sake.rating) + '<span style="color:var(--text3)">' + '★'.repeat(5 - sake.rating) + '</span>';

    const typesContainer = document.getElementById('detail-types');
    typesContainer.innerHTML = '';
    
    const typeBadge = document.createElement('div');
    typeBadge.className = `badge type-${getTypeClass(sake.type)}`;
    typeBadge.textContent = getTypeDisplay(sake.type);
    typeBadge.style.cursor = 'pointer';
    typeBadge.onclick = () => filterFromDetail('type', sake.type);
    typesContainer.appendChild(typeBadge);

    sake.flavors.forEach(f => {
        const t = document.createElement('div');
        t.className = 'flavor-tag';
        t.textContent = f;
        t.style.cursor = 'pointer';
        t.style.backgroundColor = getTagColor(sake.type, f);
        t.style.color = '#333';
        t.style.border = 'none';
        t.onclick = () => filterFromDetail('flavor', f);
        typesContainer.appendChild(t);
    });

    const slider = document.getElementById('detail-slider');
    if (sake.images.length > 0) {
        slider.innerHTML = sake.images.map(src => `<div class="img-slide"><img src="${src}"></div>`).join('');
    } else {
        slider.innerHTML = `<div class="img-slide"><div class="img-slide-empty">🍶</div></div>`;
    }

    document.getElementById('btn-tts').onclick = () => playTTS(sake);
    showScreen('detail');
}

function filterFromDetail(filterType, value) {
    currentFilter = { query: '', type: [], flavors: [] };
    document.getElementById('search-input').value = '';
    
    if (filterType === 'type') {
        currentFilter.type = [value];
        document.querySelectorAll('#dex-filter-types .chip').forEach(c => {
            c.classList.toggle('active', c.dataset.type === value);
        });
    } else if (filterType === 'flavor') {
        currentFilter.flavors = [value];
        document.querySelectorAll('#dex-filter-types .chip').forEach(c => {
            c.classList.toggle('active', c.dataset.type === 'all');
        });
        document.getElementById('search-input').value = value;
        currentFilter.query = value;
    }
    showScreen('dex');
}

document.getElementById('btn-back-detail').addEventListener('click', () => showScreen('dex'));

document.getElementById('btn-enc-minus').addEventListener('click', async () => {
    const sake = sakes.find(s => s.id === currentDetailId);
    if(sake && sake.encounterCount > 1) {
        sake.encounterCount--;
        document.getElementById('detail-encounters').textContent = sake.encounterCount;
        await saveData();
    }
});
document.getElementById('btn-enc-plus').addEventListener('click', async () => {
    const sake = sakes.find(s => s.id === currentDetailId);
    if(sake) {
        sake.encounterCount++;
        document.getElementById('detail-encounters').textContent = sake.encounterCount;
        await saveData();
    }
});

document.getElementById('btn-edit-sake').addEventListener('click', () => {
    const sake = sakes.find(s => s.id === currentDetailId);
    if(sake) {
        editingSakeId = sake.id;
        openRegForm(sake);
    }
});

document.getElementById('btn-meet-again').addEventListener('click', async () => {
    const sake = sakes.find(s => s.id === currentDetailId);
    if(sake) {
        sake.encounterCount++;
        const today = new Date().toISOString().split('T')[0];
        sake.history.push({ date: today, place: '再会' });
        await saveData();
        showDetail(sake.id);
        showToast('再会を記録いたしましたわ！');
    }
});

function playTTS(sake) {
    if (!('speechSynthesis' in window)) {
        alert('ごめんなさいませ、お使いのブラウザは対応しておりませんわ。'); return;
    }
    const tagText = sake.flavors.length > 0 ? sake.flavors.join('、') + 'タイプ。' : '';
    const text = `${sake.name}。${sake.type}ポケモン。${tagText}${sake.description || '説明はありません'}`;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'ja-JP';
    document.body.classList.add('tts-speaking');
    utterance.onend = () => document.body.classList.remove('tts-speaking');
    speechSynthesis.cancel();
    speechSynthesis.speak(utterance);
}

// Registration Form
const regForm = document.getElementById('reg-form');
let currentRating = 3;
let selectedType = '日本酒';
let selectedFlavors = [];
let uploadedImages = [];

function updateBreweryList() {
    const breweries = [...new Set(sakes.map(s => s.brewery).filter(b => b))];
    const datalist = document.getElementById('brewery-list');
    if (datalist) {
        datalist.innerHTML = breweries.map(b => `<option value="${b}">`).join('');
    }
}

function openRegForm(sake = null) {
    regForm.reset();
    updateBreweryList();
    if (sake) {
        document.querySelector('#screen-reg h1').textContent = 'お酒の編集';
        document.getElementById('reg-name').value = sake.name;
        document.getElementById('reg-brewery').value = sake.brewery;
        document.getElementById('reg-place').value = sake.place;
        document.getElementById('reg-date').value = sake.date;
        document.getElementById('reg-good').value = sake.goodFood;
        document.getElementById('reg-bad').value = sake.badFood;
        document.getElementById('reg-desc').value = sake.description;
        currentRating = sake.rating;
        selectedType = sake.type;
        selectedFlavors = [...sake.flavors];
        uploadedImages = [...sake.images];
        document.querySelector('#reg-form button[type="submit"]').textContent = '更新する';
    } else {
        document.querySelector('#screen-reg h1').textContent = 'あたらしいお酒';
        document.getElementById('reg-date').valueAsDate = new Date();
        currentRating = 3;
        selectedType = '日本酒';
        selectedFlavors = [];
        uploadedImages = [];
        editingSakeId = null;
        document.querySelector('#reg-form button[type="submit"]').textContent = 'ずかんに登録する';
    }
    updateRegUI();
    showScreen('reg');
}

function updateRegUI() {
    document.querySelectorAll('.type-select-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.type === selectedType);
    });

    const flavorGrid = document.getElementById('reg-flavor-grid');
    flavorGrid.innerHTML = '';
    
    const availableTags = [...DEFAULT_TAGS[selectedType], ...(customTags[selectedType] || [])];
    selectedFlavors.forEach(f => {
        if(!availableTags.find(t => t.text === f)) availableTags.push({text: f, color: getRandomPastelColor()});
    });

    availableTags.forEach(tagObj => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `flavor-tag-btn ${selectedFlavors.includes(tagObj.text) ? 'active' : ''}`;
        btn.textContent = tagObj.text;
        
        if(selectedFlavors.includes(tagObj.text)) {
            btn.style.backgroundColor = tagObj.color;
            btn.style.borderColor = tagObj.color;
            btn.style.color = '#333';
            btn.style.fontWeight = 'bold';
        } else {
            btn.style.backgroundColor = 'var(--card2)';
            btn.style.color = 'var(--text2)';
        }

        btn.onclick = () => {
            if (selectedFlavors.includes(tagObj.text)) selectedFlavors = selectedFlavors.filter(t => t !== tagObj.text);
            else selectedFlavors.push(tagObj.text);
            updateRegUI();
        };
        flavorGrid.appendChild(btn);
    });

    document.querySelectorAll('.star-rating-edit .star').forEach(star => {
        star.classList.toggle('on', parseInt(star.dataset.val) <= currentRating);
    });

    const thumbWrap = document.getElementById('reg-img-thumbs');
    thumbWrap.innerHTML = '';
    uploadedImages.forEach((src, idx) => {
        const div = document.createElement('div');
        div.className = 'img-thumb-wrap';
        div.innerHTML = `<img src="${src}"><button type="button" class="img-thumb-del" onclick="removeImage(${idx})">×</button>`;
        thumbWrap.appendChild(div);
    });

    const addBtn = document.getElementById('upload-buttons-container');
    if(addBtn) addBtn.style.display = uploadedImages.length < 3 ? 'flex' : 'none';
}

document.querySelectorAll('.type-select-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
        selectedType = e.currentTarget.dataset.type;
        const available = [...DEFAULT_TAGS[selectedType], ...(customTags[selectedType] || [])].map(t => t.text);
        selectedFlavors = selectedFlavors.filter(f => available.includes(f));
        updateRegUI();
    });
});

document.getElementById('btn-add-tag').addEventListener('click', async () => {
    const input = document.getElementById('input-new-tag');
    const val = input.value.trim();
    if (val) {
        if (!DEFAULT_TAGS[selectedType].find(t => t.text === val) && !customTags[selectedType].find(t => t.text === val)) {
            customTags[selectedType].push({ text: val, color: getRandomPastelColor() });
            await saveTags();
        }
        if(!selectedFlavors.includes(val)) selectedFlavors.push(val);
        input.value = '';
        updateRegUI();
    }
});

// Image Upload with Compression
function compressImage(file, callback) {
    const reader = new FileReader();
    reader.onload = e => {
        const img = new Image();
        img.onload = () => {
            const canvas = document.createElement('canvas');
            let w = img.width;
            let h = img.height;
            const maxW = 1000;
            if (w > maxW) { h *= maxW / w; w = maxW; }
            canvas.width = w; canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, w, h);
            // Compress heavily for speed and storage
            callback(canvas.toDataURL('image/jpeg', 0.7));
        };
        img.src = e.target.result;
    };
    reader.readAsDataURL(file);
}

function handleImageUpload(e) {
    if(this.files && this.files[0]) {
        compressImage(this.files[0], compressedDataUrl => {
            if(uploadedImages.length < 3) {
                uploadedImages.push(compressedDataUrl);
                updateRegUI();
                simulateOCR();
            }
        });
    }
}
document.getElementById('reg-file-camera').addEventListener('change', handleImageUpload);
document.getElementById('reg-file-gallery').addEventListener('change', handleImageUpload);

window.removeImage = function(idx) {
    uploadedImages.splice(idx, 1);
    updateRegUI();
}

function simulateOCR() {
    const ocrBanner = document.getElementById('ocr-banner');
    ocrBanner.style.display = 'flex';
    setTimeout(() => {
        ocrBanner.style.display = 'none';
        if(!document.getElementById('reg-name').value) {
            document.getElementById('reg-name').value = "謎の銘酒（自動推定）";
        }
    }, 1500);
}

// Save
regForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('reg-name').value.trim();
    const brewery = document.getElementById('reg-brewery').value.trim();
    if (!name) return alert('なまえは必須ですわ！');

    const sakeData = {
        name, brewery,
        place: document.getElementById('reg-place').value.trim(),
        date: document.getElementById('reg-date').value,
        type: selectedType,
        flavors: selectedFlavors,
        goodFood: document.getElementById('reg-good').value.trim(),
        badFood: document.getElementById('reg-bad').value.trim(),
        rating: currentRating,
        description: document.getElementById('reg-desc').value.trim(),
        images: uploadedImages,
    };

    if (editingSakeId) {
        const idx = sakes.findIndex(s => s.id === editingSakeId);
        if (idx !== -1) {
            sakes[idx] = { ...sakes[idx], ...sakeData, number: generateZukanNumber(brewery, name) };
            showToast('お酒の情報を更新いたしましたわ！');
        }
    } else {
        const newSake = {
            ...sakeData,
            id: Date.now().toString(),
            number: generateZukanNumber(brewery, name),
            encounterCount: 1,
            history: [{ date: sakeData.date, place: sakeData.place }]
        };
        sakes.push(newSake);
        showToast('ずかんに登録いたしましたわ！');
    }

    await saveData();
    showScreen('dex');
});

// Tag Management Screen
function updateSakesTagChange(type, oldText, newText) {
    if(oldText === newText) return;
    sakes.forEach(sake => {
        if (sake.type === type && sake.flavors.includes(oldText)) {
            sake.flavors = sake.flavors.map(f => f === oldText ? newText : f);
        }
    });
    saveData();
}

function removeTagFromSakes(type, text) {
    sakes.forEach(sake => {
        if (sake.type === type && sake.flavors.includes(text)) {
            sake.flavors = sake.flavors.filter(f => f !== text);
        }
    });
    saveData();
}

function renderTagManager() {
    const container = document.getElementById('tags-manage-list');
    container.innerHTML = '';
    
    SAKE_TYPES.forEach(type => {
        const dTags = DEFAULT_TAGS[type] || [];
        const cTags = customTags[type] || [];
        const allTags = [...dTags.map(t => ({...t, isDefault: true})), ...cTags.map(t => ({...t, isDefault: false}))];
        
        const sec = document.createElement('div');
        sec.style.padding = '0 16px 20px';
        sec.innerHTML = `<div class="section-title">${getTypeDisplay(type)} のタグ</div>`;
        
        const list = document.createElement('div');
        list.style.display = 'flex';
        list.style.flexDirection = 'column';
        list.style.gap = '8px';

        allTags.forEach((tagObj, idxInAll) => {
            const row = document.createElement('div');
            row.style.display = 'flex';
            row.style.alignItems = 'center';
            row.style.gap = '8px';
            row.style.background = 'var(--card)';
            row.style.padding = '8px 12px';
            row.style.borderRadius = 'var(--radius-sm)';
            row.style.border = '1px solid var(--border)';
            
            row.innerHTML = `
                <input type="color" value="${tagObj.color}" style="width:30px;height:30px;padding:0;border:none;border-radius:4px;cursor:pointer;">
                <input type="text" value="${tagObj.text}" style="flex:1;background:var(--card2);border:1px solid var(--border);color:var(--text);border-radius:4px;padding:6px;font-size:12px;">
                <button class="icon-btn btn-save-tag" style="width:30px;height:30px;font-size:12px;background:var(--primary);color:#fff;">💾</button>
                <button class="icon-btn btn-del-tag" style="width:30px;height:30px;background:var(--danger);color:#fff;font-size:12px;" ${tagObj.isDefault ? 'disabled style="opacity:0.3;"' : ''}>✖</button>
            `;

            const colorInput = row.querySelector('input[type="color"]');
            const textInput = row.querySelector('input[type="text"]');
            
            row.querySelector('.btn-save-tag').onclick = async () => {
                const newText = textInput.value.trim();
                const newColor = colorInput.value;
                if(!newText) return;

                if(!tagObj.isDefault) {
                    const cIdx = customTags[type].findIndex(t => t.text === tagObj.text);
                    if(cIdx !== -1) {
                        updateSakesTagChange(type, tagObj.text, newText);
                        customTags[type][cIdx] = { text: newText, color: newColor };
                        await saveTags();
                        showToast('タグを更新しましたわ！');
                        renderTagManager();
                    }
                }
            };
            
            if(tagObj.isDefault) {
                textInput.disabled = true;
                textInput.style.opacity = '0.5';
                row.querySelector('.btn-save-tag').style.display = 'none'; 
            }

            row.querySelector('.btn-del-tag').onclick = async () => {
                if(confirm(`タグ「${tagObj.text}」を削除しますか？\n過去の記録からも消えてしまいますわよ。`)) {
                    removeTagFromSakes(type, tagObj.text);
                    customTags[type] = customTags[type].filter(t => t.text !== tagObj.text);
                    await saveTags();
                    renderTagManager();
                }
            };

            list.appendChild(row);
        });

        const addRow = document.createElement('div');
        addRow.style.display = 'flex';
        addRow.style.gap = '8px';
        addRow.style.marginTop = '4px';
        addRow.innerHTML = `
            <input type="text" placeholder="新しいタグ" style="flex:1;background:var(--card2);border:1px solid var(--border);color:var(--text);border-radius:4px;padding:6px;font-size:12px;">
            <button class="action-btn btn-primary" style="min-width:60px;padding:6px;">追加</button>
        `;
        addRow.querySelector('button').onclick = async () => {
            const val = addRow.querySelector('input').value.trim();
            if(val) {
                if(!DEFAULT_TAGS[type].find(t=>t.text===val) && !customTags[type].find(t=>t.text===val)) {
                    customTags[type].push({ text: val, color: getRandomPastelColor() });
                    await saveTags();
                    renderTagManager();
                }
            }
        };

        sec.appendChild(list);
        sec.appendChild(addRow);
        container.appendChild(sec);
    });
}

// Today
function renderToday() {
    if (sakes.length === 0) {
        todayContainer.innerHTML = '<div class="today-empty">まだお酒がいませんわ。<br>登録をお願いいたしますわね。</div>';
        return;
    }
    const sake = sakes[Math.floor(Math.random() * sakes.length)];
    const stars = '★'.repeat(sake.rating) + '☆'.repeat(5 - sake.rating);
    const imgHtml = sake.images[0] ? `<img src="${sake.images[0]}" class="today-img">` : `<div class="today-img-empty">🍶</div>`;

    todayContainer.innerHTML = `
        <div class="today-card" onclick="showDetail('${sake.id}')">
            ${imgHtml}
            <div class="today-info">
                <div class="today-label">今日のおすすめ</div>
                <div class="today-name">${sake.name}</div>
                <div class="today-num">No.${String(sake.number).padStart(3, '0')} - ${sake.brewery}</div>
                <div class="today-stars">${stars}</div>
            </div>
        </div>
        <button class="today-refresh" onclick="renderToday()">別のお酒をみる</button>
    `;
}

// Init Flow
document.getElementById('fab-add').addEventListener('click', () => { openRegForm(); });

function showToast(msg) {
    const toast = document.getElementById('toast');
    toast.textContent = msg;
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 3000);
}

document.querySelectorAll('.nav-btn[data-target="dex"]').forEach(b => {
    b.addEventListener('click', () => {
        currentFilter = { query: '', type: [], flavors: [] };
        document.getElementById('search-input').value = '';
        document.querySelectorAll('#dex-filter-types .chip').forEach(c => {
            c.classList.toggle('active', c.dataset.type === 'all');
        });
    });
});

async function initApp() {
    await loadData(); // Load and migrate from IndexedDB/localStorage

    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('action') === 'camera') {
        window.history.replaceState({}, document.title, window.location.pathname);
        openRegForm();
        setTimeout(() => {
            const camBtn = document.getElementById('reg-file-camera');
            if(camBtn) camBtn.click();
        }, 300);
    } else {
        renderDex();
        if(screens.length > 0) screens[0].classList.add('active');
    }
}

// Start the app
initApp();
