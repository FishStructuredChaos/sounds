(function () {
    'use strict';

    const DOM = {
        soundboard: document.getElementById('soundboard'),
        loading: document.getElementById('loading'),
        randomBtn: document.getElementById('random-btn'),
        totalCount: document.getElementById('total-count'),
        controlsBar: document.getElementById('controls-bar'),
        searchInput: document.getElementById('search-input'),
        favFilterBtn: document.getElementById('fav-filter-btn'),
        volumeSlider: document.getElementById('volume-slider'),
        speedSlider: document.getElementById('speed-slider'),
        speedValue: document.getElementById('speed-value'),
        speedReset: document.getElementById('speed-reset'),
        pitchSlider: document.getElementById('pitch-slider'),
        pitchValue: document.getElementById('pitch-value'),
        distSlider: document.getElementById('distortion-slider'),
        distValue: document.getElementById('distortion-value'),
        distReset: document.getElementById('dist-reset'),
        pitchReset: document.getElementById('pitch-reset'),
        stopBtn: document.getElementById('stop-btn'),
        hideControlsBtn: document.getElementById('hide-controls-btn'),
        unloopBtn: document.getElementById('unloop-btn'),
        bassBtn: document.getElementById('bass-btn'),
        eqBtn: document.getElementById('eq-btn'),
        eqPanel: document.getElementById('eq-panel'),
        eqCanvas: document.getElementById('eq-canvas'),
        eqTooltip: document.getElementById('eq-tooltip'),
        eqReset: document.getElementById('eq-reset'),
        eqQSlider: document.getElementById('eq-q-slider'),
        eqQVal: document.getElementById('eq-q-val'),
        eqQRow: document.getElementById('eq-q-row'),
        autoPitchBtn: document.getElementById('auto-pitch-btn'),
        nowPlaying: document.getElementById('now-playing'),
        loadBtn: document.getElementById('load-btn'),
        limiterValue: document.getElementById('limiter-value'),

    };

    let allSounds = [];
    let activeAudios = [];
    let audioCtx = null;
    let masterGain = null;
    let bassFilter = null;
    let bassBoostOn = false;
    let eqFilters = [];
    let autoPitchOn = false;
    let autoPitchSpeed = 1;
    let autoPitchMode = 0;
    let autoPitchModes = ['RND', 'STEP', 'DRIFT'];
    let eqBuilt = false;
    // Whether the EQ chain is in the audio path. The EQ only affects audio while
    // its panel is open; closing the panel bypasses the filters (settings kept).
    let eqActive = false;
    let eqCanvasCtx = null;
    let analyser = null;
    let freqDataArray = null;
    let eqAnimating = false;
    let eqAnimRAF = null;
    let autoPitchRAF = null;
    let dragBand = -1;
    let selectedBand = -1;
    let dragStartX = 0;
    let dragStartY = 0;
    let dragStartFreq = 0;
    let dragStartGain = 0;
    let eqBands = [];
    let paintLooping = null;
    let paintLoopDrag = false;
    let paintPlaying = null;
    let paintPlayDrag = false;
    let pointerStart = null;
    let minFreq = 20;
    let maxFreq = 20000;
    let localCatCounter = 0;
    let baseTotal = 0;
    let importDB = null;
    let pendingLocalFavId = 0;

    var FAVORITES_KEY = 'favoriteSounds';
    var CUSTOM_NAMES_KEY = 'customSoundNames';
    let favorites = loadFavorites();
    let customNames = loadCustomNames();
    let favOnly = false;

    function loadFavorites() {
        try {
            var stored = JSON.parse(localStorage.getItem(FAVORITES_KEY) || '[]');
            return Array.isArray(stored) ? stored : [];
        } catch (e) {
            return [];
        }
    }

    function saveFavorites() {
        try {
            localStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites));
        } catch (e) {}
    }

    function loadCustomNames() {
        try {
            var stored = JSON.parse(localStorage.getItem(CUSTOM_NAMES_KEY) || '{}');
            if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return {};
            var clean = {};
            Object.keys(stored).forEach(function (key) {
                if (typeof stored[key] === 'string' && stored[key].trim()) clean[key] = stored[key];
            });
            return clean;
        } catch (e) {
            return {};
        }
    }

    function saveCustomNames() {
        try {
            localStorage.setItem(CUSTOM_NAMES_KEY, JSON.stringify(customNames));
        } catch (e) {}
    }

    function soundKey(btn) {
        return btn.dataset.favKey || btn.dataset.path;
    }

    function isFavorite(btn) {
        return favorites.indexOf(soundKey(btn)) !== -1;
    }

    function hasCustomName(key) {
        return Object.prototype.hasOwnProperty.call(customNames, key);
    }

    function setSoundNameFont(btn, name) {
        var len = name.length;
        if (len <= 5) btn.style.fontSize = '1.3rem';
        else if (len <= 9) btn.style.fontSize = '1.0rem';
        else if (len <= 14) btn.style.fontSize = '0.85rem';
        else if (len <= 22) btn.style.fontSize = '0.7rem';
        else btn.style.fontSize = '0.6rem';
    }

    function applySoundName(btn) {
        var nameSpan = btn.querySelector('.sound-name');
        if (!nameSpan) return;
        var key = soundKey(btn);
        var renamed = hasCustomName(key);
        var name = renamed ? customNames[key] : (btn.dataset.originalName || '');
        nameSpan.textContent = name;
        nameSpan.classList.toggle('is-renamed', renamed);
        btn.dataset.search = name;
        setSoundNameFont(btn, name);
    }

    function saveSoundName(btn, name) {
        var key = soundKey(btn);
        if (name === (btn.dataset.originalName || '')) delete customNames[key];
        else customNames[key] = name;
        saveCustomNames();
        applySoundName(btn);
        setFavoriteButtonState(btn);
        if (favOnly || DOM.searchInput.value.trim() !== '') filterSounds();
    }

    function setFavoriteButtonState(btn) {
        var favBtn = btn.querySelector('.fav-btn');
        if (!favBtn) return;
        var on = isFavorite(btn);
        favBtn.textContent = on ? '\u2605' : '\u2606';
        favBtn.classList.toggle('is-fav', on);
        favBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
        var name = btn.dataset.search || 'sound';
        favBtn.title = on ? 'Remove "' + name + '" from favorites' : 'Add "' + name + '" to favorites';
        favBtn.setAttribute('aria-label', favBtn.title);
    }

    function updateFavoriteFilterUI() {
        var btn = DOM.favFilterBtn;
        if (!btn) return;
        btn.classList.toggle('active', favOnly);
        btn.setAttribute('aria-pressed', favOnly ? 'true' : 'false');
        btn.title = (favOnly ? 'Show all sounds' : 'Show favorites only') + ' (' + favorites.length + ' favorite' + (favorites.length === 1 ? '' : 's') + ')';
        btn.setAttribute('aria-label', btn.title);
    }

    function migrateSoundKey(btn, newKey) {
        var oldKey = btn.dataset.favKey;
        if (!oldKey || oldKey === newKey) return;
        var fi = favorites.indexOf(oldKey);
        if (fi !== -1) {
            if (favorites.indexOf(newKey) === -1) favorites[fi] = newKey;
            else favorites.splice(fi, 1);
            saveFavorites();
            if (DOM.favFilterBtn) updateFavoriteFilterUI();
        }
        var movedName = hasCustomName(oldKey);
        if (movedName) {
            if (!hasCustomName(newKey)) customNames[newKey] = customNames[oldKey];
            delete customNames[oldKey];
            saveCustomNames();
        }
        btn.dataset.favKey = newKey;
        if (movedName) applySoundName(btn);
        setFavoriteButtonState(btn);
    }

    function toggleFavorite(btn) {
        var key = soundKey(btn);
        var fi = favorites.indexOf(key);
        if (fi === -1) favorites.push(key);
        else favorites.splice(fi, 1);
        saveFavorites();
        setFavoriteButtonState(btn);
        updateFavoriteFilterUI();
        if (favOnly) filterSounds();
    }

    function forgetSoundPrefs(btn) {
        var key = soundKey(btn);
        var fi = favorites.indexOf(key);
        if (fi !== -1) {
            favorites.splice(fi, 1);
            saveFavorites();
        }
        if (hasCustomName(key)) {
            delete customNames[key];
            saveCustomNames();
        }
        updateFavoriteFilterUI();
        if (favOnly) filterSounds();
    }

    function refreshSoundPrefs() {
        var btns = DOM.soundboard.querySelectorAll('.sound-btn');
        for (var i = 0; i < btns.length; i++) {
            applySoundName(btns[i]);
            setFavoriteButtonState(btns[i]);
        }
        updateFavoriteFilterUI();
        if (favOnly || DOM.searchInput.value.trim() !== '') filterSounds();
    }

    function readAllImports() {
        return openImportDB().then(function (db) {
            return new Promise(function (resolve, reject) {
                var tx = db.transaction('files', 'readonly');
                var req = tx.objectStore('files').getAll();
                req.onsuccess = function () { resolve(req.result || []); };
                req.onerror = function () { reject(req.error); };
            });
        });
    }

    function blobToBase64(blob) {
        return new Promise(function (resolve, reject) {
            var reader = new FileReader();
            reader.onload = function () {
                var text = String(reader.result);
                resolve(text.slice(text.indexOf(',') + 1));
            };
            reader.onerror = function () { reject(reader.error); };
            reader.readAsDataURL(blob);
        });
    }

    function base64ToBytes(base64) {
        var binary = atob(base64);
        var bytes = new Uint8Array(binary.length);
        for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        return bytes;
    }

    function exportAllSoundData() {
        readAllImports().then(function (entries) {
            return Promise.all(entries.map(function (entry) {
                var file = entry.data;
                return blobToBase64(file).then(function (data) {
                    return {
                        id: entry.id,
                        name: entry.name || (file && file.name) || 'sound',
                        category: entry.category || 'MY SOUNDS',
                        type: (file && file.type) || '',
                        timestamp: entry.timestamp || 0,
                        data: data
                    };
                });
            }));
        }).then(function (localSounds) {
            var data = {
                app: 'fish-soundboard',
                version: 2,
                exportedAt: new Date().toISOString(),
                favorites: favorites.slice(),
                customNames: Object.assign({}, customNames),
                localSounds: localSounds
            };
            var blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
            var url = URL.createObjectURL(blob);
            var link = document.createElement('a');
            link.href = url;
            link.download = 'soundboard-backup.json';
            document.body.appendChild(link);
            link.click();
            link.remove();
            setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
        }).catch(function () {
            showImportError('Could not export backup', 'Could not read your imported sounds from browser storage.');
        });
    }

    function prepareLocalSounds(list) {
        if (list === undefined) return [];
        if (!Array.isArray(list)) throw new Error('invalid local sounds');
        return list.map(function (sound) {
            if (!sound || typeof sound !== 'object' ||
                (typeof sound.id !== 'number' && typeof sound.id !== 'string') ||
                typeof sound.name !== 'string' || !sound.name.trim() ||
                typeof sound.category !== 'string' || !sound.category.trim() ||
                typeof sound.data !== 'string' || !sound.data) {
                throw new Error('invalid local sound');
            }
            return {
                id: sound.id,
                name: sound.name,
                category: sound.category,
                type: typeof sound.type === 'string' ? sound.type : '',
                timestamp: typeof sound.timestamp === 'number' ? sound.timestamp : 0,
                bytes: base64ToBytes(sound.data)
            };
        });
    }

    function importLocalSounds(localSounds) {
        if (localSounds.length === 0) return Promise.resolve({ idMap: {}, added: [] });
        return openImportDB().then(function (db) {
            return new Promise(function (resolve, reject) {
                var tx = db.transaction('files', 'readwrite');
                var store = tx.objectStore('files');
                var idMap = {};
                var added = [];
                var getAll = store.getAll();
                getAll.onsuccess = function () {
                    var existing = getAll.result || [];
                    var bySig = {};
                    existing.forEach(function (entry) {
                        bySig[entry.category + '\u0000' + entry.name + '\u0000' + entry.timestamp] = entry.id;
                    });
                    localSounds.forEach(function (sound) {
                        var sig = sound.category + '\u0000' + sound.name + '\u0000' + sound.timestamp;
                        if (bySig[sig] !== undefined) {
                            idMap[String(sound.id)] = bySig[sig];
                            return;
                        }
                        var file = new File([sound.bytes], sound.name, { type: sound.type || 'application/octet-stream' });
                        var req = store.add({ name: sound.name, data: file, category: sound.category, timestamp: sound.timestamp });
                        req.onsuccess = function () {
                            idMap[String(sound.id)] = req.result;
                            bySig[sig] = req.result;
                            added.push({ file: file, dbId: req.result, category: sound.category });
                        };
                    });
                };
                tx.oncomplete = function () { resolve({ idMap: idMap, added: added }); };
                tx.onerror = tx.onabort = function () { reject(tx.error || new Error('backup import failed')); };
            });
        });
    }

    function remapImportedKey(key, idMap) {
        if (key.indexOf('local-id:') !== 0) return key;
        var oldId = key.slice('local-id:'.length);
        return Object.prototype.hasOwnProperty.call(idMap, oldId) ? 'local-id:' + idMap[oldId] : key;
    }

    function applyImportedData(data) {
        if (!data || typeof data !== 'object' || Array.isArray(data)) return Promise.reject(new Error('invalid backup'));
        var hasFavorites = Array.isArray(data.favorites);
        var hasNames = data.customNames && typeof data.customNames === 'object' && !Array.isArray(data.customNames);
        var hasLocal = Array.isArray(data.localSounds);
        if (!hasFavorites && !hasNames && !hasLocal) return Promise.reject(new Error('invalid backup'));
        var prepared;
        try {
            prepared = prepareLocalSounds(data.localSounds);
        } catch (e) {
            return Promise.reject(e);
        }
        return importLocalSounds(prepared).then(function (result) {
            if (hasFavorites) {
                data.favorites.forEach(function (key) {
                    if (typeof key !== 'string' || !key) return;
                    var mapped = remapImportedKey(key, result.idMap);
                    if (favorites.indexOf(mapped) === -1) favorites.push(mapped);
                });
            }
            if (hasNames) {
                Object.keys(data.customNames).forEach(function (key) {
                    var name = data.customNames[key];
                    if (!key || typeof name !== 'string' || !name.trim()) return;
                    customNames[remapImportedKey(key, result.idMap)] = name.trim().slice(0, 40);
                });
            }
            saveFavorites();
            saveCustomNames();
            var groups = {};
            result.added.forEach(function (entry) {
                if (!groups[entry.category]) groups[entry.category] = [];
                groups[entry.category].push({ file: entry.file, dbId: entry.dbId });
            });
            Object.keys(groups).forEach(function (category) {
                loadLocalFiles(groups[category], category, true);
            });
            refreshSoundPrefs();
            var existingCount = prepared.length - result.added.length;
            var msg = result.added.length + ' new local sound' + (result.added.length === 1 ? '' : 's');
            if (existingCount > 0) msg += ' (' + existingCount + ' already present)';
            msg += ', ' + favorites.length + ' favorite' + (favorites.length === 1 ? '' : 's') + ', ' +
                Object.keys(customNames).length + ' custom name' + (Object.keys(customNames).length === 1 ? '' : 's') + '.';
            showImportError('Imported backup', msg, true);
        });
    }

    function importAllDataFile(file) {
        var reader = new FileReader();
        reader.onload = function () {
            var data;
            try {
                data = JSON.parse(reader.result);
            } catch (e) {
                showImportError('Could not import backup', 'Choose the JSON file created by Export all.');
                return;
            }
            applyImportedData(data).catch(function () {
                showImportError('Could not import backup', 'Choose the JSON file created by Export all.');
            });
        };
        reader.onerror = function () {
            showImportError('Could not import backup', 'The file could not be read.');
        };
        reader.readAsText(file);
    }

    var SUPPORTED_EXTS = /\.(mp3|wav|ogg|flac|m4a|aac|opus|webm)$/i;

    var SUPPORTED_LABEL = 'MP3, WAV (PCM), OGG, FLAC, M4A/AAC, OPUS, WEBM';

    function isSupportedAudioFile(file) {
        if (!file) return false;
        if (SUPPORTED_EXTS.test(file.name)) return true;
        if (file.type && file.type.indexOf('audio/') === 0) return true;
        return false;
    }

    // Inspect a .wav header: only PCM (1) and IEEE float (3) are browser-playable.
    function checkWavHeader(file) {
        function readBytes(start, end) {
            return new Promise(function (resolve) {
                var reader = new FileReader();
                reader.onload = function () { resolve(new Uint8Array(reader.result)); };
                reader.onerror = function () { resolve(null); };
                reader.readAsArrayBuffer(file.slice(start, end));
            });
        }
        function ascii(arr, a, b) {
            var s = '';
            for (var i = a; i < b; i++) s += String.fromCharCode(arr[i]);
            return s;
        }
        if (file.size < 12) return Promise.resolve(false);
        return readBytes(0, 12).then(function (head) {
            if (!head || ascii(head, 0, 4) !== 'RIFF' || ascii(head, 8, 12) !== 'WAVE') return false;
            var pos = 12;
            function nextChunk() {
                if (pos + 8 > file.size) return Promise.resolve(false);
                return readBytes(pos, pos + 8).then(function (hdr) {
                    if (!hdr) return false;
                    var id = ascii(hdr, 0, 4);
                    var size = (hdr[4] | (hdr[5] << 8) | (hdr[6] << 16) | (hdr[7] << 24)) >>> 0;
                    if (id === 'fmt ') {
                        if (pos + 10 > file.size) return false;
                        return readBytes(pos + 8, pos + 10).then(function (fmt) {
                            if (!fmt) return false;
                            var audioFormat = fmt[0] | (fmt[1] << 8);
                            return audioFormat === 1 || audioFormat === 3;
                        });
                    }
                    pos += 8 + size + (size % 2);
                    return nextChunk();
                });
            }
            return nextChunk();
        }).catch(function () { return false; });
    }

    // Async filter: returns valid files + rejected files with reasons.
    function filterValidAudioFiles(files, callback) {
        var ok = [];
        var bad = [];
        var pending = files.length;
        if (pending === 0) { callback(ok, bad); return; }
        for (var i = 0; i < files.length; i++) {
            (function (file) {
                function done(valid, reason) {
                    if (valid) ok.push(file);
                    else bad.push({ name: file.name, reason: reason });
                    pending--;
                    if (pending === 0) callback(ok, bad);
                }
                if (!isSupportedAudioFile(file)) {
                    done(false, 'not an audio file');
                    return;
                }
                if (/\.wav$/i.test(file.name)) {
                    checkWavHeader(file).then(function (okFormat) {
                        if (okFormat) done(true);
                        else done(false, 'compressed/unsupported WAV (e.g. ADPCM) — convert to supported format');
                    });
                } else {
                    done(true);
                }
            })(files[i]);
        }
    }

    function reportBadFiles(bad) {
        if (bad.length === 0) return;
        var lines = bad.slice(0, 3).map(function (b) {
            if (b.reason === 'not an audio file') {
                return b.name + ' — not an audio file';
            }
            return b.name + ' — ' + b.reason;
        }).join('\n');
        if (bad.length > 3) {
            lines += '\n+' + (bad.length - 3) + ' more skipped';
        }
        lines += '\n\nSupported: ' + SUPPORTED_LABEL;
        showImportError('Skipped ' + bad.length + ' file' + (bad.length > 1 ? 's' : ''), lines);
    }

    function showImportError(title, msg, success) {
        var el = document.getElementById('import-error');
        if (!el) return;
        el.textContent = '';
        el.style.borderColor = success ? '#00ff00' : '#ff0000';
        var titleEl = document.createElement('div');
        titleEl.style.cssText = 'color:' + (success ? '#00ff00' : '#ff6666') + ';font-size:0.95rem;margin-bottom:6px';        titleEl.textContent = (success ? '\u2713 ' : '\u2717 ') + title;
        var msgEl = document.createElement('div');
        msgEl.style.cssText = 'color:' + (success ? '#b3ffb3' : '#ffb3b3') + ';font-weight:normal;text-transform:none;letter-spacing:0;font-size:0.8rem;white-space:pre-line';
        msgEl.textContent = msg;
        el.appendChild(titleEl);
        el.appendChild(msgEl);
        el.style.display = 'block';
        clearTimeout(el._hide);
        el._hide = setTimeout(function () { el.style.display = 'none'; }, 8000);
    }

    function openImportDB() {
        return new Promise(function (resolve, reject) {
            if (importDB) { resolve(importDB); return; }
            var req = indexedDB.open('SoundboardImports', 1);
            req.onupgradeneeded = function () {
                var db = req.result;
                if (!db.objectStoreNames.contains('files')) {
                    var store = db.createObjectStore('files', { keyPath: 'id', autoIncrement: true });
                    store.createIndex('category', 'category', { unique: false });
                }
            };
            req.onsuccess = function () {
                importDB = req.result;
                resolve(importDB);
            };
            req.onerror = function () { reject(req.error); };
        });
    }

    function saveImportsToDB(files, catName, buttons) {
        return openImportDB().then(function (db) {
            return new Promise(function (resolve, reject) {
                var tx = db.transaction('files', 'readwrite');
                var store = tx.objectStore('files');
                for (var i = 0; i < files.length; i++) {
                    (function (index) {
                        var req = store.add({ name: files[index].name, data: files[index], category: catName, timestamp: Date.now() });
                        req.onsuccess = function () {
                            if (buttons && buttons[index]) {
                                buttons[index].dataset.dbId = String(req.result);
                                migrateSoundKey(buttons[index], 'local-id:' + req.result);
                            }
                        };
                    })(i);
                }
                tx.oncomplete = function () { resolve(); };
                tx.onerror = tx.onabort = function () { reject(tx.error || new Error('import save failed')); };
            });
        });
    }

    function clearImportDB() {
        return openImportDB().then(function (db) {
            return new Promise(function (resolve, reject) {
                var tx = db.transaction('files', 'readwrite');
                tx.objectStore('files').clear();
                tx.oncomplete = function () { resolve(); };
                tx.onerror = tx.onabort = function () { reject(tx.error || new Error('clear failed')); };
            });
        });
    }

    function restoreImports() {
        openImportDB().then(function (db) {
            var tx = db.transaction('files', 'readonly');
            var req = tx.objectStore('files').getAll();
            req.onsuccess = function () {
                var entries = req.result;
                if (!entries || entries.length === 0) return;
                var groups = {};
                for (var i = 0; i < entries.length; i++) {
                    var e = entries[i];
                    var g = e.category || '📂 MY SOUNDS';
                    if (!groups[g]) groups[g] = [];
                    groups[g].push({ file: e.data, dbId: e.id });
                }
                for (var g in groups) {
                    loadLocalFiles(groups[g], g, true);
                }
            };
        }).catch(function () {});
    }

    function updateSliderModified(el) {
        if (!el || el.disabled) return;
        var modified = el.value !== el.defaultValue;
        el.classList.toggle('modified', modified);
        var resetBtn = el.parentNode.querySelector('.mini-btn');
        if (resetBtn) {
            resetBtn.classList.toggle('reset-active', modified);
        }
    }

    function posX(freq) {
        return (Math.log(freq / minFreq) / Math.log(maxFreq / minFreq)) * (DOM.eqCanvas ? (DOM.eqCanvas.width / (window.devicePixelRatio || 1)) : 200);
    }
    function posY(db) {
        var h = DOM.eqCanvas ? (DOM.eqCanvas.height / (window.devicePixelRatio || 1)) : 100;
        var n = (db + 50) / 100;
        if (n < 0) n = 0;
        if (n > 1) n = 1;
        return h * (1 - n);
    }

    // EQ fun modes state
    let wobbleOn = false;
    let wobbleSpeed = 1;
    let chaosOn = false;


    // Bounded LRU cache for decoded AudioBuffers. Each buffer holds decoded PCM
    // (~10x the source file size), so the budget is by bytes, not clip count.
    let bufferCache = {};
    let bufferCacheBytes = 0;
    let bufferLoads = {};
    var BUFFER_CACHE_MAX_BYTES = 128 * 1024 * 1024;
    let distortionNode = null;
    function bufferBytes(b) {
        return b && b.length ? b.length * (b.numberOfChannels || 1) * 4 : 0;
    }
    function getBuffer(path) {
        if (!Object.prototype.hasOwnProperty.call(bufferCache, path)) return null;
        var b = bufferCache[path];
        delete bufferCache[path];
        bufferCache[path] = b;
        return b;
    }
    function forgetBuffer(path) {
        if (Object.prototype.hasOwnProperty.call(bufferCache, path)) {
            bufferCacheBytes -= bufferBytes(bufferCache[path]);
            if (bufferCacheBytes < 0) bufferCacheBytes = 0;
            delete bufferCache[path];
        }
    }
    function putBuffer(path, buffer) {
        if (Object.prototype.hasOwnProperty.call(bufferCache, path)) forgetBuffer(path);
        bufferCache[path] = buffer;
        bufferCacheBytes += bufferBytes(buffer);
        var keys = Object.keys(bufferCache);
        while (keys.length > 1 && bufferCacheBytes > BUFFER_CACHE_MAX_BYTES) {
            forgetBuffer(keys.shift());
        }
    }
    let limiterNode = null;
    let limiterPort = null;
    let bitcrusherNode = null;
    let bitcrusherPort = null;
    let preGain = null;
    var limiterThreshold = 0;
    var webAudioOk = true;

    function getAudioCtx() {
        if (!audioCtx) {
            try {
                audioCtx = new (window.AudioContext || window.webkitAudioContext)();
                bassFilter = audioCtx.createBiquadFilter();
                bassFilter.type = 'lowshelf';
                bassFilter.frequency.value = 80;
                bassFilter.gain.value = 0;
                masterGain = audioCtx.createGain();
                masterGain.gain.value = parseFloat(DOM.volumeSlider.value);
                eqFilters = [];
                analyser = audioCtx.createAnalyser();
                analyser.fftSize = 2048;
                analyser.smoothingTimeConstant = 0.85;
                analyser.minDecibels = -100;
                analyser.maxDecibels = 0;
                freqDataArray = new Float32Array(analyser.frequencyBinCount);
                distortionNode = audioCtx.createWaveShaper();
                distortionNode.curve = null;
                preGain = audioCtx.createGain();
                preGain.gain.value = 1.0;
                // Limiter will be inserted async via AudioWorklet
                bassFilter.connect(masterGain);
                masterGain.connect(distortionNode);
                distortionNode.connect(analyser);
                analyser.connect(audioCtx.destination);
            } catch (e) {
                webAudioOk = false;
                return null;
            }
            initAudioWorklets();
        }
        if (audioCtx.state === 'suspended') {
            audioCtx.resume().catch(function () {});
        }
        return audioCtx;
    }

    function initAudioWorklets() {
        if (!audioCtx || !audioCtx.audioWorklet) {
            initFallbackLimiter();
            return;
        }
        Promise.all([
            audioCtx.audioWorklet.addModule('brickwall-limiter.js'),
            audioCtx.audioWorklet.addModule('bitcrusher-processor.js')
        ]).then(function () {
            try {
                bitcrusherNode = new AudioWorkletNode(audioCtx, 'bitcrusher-processor');
                bitcrusherPort = bitcrusherNode.port;
                limiterNode = new AudioWorkletNode(audioCtx, 'brickwall-limiter');
                limiterPort = limiterNode.port;
                distortionNode.disconnect(analyser);
                distortionNode.connect(bitcrusherNode);
                bitcrusherNode.connect(preGain);
                preGain.connect(limiterNode);
                limiterNode.connect(analyser);
                limiterPort.postMessage({ threshold: limiterThreshold });
            } catch (e) {
                initFallbackLimiter();
            }
        }).catch(function () {
            initFallbackLimiter();
        });
    }

    function initFallbackLimiter() {
        try {
            var fallback = audioCtx.createDynamicsCompressor();
            fallback.threshold.value = limiterThreshold;
            fallback.knee.value = 0;
            fallback.ratio.value = 20;
            fallback.attack.value = 0.001;
            fallback.release.value = 0.05;
            distortionNode.disconnect(analyser);
            distortionNode.connect(preGain);
            preGain.connect(fallback);
            fallback.connect(analyser);
            limiterNode = fallback;
            limiterPort = null;
            bitcrusherNode = null;
            bitcrusherPort = null;
        } catch (e) {}
    }

    function start() {
        var data = window.SOUND_CONFIG;

        if (!data || Object.keys(data).length === 0) {
            DOM.loading.textContent = '⚠ ERROR: Failed to load sounds. Check config.js ⚠';
            return;
        }

        DOM.loading.style.display = 'none';
        DOM.controlsBar.style.display = 'flex';
        document.getElementById('controls-drawer').classList.add('open');
        DOM.hideControlsBtn.textContent = '▼';
        DOM.hideControlsBtn.title = 'Hide controls';
        buildSoundboard(data);
        bindControls();
    }

    function createCategoryToggle(catEl, gridEl, catName) {
        var btnEl = document.createElement('button');
        btnEl.className = 'cat-toggle';
        btnEl.textContent = 'DISABLE';
        btnEl.title = 'Disable this category';

        try {
            var dc = JSON.parse(localStorage.getItem('disabledCategories') || '[]');
            if (dc.indexOf(catName) !== -1) {
                catEl.classList.add('cat-disabled');
                btnEl.textContent = 'ENABLE';
                btnEl.classList.add('enable-state');
                gridEl.style.display = 'none';
            }
        } catch (e) {}

        btnEl.onclick = function (e) {
            e.stopPropagation();
            catEl.classList.toggle('cat-disabled');
            var isDisabled = catEl.classList.contains('cat-disabled');
            this.textContent = isDisabled ? 'ENABLE' : 'DISABLE';
            this.classList.toggle('enable-state', isDisabled);
            gridEl.style.display = isDisabled ? 'none' : '';
            if (isDisabled) {
                DOM.soundboard.appendChild(catEl);
            } else {
                var disabled = DOM.soundboard.querySelectorAll('.category-container.cat-disabled');
                if (disabled.length > 0) {
                    DOM.soundboard.insertBefore(catEl, disabled[0]);
                } else {
                    DOM.soundboard.appendChild(catEl);
                }
            }
            try {
                var arr = JSON.parse(localStorage.getItem('disabledCategories') || '[]');
                var idx = arr.indexOf(catName);
                if (isDisabled && idx === -1) arr.push(catName);
                else if (!isDisabled && idx !== -1) arr.splice(idx, 1);
                localStorage.setItem('disabledCategories', JSON.stringify(arr));
            } catch (e) {}
            filterSounds();
        };
        return btnEl;
    }

    function buildSoundboard(data) {
        var total = 0;
        var firstCat = null;

        for (var folderName in data) {
            if (!data.hasOwnProperty(folderName)) continue;
            var files = data[folderName];
            total += files.length;

            var category = document.createElement('div');
            category.className = 'category-container';

            var title = document.createElement('h2');
            title.className = 'category-title';

            var titleLeft = document.createElement('span');
            titleLeft.className = 'category-title-left';

            var collapseIcon = document.createElement('span');
            collapseIcon.className = 'collapse-icon';
            collapseIcon.textContent = '▼';

            var titleText = document.createElement('span');
            titleText.className = 'category-title-text';
            titleText.textContent = folderName;

            titleLeft.appendChild(collapseIcon);
            titleLeft.appendChild(titleText);

            var countSpan = document.createElement('span');
            countSpan.className = 'folder-count';
            countSpan.textContent = '[' + files.length + ' sounds]';

            var grid = document.createElement('div');
            grid.className = 'buttons-grid collapsed';

            category._files = files;
            category._loaded = false;

            title.appendChild(titleLeft);
            title.appendChild(countSpan);
            category.appendChild(title);

            category.addEventListener('click', function (e) {
                if (!e.target.closest('.category-title')) return;
                var cat = e.currentTarget;
                var g = cat.querySelector('.buttons-grid');
                var t = cat.querySelector('.category-title');
                t.classList.toggle('collapsed');
                g.classList.toggle('collapsed');

                if (!cat._loaded && !g.classList.contains('collapsed')) {
                    cat._loaded = true;
                    populateCategoryGrid(cat);
                }
            });

            category.appendChild(grid);
            DOM.soundboard.appendChild(category);
            if (!firstCat) firstCat = category;

            // Category enable/disable toggle
            title.appendChild(createCategoryToggle(category, grid, folderName));
        }

        // Move disabled categories to bottom
        var allCats = Array.prototype.slice.call(DOM.soundboard.children);
        var enabled = allCats.filter(function (c) { return !c.classList.contains('cat-disabled'); });
        var disabled = allCats.filter(function (c) { return c.classList.contains('cat-disabled'); });
        enabled.concat(disabled).forEach(function (c) { DOM.soundboard.appendChild(c); });

        baseTotal = total;
        updateTotalCount();

        if (firstCat) {
            var g = firstCat.querySelector('.buttons-grid');
            var t = firstCat.querySelector('.category-title');
            t.classList.remove('collapsed');
            g.classList.remove('collapsed');
            firstCat._loaded = true;
            populateCategoryGrid(firstCat);
        }
    }

    function startRenameSound(btn, onEditClick) {
        if (!btn.isConnected || btn.querySelector('.rename-input')) return;
        var nameSpan = btn.querySelector('.sound-name');
        if (!nameSpan) return;
        var input = document.createElement('input');
        input.className = 'rename-input';
        input.type = 'text';
        input.value = nameSpan.textContent;
        input.maxLength = 40;
        input.autocomplete = 'off';
        input.spellcheck = false;
        input.setAttribute('aria-label', 'Rename "' + nameSpan.textContent + '"');
        var resetBtn = document.createElement('button');
        resetBtn.className = 'rename-reset';
        resetBtn.type = 'button';
        resetBtn.textContent = 'RESET';
        resetBtn.title = 'Reset name to default';
        resetBtn.setAttribute('aria-label', 'Reset name to default');
        var wrap = document.createElement('div');
        wrap.className = 'rename-box';
        wrap.appendChild(input);
        wrap.appendChild(resetBtn);
        var done = false;
        function finish(save) {
            if (done) return;
            done = true;
            var value = input.value.trim();
            wrap.remove();
            btn.classList.remove('renaming');
            if (save && value) saveSoundName(btn, value);
        }
        input.addEventListener('keydown', function (e) {
            e.stopPropagation();
            if (e.key === 'Enter') {
                e.preventDefault();
                finish(true);
            } else if (e.key === 'Escape') {
                e.preventDefault();
                finish(false);
            }
        });
        input.addEventListener('blur', function (e) {
            if (e.relatedTarget === resetBtn) return;
            finish(true);
        });
        input.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
        input.addEventListener('click', function (e) {
            e.stopPropagation();
            if (onEditClick) onEditClick();
        });
        resetBtn.addEventListener('pointerdown', function (e) {
            e.preventDefault();
            e.stopPropagation();
        });
        resetBtn.addEventListener('click', function (e) {
            e.stopPropagation();
            input.value = btn.dataset.originalName || '';
            finish(true);
        });
        resetBtn.addEventListener('keydown', function (e) { e.stopPropagation(); });
        btn.appendChild(wrap);
        btn.classList.add('renaming');
        input.focus();
        input.select();
    }

    // Builds a fully-wired sound button shared by online and imported sounds.
    // opts: { name, path, fileName?, fileSize?, isLocal, favKey? }
    function createSoundButton(opts) {
        var btn = document.createElement('button');
        btn.className = 'sound-btn';
        btn.dataset.originalName = opts.name;
        btn.dataset.search = opts.name;
        btn.dataset.path = opts.path;
        btn.dataset.favKey = opts.favKey || opts.path;
        if (opts.fileName) btn.dataset.fileName = opts.fileName;
        if (opts.isLocal) btn.dataset.local = '1';

        var nameSpan = document.createElement('span');
        nameSpan.className = 'sound-name';
        btn.appendChild(nameSpan);
        applySoundName(btn);

        if (opts.fileSize && opts.fileSize > 0) {
            var sizeText = document.createElement('span');
            sizeText.className = 'file-size';
            var fs = opts.fileSize;
            if (fs < 1024) sizeText.textContent = fs + ' B';
            else if (fs < 1048576) sizeText.textContent = (fs / 1024).toFixed(0) + ' KB';
            else sizeText.textContent = (fs / 1048576).toFixed(1) + ' MB';
            btn.appendChild(sizeText);
        }

        var stopBtn = document.createElement('button');
        stopBtn.className = 'stop-single-btn';
        stopBtn.textContent = '✕';
        stopBtn.title = 'Stop this sound';
        btn.appendChild(stopBtn);

        var loopBtn = document.createElement('button');
        loopBtn.className = 'loop-btn';
        loopBtn.innerHTML = '<svg viewBox="0 0 20 20" width="20" height="20" fill="currentColor"><path d="M15.5 2.5A1 1 0 0 1 16 4v3a1 1 0 0 1-1 1h-3a1 1 0 0 1 0-2h1.2A5.5 5.5 0 0 0 4.9 6.6a1 1 0 1 1-1.8-.8A7.5 7.5 0 0 1 15.5 4V3.5a1 1 0 0 1 1-1zM3.5 17A1 1 0 0 1 3 15.5v-3A1 1 0 0 1 4 11.5h3a1 1 0 0 1 0 2H5.8A5.5 5.5 0 0 0 15.1 13a1 1 0 0 1 1.8.8A7.5 7.5 0 0 1 4.5 16v.5a1 1 0 0 1-1 1z"/></svg>';
        loopBtn.title = 'Toggle loop';
        loopBtn.dataset.loop = 'false';
        btn.appendChild(loopBtn);

        var favBtn = document.createElement('button');
        favBtn.className = 'fav-btn';
        btn.appendChild(favBtn);

        if (opts.isLocal) {
            var delBtn = document.createElement('button');
            delBtn.className = 'delete-single-btn';
            delBtn.textContent = 'REMOVE';
            delBtn.title = 'Delete this sound';
            btn.appendChild(delBtn);
        }

        var progressTrack = document.createElement('span');
        progressTrack.className = 'progress-track';
        var progressFill = document.createElement('span');
        progressFill.className = 'progress-fill';
        progressTrack.appendChild(progressFill);
        btn.appendChild(progressTrack);

        var skipBack = document.createElement('button');
        skipBack.className = 'skip-btn skip-back';
        skipBack.textContent = '-10';
        skipBack.title = 'Skip back 10s';
        btn.appendChild(skipBack);

        var skipForward = document.createElement('button');
        skipForward.className = 'skip-btn skip-forward';
        skipForward.textContent = '+10';
        skipForward.title = 'Skip forward 10s';
        btn.appendChild(skipForward);

        if (!opts.isLocal) {
            var downloadBtn = document.createElement('a');
            downloadBtn.className = 'download-btn';
            downloadBtn.innerHTML = '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor"><path d="M8 1a.5.5 0 0 1 .5.5v7.793l2.646-2.647a.5.5 0 0 1 .708.708l-3.5 3.5a.5.5 0 0 1-.708 0l-3.5-3.5a.5.5 0 1 1 .708-.708L7.5 9.293V1.5A.5.5 0 0 1 8 1z"/><path d="M1 11.5a.5.5 0 0 1 .5.5v2a.5.5 0 0 0 .5.5h12a.5.5 0 0 0 .5-.5v-2a.5.5 0 0 1 1 0v2a1.5 1.5 0 0 1-1.5 1.5H2a1.5 1.5 0 0 1-1.5-1.5v-2a.5.5 0 0 1 .5-.5z"/></svg>';
            downloadBtn.href = opts.path;
            downloadBtn.download = opts.fileName || opts.name;
            downloadBtn.title = 'Download';
            btn.appendChild(downloadBtn);
        }

        var holdTimer = null;
        var holdStart = null;
        var holdFired = false;
        function cancelHold() {
            if (holdTimer) {
                clearTimeout(holdTimer);
                holdTimer = null;
            }
            holdStart = null;
        }
        btn.addEventListener('pointerdown', function (e) {
            if (btn.classList.contains('renaming') || e.target.closest('.stop-single-btn, .loop-btn, .fav-btn, .delete-single-btn, .download-btn, .skip-btn, .rename-input')) return;
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            cancelHold();
            holdFired = false;
            holdStart = { x: e.clientX, y: e.clientY };
            holdTimer = setTimeout(function () {
                holdTimer = null;
                holdStart = null;
                if (!btn.isConnected) return;
                holdFired = true;
                startRenameSound(btn, function () { holdFired = false; });
            }, 600);
        });
        btn.addEventListener('pointermove', function (e) {
            if (!holdTimer || !holdStart) return;
            if (Math.abs(e.clientX - holdStart.x) >= 4 || Math.abs(e.clientY - holdStart.y) >= 4) cancelHold();
        });
        btn.addEventListener('pointerup', function () {
            cancelHold();
            if (holdFired) setTimeout(function () { holdFired = false; }, 400);
        });
        btn.addEventListener('pointercancel', function () {
            cancelHold();
            holdFired = false;
        });
        btn.addEventListener('pointerleave', cancelHold);
        btn.addEventListener('contextmenu', function (e) {
            if (holdTimer || holdFired || btn.classList.contains('renaming')) e.preventDefault();
        });

        btn.addEventListener('click', function (e) {
            if (e.target.closest('.download-btn')) return;
            if (e.target.closest('.rename-input')) return;
            if (holdFired) { holdFired = false; return; }
            if (e.target.closest('.fav-btn')) { toggleFavorite(this); return; }
            if (e.target.closest('.stop-single-btn')) { stopSingle(this); return; }
            if (e.target.closest('.delete-single-btn')) { deleteLocalSound(this); return; }
            if (e.target.closest('.loop-btn')) {
                if (!paintLoopDrag) toggleLoop(this, this.querySelector('.loop-btn'));
                paintLoopDrag = false;
                paintPlayDrag = false;
                return;
            }
            if (e.target.classList.contains('skip-back')) { skipSound(this, -10); return; }
            if (e.target.classList.contains('skip-forward')) { skipSound(this, 10); return; }
            if (paintPlayDrag) { paintPlayDrag = false; return; }
            playSound(this.dataset.path, this);
        });
        setFavoriteButtonState(btn);

        return btn;
    }

    function populateCategoryGrid(category) {
        var files = category._files;
        var grid = category.querySelector('.buttons-grid');
        var folderName = category.querySelector('.category-title-text').textContent;

        files.forEach(function (file) {
            var fileName = file, fileSize = 0;
            if (Array.isArray(file)) { fileName = file[0]; fileSize = file[1] || 0; }
            else if (typeof file === 'object') { fileName = file.name || ''; fileSize = file.size || 0; }

            var audioPath = 'audio/' + folderName + '/' + fileName;
            var cleanName = fileName.replace(/\.[^/.]+$/, '').replace(/_/g, ' ');

            var btn = createSoundButton({
                name: cleanName,
                path: audioPath,
                fileName: fileName,
                fileSize: fileSize,
                isLocal: false
            });

            allSounds.push(audioPath);
            grid.appendChild(btn);
        });
    }

    function loadAllCategories() {
        var cats = document.querySelectorAll('.category-container');
        for (var i = 0; i < cats.length; i++) {
            var cat = cats[i];
            if (!cat._loaded) {
                cat._loaded = true;
                populateCategoryGrid(cat);
            }
        }
    }

    function bindControls() {
        DOM.randomBtn.addEventListener('click', function () {
            loadAllCategories();
            var disabledCats = [];
            try { disabledCats = JSON.parse(localStorage.getItem('disabledCategories') || '[]'); } catch (e) {}
            var buttons = DOM.soundboard.querySelectorAll('.sound-btn');
            var btnByPath = {};
            for (var bi = 0; bi < buttons.length; bi++) {
                btnByPath[buttons[bi].dataset.path] = buttons[bi];
            }
            var available = [];
            for (var si = 0; si < allSounds.length; si++) {
                var p = allSounds[si];
                var parts = p.split('/');
                if (parts[0] === 'audio') {
                    if (disabledCats.indexOf(parts[1]) === -1) available.push(p);
                } else {
                    var btn = btnByPath[p];
                    if (btn && !btn.closest('.cat-disabled')) available.push(p);
                }
            }
            if (available.length > 0) {
                var path = available[Math.floor(Math.random() * available.length)];
                playSound(path, btnByPath[path] || DOM.randomBtn);
            }
        });

        DOM.stopBtn.addEventListener('click', stopAll);
        var cbStopBtn = document.getElementById('cb-stop-btn');
        if (cbStopBtn) cbStopBtn.addEventListener('click', stopAll);

        DOM.volumeSlider.addEventListener('input', function () {
            updateSliderModified(this);
            var vol = parseFloat(DOM.volumeSlider.value);
            if (masterGain) {
                masterGain.gain.value = vol;
            }
            for (var i = 0; i < activeAudios.length; i++) {
                if (activeAudios[i].audio) {
                    activeAudios[i].audio.volume = vol;
                }
            }
        });

        var boostSlider = document.getElementById('boost-slider');
        var boostVal = document.getElementById('boost-value');

        if (boostSlider && boostVal) {
            boostSlider.addEventListener('input', function () {
                updateSliderModified(this);
                boostVal.textContent = parseFloat(this.value).toFixed(1);
                if (preGain) preGain.gain.value = parseFloat(this.value);
            });
        }

        var bitcrushSlider = document.getElementById('bitcrush-slider');
        var bitcrushVal = document.getElementById('bitcrush-value');
        var bitcrushReset = document.getElementById('bitcrush-reset');
        if (bitcrushSlider && bitcrushVal) {
            bitcrushSlider.addEventListener('input', function () {
                updateSliderModified(this);
                bitcrushVal.textContent = this.value;
                if (bitcrusherPort) {
                    bitcrusherPort.postMessage({ crush: parseInt(this.value) });
                }
            });
            if (bitcrushReset) {
                bitcrushReset.addEventListener('click', function () {
                    bitcrushSlider.value = '0';
                    bitcrushVal.textContent = '0';
                    updateSliderModified(bitcrushSlider);
                    if (bitcrusherPort) {
                        bitcrusherPort.postMessage({ crush: 0 });
                    }
                });
            }
        }

        DOM.speedSlider.addEventListener('input', function () {
            updateSliderModified(this);
            DOM.speedValue.textContent = parseFloat(DOM.speedSlider.value).toFixed(2);
            updateActiveRates();
        });
        DOM.speedReset.addEventListener('click', function () {
            DOM.speedSlider.value = '1';
            DOM.speedValue.textContent = '1.00';
            updateActiveRates();
            updateSliderModified(DOM.speedSlider);
        });

        DOM.pitchSlider.addEventListener('input', function () {
            updateSliderModified(this);
            DOM.pitchValue.textContent = parseInt(DOM.pitchSlider.value) + '¢';
            updateActiveRates();
        });
        DOM.pitchReset.addEventListener('click', function () {
            DOM.pitchSlider.value = '0';
            DOM.pitchValue.textContent = '0¢';
            updateActiveRates();
            updateSliderModified(DOM.pitchSlider);
        });

        function makeDistortionCurve(amount) {
            var samples = 256;
            var curve = new Float32Array(samples);
            var k = amount / 100 * 200;
            for (var i = 0; i < samples; i++) {
                var x = (i * 2) / samples - 1;
                curve[i] = ((Math.PI + k) * x) / (Math.PI + k * Math.abs(x));
            }
            return curve;
        }

        function updateLimiter() {
            if (limiterPort) {
                limiterPort.postMessage({ threshold: limiterThreshold });
            } else if (limiterNode) {
                limiterNode.threshold.value = limiterThreshold;
            }
        }

        DOM.distSlider.addEventListener('input', function () {
            updateSliderModified(this);
            var val = parseInt(DOM.distSlider.value);
            DOM.distValue.textContent = val;
            if (distortionNode) {
                distortionNode.curve = val > 0 ? makeDistortionCurve(val) : null;
            }
        });
        DOM.distReset.addEventListener('click', function () {
            DOM.distSlider.value = '0';
            DOM.distValue.textContent = '0';
            if (distortionNode) distortionNode.curve = null;
            updateSliderModified(DOM.distSlider);
        });

        DOM.bassBtn.addEventListener('click', function () {
            bassBoostOn = !bassBoostOn;
            DOM.bassBtn.classList.toggle('active', bassBoostOn);
            DOM.bassBtn.textContent = bassBoostOn ? '💥 BASS' : '🔊 BASS';
            if (bassFilter) {
                bassFilter.gain.value = bassBoostOn ? 28 : 0;
            }
        });

        DOM.eqBtn.addEventListener('click', function () {
            if (DOM.eqPanel.style.display === 'none') {
                if (!eqBuilt) {
                    buildEqPanel();
                    eqBuilt = true;
                } else {
                    startEqAnimation();
                }
                DOM.eqPanel.style.display = 'block';
                DOM.eqBtn.classList.add('active');
                resizeEqCanvas();
                // Route audio through the EQ chain now that the panel is open
                enableEqChain();
            } else {
                DOM.eqPanel.style.display = 'none';
                DOM.eqBtn.classList.remove('active');
                stopEqAnimation();
                // Bypass the EQ so it no longer affects playback (settings kept)
                disableEqChain();
            }
        });

        DOM.eqReset.addEventListener('click', function () {
            wobbleOn = false; chaosOn = false;
            if (DOM.eqWobble) DOM.eqWobble.classList.remove('active');
            if (DOM.eqChaos) DOM.eqChaos.classList.remove('active');
            if (DOM.wobbleRow) DOM.wobbleRow.style.display = 'none';
            if (DOM.eqExtras) DOM.eqExtras.style.display = 'none';
            // Preserve the Q of the selected band (Q has its own reset button)
            var savedQ = 5;
            if (selectedBand >= 0 && selectedBand < eqBands.length) {
                savedQ = eqBands[selectedBand].q;
            }
            eqBands.forEach(function (b) {
                if (b.filter) try { b.filter.disconnect(); } catch (e) {}
            });
            eqBands = [];
            eqFilters = [];
            // Leave one default dot so audio always routes through the EQ chain,
            // carrying over the preserved Q value
            addEqBand(1000, 0);
            if (eqBands[0]) {
                eqBands[0].q = savedQ;
                if (eqBands[0].filter) eqBands[0].filter.Q.value = savedQ;
            }
            selectedBand = 0;
            if (DOM.eqQRow) {
                DOM.eqQRow.style.display = 'flex';
                DOM.eqQSlider.value = Math.max(1, Math.min(100, Math.round(savedQ * 10)));
                DOM.eqQVal.textContent = savedQ.toFixed(1);
            }
        });

        DOM.autoPitchSpeed = document.getElementById('auto-pitch-speed');
        DOM.autoPitchSpeedVal = document.getElementById('auto-pitch-speed-val');
        DOM.pitchSpeedWrap = document.getElementById('pitch-speed-wrap');
        DOM.autoPitchModeBtn = document.getElementById('auto-pitch-mode');

        DOM.autoPitchBtn.addEventListener('click', function () {
            autoPitchOn = !autoPitchOn;
            DOM.autoPitchBtn.classList.toggle('active', autoPitchOn);
            if (DOM.pitchSpeedWrap) DOM.pitchSpeedWrap.style.display = autoPitchOn ? 'inline-flex' : 'none';
            DOM.pitchSlider.disabled = autoPitchOn;
            if (autoPitchOn) {
                DOM.pitchSlider.classList.remove('modified');
                startAutoPitch();
            } else {
                stopAutoPitch();
                updateSliderModified(DOM.pitchSlider);
            }
        });
        if (DOM.autoPitchSpeed) {
            DOM.autoPitchSpeed.addEventListener('input', function () {
                updateSliderModified(this);
                autoPitchSpeed = parseInt(this.value);
                if (DOM.autoPitchSpeedVal) DOM.autoPitchSpeedVal.textContent = this.value;
            });
        }
        if (DOM.autoPitchModeBtn) {
            DOM.autoPitchModeBtn.addEventListener('click', function () {
                autoPitchMode = (autoPitchMode + 1) % autoPitchModes.length;
                this.textContent = autoPitchModes[autoPitchMode];
            });
        }

        var savedLoops = null;
        DOM.unloopBtn.addEventListener('click', function () {
            var loopedBtns = document.querySelectorAll('.loop-btn.loop-active');
            if (loopedBtns.length > 0) {
                savedLoops = [];
                for (var i = 0; i < loopedBtns.length; i++) {
                    var lb = loopedBtns[i];
                    savedLoops.push(lb.parentNode);
                    lb.classList.remove('loop-active');
                    lb.parentNode.dataset.loop = 'false';
                }
                for (var j = 0; j < activeAudios.length; j++) {
                    var entry = activeAudios[j];
                    if (entry.el.dataset.loop === 'false') {
                        if (entry.source) entry.source.loop = false;
                        if (entry.audio) entry.audio.loop = false;
                    }
                }
                DOM.unloopBtn.classList.add('active');
                var ulLabel = DOM.unloopBtn.querySelector('.unloop-label');
                if (ulLabel) ulLabel.textContent = 'OFF';
            } else if (savedLoops) {
                for (var i = 0; i < savedLoops.length; i++) {
                    var btn = savedLoops[i];
                    var lb = btn.querySelector('.loop-btn');
                    if (lb) {
                        lb.classList.add('loop-active');
                        btn.dataset.loop = 'true';
                    }
                }
                for (var j = 0; j < activeAudios.length; j++) {
                    var entry = activeAudios[j];
                    if (entry.el.dataset.loop === 'true') {
                        if (entry.source) entry.source.loop = true;
                        if (entry.audio) entry.audio.loop = true;
                    }
                }
                savedLoops = null;
                DOM.unloopBtn.classList.remove('active');
                var ulLabel = DOM.unloopBtn.querySelector('.unloop-label');
                if (ulLabel) ulLabel.textContent = 'ON';
            }
        });

        var resetAllBtn = document.getElementById('reset-all-btn');
        if (resetAllBtn) {
            resetAllBtn.addEventListener('click', function () {
                DOM.speedSlider.value = '1';
                DOM.speedValue.textContent = '1.00';
                updateSliderModified(DOM.speedSlider);

                DOM.pitchSlider.value = '0';
                DOM.pitchValue.textContent = '0¢';
                updateSliderModified(DOM.pitchSlider);
                updateActiveRates();

                DOM.distSlider.value = '0';
                DOM.distValue.textContent = '0';
                updateSliderModified(DOM.distSlider);
                if (distortionNode) distortionNode.curve = null;

                var limiterSlider = document.getElementById('limiter-slider');
                if (limiterSlider) {
                    limiterSlider.value = '0';
                    updateSliderModified(limiterSlider);
                    limiterThreshold = 0;
                    if (DOM.limiterValue) DOM.limiterValue.textContent = '0.0';
                    updateLimiter();
                }

                if (boostSlider) {
                    boostSlider.value = '1';
                    updateSliderModified(boostSlider);
                    boostVal.textContent = '1.0';
                    if (preGain) preGain.gain.value = 1;
                }

                if (bitcrushSlider) {
                    bitcrushSlider.value = '0';
                    updateSliderModified(bitcrushSlider);
                    bitcrushVal.textContent = '0';
                    if (bitcrusherPort) bitcrusherPort.postMessage({ crush: 0 });
                }

                // Bass boost off
                if (bassBoostOn) {
                    bassBoostOn = false;
                    DOM.bassBtn.classList.remove('active');
                    DOM.bassBtn.textContent = '🔊 BASS';
                    if (bassFilter) bassFilter.gain.value = 0;
                }

                // Auto pitch off
                if (autoPitchOn) {
                    autoPitchOn = false;
                    DOM.autoPitchBtn.classList.remove('active');
                    if (DOM.pitchSpeedWrap) DOM.pitchSpeedWrap.style.display = 'none';
                    DOM.pitchSlider.disabled = false;
                    stopAutoPitch();
                    updateSliderModified(DOM.pitchSlider);
                    if (DOM.autoPitchSpeed) {
                        DOM.autoPitchSpeed.value = '1';
                        updateSliderModified(DOM.autoPitchSpeed);
                        if (DOM.autoPitchSpeedVal) DOM.autoPitchSpeedVal.textContent = '1';
                        autoPitchSpeed = 1;
                    }
                    if (DOM.autoPitchModeBtn) {
                        autoPitchMode = 0;
                        DOM.autoPitchModeBtn.textContent = 'RND';
                    }
                }

                // Note: EQ settings are intentionally left untouched by RESET ALL
            });
        }

        DOM.hideControlsBtn.addEventListener('click', function () {
            var drawer = document.getElementById('controls-drawer');
            var isOpen = drawer.classList.toggle('open');
            DOM.hideControlsBtn.textContent = isOpen ? '▼' : '▲';
            DOM.hideControlsBtn.title = isOpen ? 'Hide controls' : 'Show controls';
            if (isOpen) setTimeout(function () { startLimiterMeter(); }, 50);
            else stopLimiterMeter();
        });

        DOM.searchInput.addEventListener('input', function () {
            loadAllCategories();
            filterSounds();
        });

        if (DOM.favFilterBtn) {
            DOM.favFilterBtn.addEventListener('click', function () {
                favOnly = !favOnly;
                if (favOnly) loadAllCategories();
                updateFavoriteFilterUI();
                filterSounds();
            });
        }
        updateFavoriteFilterUI();

        var backBtn = document.getElementById('back-to-top');
        backBtn.addEventListener('click', function () {
            window.scrollTo({ top: 0, behavior: 'smooth' });
        });
        window.addEventListener('scroll', function () {
            if (window.scrollY > 300) {
                backBtn.classList.add('visible');
            } else {
                backBtn.classList.remove('visible');
            }
        });

        document.addEventListener('keydown', function (e) {
            var tag = e.target && e.target.tagName;
            if (e.code === 'Space' && tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT' && !(e.target && e.target.isContentEditable)) {
                e.preventDefault();
                DOM.randomBtn.click();
            }
        });

        // Painting: drag across buttons to quickly toggle loops or play multiple sounds
        DOM.soundboard.addEventListener('pointerdown', function (e) {
            pointerStart = { x: e.clientX, y: e.clientY };
            var lb = e.target.closest('.loop-btn');
            if (lb) {
                paintLooping = { startBtn: lb.parentNode };
                paintLoopDrag = false;
                return;
            }
            if (e.target.closest('.stop-single-btn, .download-btn, .skip-btn, .fav-btn, .rename-input')) return;
            var sb = e.target.closest('.sound-btn');
            if (sb) {
                paintPlaying = { startBtn: sb };
                paintPlayDrag = false;
            }
        });
        DOM.soundboard.addEventListener('pointermove', function (e) {
            if (!pointerStart) return;
            if (!paintLoopDrag && !paintPlayDrag) {
                var dx = e.clientX - pointerStart.x;
                var dy = e.clientY - pointerStart.y;
                if (Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
            }
            var el = document.elementFromPoint(e.clientX, e.clientY);
            if (!el) return;
            var sb = el.closest('.sound-btn');
            if (!sb) return;
            if (paintLooping) {
                if (!paintLoopDrag) {
                    paintLoopDrag = true;
                    toggleLoop(paintLooping.startBtn, paintLooping.startBtn.querySelector('.loop-btn'));
                }
                var loopBtn = sb.querySelector('.loop-btn');
                if (loopBtn && !loopBtn.classList.contains('loop-active')) {
                    toggleLoop(sb, loopBtn);
                }
            }
            if (paintPlaying) {
                if (!paintPlayDrag) {
                    paintPlayDrag = true;
                    playSound(paintPlaying.startBtn.dataset.path, paintPlaying.startBtn);
                }
                if (sb !== paintPlaying.startBtn && !sb.dataset._painted) {
                    sb.dataset._painted = '1';
                    playSound(sb.dataset.path, sb);
                }
            }
        });
        DOM.soundboard.addEventListener('pointerup', function (e) {
            if (paintLooping) {
                paintLooping = null;
            }
            if (paintPlaying) {
                var painted = DOM.soundboard.querySelectorAll('.sound-btn[data-_painted]');
                for (var pi = 0; pi < painted.length; pi++) {
                    painted[pi].removeAttribute('data-_painted');
                }
                paintPlaying = null;
            }
            pointerStart = null;
            setTimeout(function () { paintLoopDrag = false; paintPlayDrag = false; }, 0);
        });

        window.addEventListener('resize', function () {
            if (DOM.eqPanel.style.display !== 'none') {
                resizeEqCanvas();
            }
            if (DOM.limiterMeter) resizeLimiterMeter();
        });

        // LOAD button: show popup with files/folder choice
        var loadPopup = document.getElementById('load-popup');
        DOM.loadBtn.addEventListener('click', function (e) {
            e.stopPropagation();
            loadPopup.style.display = loadPopup.style.display === 'none' ? 'flex' : 'none';
        });
        document.addEventListener('click', function () {
            loadPopup.style.display = 'none';
        });
        loadPopup.addEventListener('click', function (e) {
            e.stopPropagation();
        });

        function createFileInput(mode) {
            var inp = document.createElement('input');
            inp.type = 'file';
            inp.style.display = 'none';
            if (mode === 'folder') {
                inp.setAttribute('directory', '');
                inp.setAttribute('webkitdirectory', '');
            } else {
                inp.setAttribute('multiple', '');
                inp.setAttribute('accept', 'audio/*');
            }
            inp.addEventListener('change', function () {
                var files = this.files;
                if (!files || files.length === 0) return;
                var all = Array.prototype.slice.call(files);
                filterValidAudioFiles(all, function (okFiles, bad) {
                    reportBadFiles(bad);
                    if (okFiles.length === 0) {
                        document.body.removeChild(inp);
                        return;
                    }
                    if (mode === 'folder') {
                        // Group files by subfolder to create separate categories
                        var groups = {};
                        for (var gi = 0; gi < okFiles.length; gi++) {
                            var relPath = okFiles[gi].webkitRelativePath || '';
                            var parts = relPath.split('/');
                            var grpName = parts.length > 1 ? parts[0] : '📂 ROOT';
                            if (!groups[grpName]) groups[grpName] = [];
                            groups[grpName].push(okFiles[gi]);
                        }
                        for (var grp in groups) {
                            loadLocalFiles(groups[grp], grp);
                        }
                    } else {
                        loadLocalFiles(okFiles, '📂 MY SOUNDS');
                    }
                    document.body.removeChild(inp);
                });
            });
            document.body.appendChild(inp);
            inp.click();
        }

        document.getElementById('load-files-opt').addEventListener('click', function () {
            loadPopup.style.display = 'none';
            createFileInput('files');
        });
        document.getElementById('load-folder-opt').addEventListener('click', function () {
            loadPopup.style.display = 'none';
            createFileInput('folder');
        });
        document.getElementById('load-export-all-opt').addEventListener('click', function () {
            loadPopup.style.display = 'none';
            exportAllSoundData();
        });
        document.getElementById('load-import-all-opt').addEventListener('click', function () {
            loadPopup.style.display = 'none';
            var inp = document.createElement('input');
            inp.type = 'file';
            inp.accept = '.json,application/json';
            inp.style.display = 'none';
            inp.addEventListener('change', function () {
                var file = this.files && this.files[0];
                if (file) importAllDataFile(file);
                inp.remove();
            });
            document.body.appendChild(inp);
            inp.click();
        });
        document.getElementById('load-clear-opt').addEventListener('click', function () {
            loadPopup.style.display = 'none';
            clearImportDB().then(function () {
                // Remove all imported categories from the DOM
                var locals = document.querySelectorAll('.category-container[id^="local-cat-"]');
                for (var i = 0; i < locals.length; i++) {
                    teardownCategory(locals[i]);
                    locals[i].remove();
                }
                updateTotalCount();
            }).catch(function () {
                showImportError('Could not clear imports', 'Browser storage could not be cleared. Refresh and try again.');
            });
        });

        // Drag and drop: walk dropped entries recursively
        var dropZone = document.getElementById('drop-zone');

        function walkEntry(entry, catName, callback, done) {
            done = done || function () {};
            if (entry.isFile) {
                entry.file(function (file) {
                    if (isSupportedAudioFile(file)) callback(file, catName);
                    done();
                }, function () { done(); });
            } else if (entry.isDirectory) {
                var dirName = entry.name || catName;
                var reader = entry.createReader();
                var allEntries = [];
                function readBatch() {
                    reader.readEntries(function (entries) {
                        if (entries.length === 0) {
                            var pendingChildren = allEntries.length;
                            if (pendingChildren === 0) { done(); return; }
                            allEntries.forEach(function (e) {
                                walkEntry(e, dirName, callback, function () {
                                    if (--pendingChildren === 0) done();
                                });
                            });
                        } else {
                            allEntries = allEntries.concat(Array.prototype.slice.call(entries));
                            readBatch();
                        }
                    }, function () { done(); });
                }
                readBatch();
            } else {
                done();
            }
        }

        function handleDrop(items) {
            var pending = [];
            var pendingWalk = 0;

            function finishDrop() {
                if (pending.length === 0) return;
                var catMap = {};
                var files = [];
                for (var pi = 0; pi < pending.length; pi++) {
                    catMap[pending[pi].file] = pending[pi].catName;
                    files.push(pending[pi].file);
                }
                filterValidAudioFiles(files, function (okFiles, bad) {
                    reportBadFiles(bad);
                    if (okFiles.length === 0) return;
                    var groups = {};
                    for (var oi = 0; oi < okFiles.length; oi++) {
                        var f = okFiles[oi];
                        var gn = catMap[f] || '📂 MY SOUNDS';
                        if (!groups[gn]) groups[gn] = [];
                        groups[gn].push(f);
                    }
                    for (var gn in groups) {
                        loadLocalFiles(groups[gn], gn);
                    }
                });
            }

            for (var di = 0; di < items.length; di++) {
                var item = items[di];
                if (item.webkitGetAsEntry) {
                    var entry = item.webkitGetAsEntry();
                    if (entry) {
                        pendingWalk++;
                        walkEntry(entry, null, function (file, catName) {
                            pending.push({ file: file, catName: catName || '📂 MY SOUNDS' });
                        }, function () {
                            pendingWalk--;
                            if (pendingWalk === 0) finishDrop();
                        });
                    }
                } else if (item.getAsFile) {
                    var f = item.getAsFile();
                    if (f) pending.push({ file: f, catName: '📂 MY SOUNDS' });
                }
            }
            if (pendingWalk === 0) finishDrop();
        }

        document.addEventListener('dragenter', function (e) {
            e.preventDefault();
            dropZone.classList.add('visible');
        });
        document.addEventListener('dragover', function (e) {
            e.preventDefault();
        });
        document.addEventListener('dragleave', function (e) {
            if (e.clientX > 0 && e.clientX < window.innerWidth && e.clientY > 0 && e.clientY < window.innerHeight) return;
            dropZone.classList.remove('visible');
        });
        document.addEventListener('drop', function (e) {
            e.preventDefault();
            dropZone.classList.remove('visible');
            if (e.dataTransfer && e.dataTransfer.items) {
                handleDrop(e.dataTransfer.items);
            }
        });

        // Limiter
        var limiterSlider = document.getElementById('limiter-slider');
        DOM.limiterMeter = document.getElementById('limiter-meter');
        DOM.limiterMeterCtx = DOM.limiterMeter ? DOM.limiterMeter.getContext('2d') : null;
        DOM.limiterMeterWrap = DOM.limiterMeter ? DOM.limiterMeter.parentNode : null;
        var limiterMeterAnim = null;
        var limiterPeak = 0;
        var limiterTimeData = null;

        function resizeLimiterMeter() {
            if (!DOM.limiterMeter) return;
            var rect = DOM.limiterMeterWrap.getBoundingClientRect();
            var dpr = window.devicePixelRatio || 1;
            var w = Math.round(rect.width * dpr);
            var h = Math.round(rect.height * dpr);
            var cssW = rect.width + 'px';
            var cssH = rect.height + 'px';
            if (DOM.limiterMeter.width === w && DOM.limiterMeter.height === h &&
                DOM.limiterMeter.style.width === cssW && DOM.limiterMeter.style.height === cssH) return;
            DOM.limiterMeter.width = w;
            DOM.limiterMeter.height = h;
            DOM.limiterMeter.style.width = cssW;
            DOM.limiterMeter.style.height = cssH;
        }

        function drawLimiterMeter() {
            if (!DOM.limiterMeterCtx) return;
            var ctx = DOM.limiterMeterCtx;
            var w = DOM.limiterMeter.width;
            var h = DOM.limiterMeter.height;
            ctx.clearRect(0, 0, w, h);

            var peak = 0;
            if (analyser) {
                if (!limiterTimeData || limiterTimeData.length !== analyser.fftSize) {
                    limiterTimeData = new Float32Array(analyser.fftSize);
                }
                try { analyser.getFloatTimeDomainData(limiterTimeData); } catch (e) {}
                for (var i = 0; i < limiterTimeData.length; i++) {
                    var abs = Math.abs(limiterTimeData[i]);
                    if (abs > peak) peak = abs;
                }
            }
            var peakDB = peak > 0 ? 20 * Math.log10(peak) : -100;
            limiterPeak = Math.max(peakDB, limiterPeak - 1.5);

            function dbToX(db) {
                var n = (db + 60) / 68;
                if (n < 0) n = 0;
                if (n > 1) n = 1;
                return n * w;
            }

            var levelX = dbToX(limiterPeak);
            var pct = levelX / w;

            var r, g, b;
            if (pct < 0.53) { r = 0; g = 255; b = 0; }
            else if (pct < 0.88) { r = 255; g = 255; b = 0; }
            else { r = 255; g = 0; b = 0; }

            ctx.fillStyle = 'rgba(' + r + ',' + g + ',' + b + ',0.85)';
            ctx.fillRect(0, 0, levelX, h);

            var threshX = Math.max(0, Math.min(w, dbToX(limiterThreshold)));
            ctx.strokeStyle = '#ff0000';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(threshX, 1);
            ctx.lineTo(threshX, h - 1);
            ctx.stroke();

            var arrowL = Math.max(0, threshX - 3);
            var arrowR = Math.min(w, threshX + 3);
            ctx.fillStyle = '#ff0000';
            ctx.beginPath();
            ctx.moveTo(arrowL, 0);
            ctx.lineTo(arrowR, 0);
            ctx.lineTo(threshX, 5);
            ctx.closePath();
            ctx.fill();

            limiterMeterAnim = requestAnimationFrame(drawLimiterMeter);
        }

        function startLimiterMeter() {
            if (!DOM.limiterMeter) return;
            resizeLimiterMeter();
            if (limiterMeterAnim) cancelAnimationFrame(limiterMeterAnim);
            drawLimiterMeter();
        }

        function stopLimiterMeter() {
            if (limiterMeterAnim) {
                cancelAnimationFrame(limiterMeterAnim);
                limiterMeterAnim = null;
            }
        }

        // Slider controls threshold
        if (limiterSlider) {
            limiterSlider.addEventListener('input', function () {
                updateSliderModified(this);
                limiterThreshold = parseFloat(this.value);
                DOM.limiterValue.textContent = limiterThreshold.toFixed(1);
                updateLimiter();
            });
        }

        if (DOM.limiterMeter) {
            // Right-click to enter exact value
            DOM.limiterMeter.addEventListener('contextmenu', function (e) {
                e.preventDefault();
                var val = prompt('Enter threshold (-40 to 0 dB):', limiterThreshold.toFixed(1));
                if (val === null) return;
                var num = parseFloat(val);
                if (isNaN(num)) return;
                if (num > 0) num = 0;
                if (num < -40) num = -40;
                limiterThreshold = num;
                DOM.limiterValue.textContent = limiterThreshold.toFixed(1);
                if (limiterSlider) { limiterSlider.value = String(num); updateSliderModified(limiterSlider); }
                updateLimiter();
                startLimiterMeter();
            });

            requestAnimationFrame(function () { startLimiterMeter(); });
        }

        // Update reset button state (yellow when UI is not at default)
        function updateResetBtn() {
            var btn = document.getElementById('reset-all-btn');
            if (!btn) return;
            var ranges = document.querySelectorAll('#controls-bar input[type="range"]');
            for (var ri = 0; ri < ranges.length; ri++) {
                if (ranges[ri].value !== ranges[ri].defaultValue) {
                    btn.classList.add('needs-reset');
                    return;
                }
            }
            var toggles = [DOM.bassBtn, DOM.autoPitchBtn];
            for (var ti = 0; ti < toggles.length; ti++) {
                if (toggles[ti] && toggles[ti].classList.contains('active')) {
                    btn.classList.add('needs-reset');
                    return;
                }
            }
            if (DOM.unloopBtn.classList.contains('active')) {
                btn.classList.add('needs-reset');
                return;
            }
            btn.classList.remove('needs-reset');
        }

        // Double-click any range slider to reset it to its default value.
        document.addEventListener('dblclick', function (e) {
            var slider = e.target.closest ? e.target.closest('input[type="range"]') : null;
            if (!slider || slider.disabled) return;
            slider.value = slider.defaultValue;
            slider.dispatchEvent(new Event('input', { bubbles: true }));
        });

        document.addEventListener('input', function (e) {
            if (e.target.matches('#controls-bar input[type="range"]')) {
                updateResetBtn();
            }
        });

        document.getElementById('controls-bar').addEventListener('click', function (e) {
            if (e.target.closest('#bass-btn, #eq-btn, #auto-pitch-btn, #unloop-btn, #reset-all-btn')) {
                setTimeout(updateResetBtn, 0);
            }
        });

        setTimeout(updateResetBtn, 100);

        // Initialize slider modified state
        Array.prototype.forEach.call(document.querySelectorAll('input[type="range"]'), updateSliderModified);
    }

    function updateTotalCount() {
        var imported = document.querySelectorAll('.sound-btn[data-local]').length;
        var onlineEl = DOM.totalCount.querySelector('.total-online');
        var localEl = DOM.totalCount.querySelector('.total-local');
        if (onlineEl) onlineEl.textContent = 'ONLINE: ' + baseTotal;
        if (localEl) localEl.textContent = 'LOCAL: ' + imported;
    }

    function loadLocalFiles(files, catName, skipSave) {
        // Reuse existing local category with same name, or create new one
        var existingCat = null;
        var allCats = DOM.soundboard.querySelectorAll('.category-container[id^="local-cat-"]');
        for (var ci = 0; ci < allCats.length; ci++) {
            var tt = allCats[ci].querySelector('.category-title-text');
            if (tt && tt.textContent === catName) {
                existingCat = allCats[ci];
                break;
            }
        }

        var category, grid;
        if (existingCat) {
            category = existingCat;
            grid = category.querySelector('.buttons-grid');
        } else {
            localCatCounter++;
            var catId = 'local-cat-' + localCatCounter;
            category = document.createElement('div');
            category.className = 'category-container';
            category.id = catId;

            var title = document.createElement('h2');
            title.className = 'category-title';
            var titleLeft = document.createElement('span');
            titleLeft.className = 'category-title-left';
            var collapseIcon = document.createElement('span');
            collapseIcon.className = 'collapse-icon';
            collapseIcon.textContent = '▼';
            var titleText = document.createElement('span');
            titleText.className = 'category-title-text';
            titleText.textContent = catName;
            titleLeft.appendChild(collapseIcon);
            titleLeft.appendChild(titleText);
            title.appendChild(titleLeft);

            var countSpan = document.createElement('span');
            countSpan.className = 'folder-count';
            countSpan.textContent = '[' + files.length + ' sounds]';
            title.appendChild(countSpan);

            category.appendChild(title);

            grid = document.createElement('div');
            grid.className = 'buttons-grid';
            category.appendChild(grid);

            category._files = null;
            category._loaded = true;

            title.addEventListener('click', function (e) {
                if (e.target.closest('.cat-toggle') || e.target.closest('.cat-delete')) return;
                var g = category.querySelector('.buttons-grid');
                var t = category.querySelector('.category-title');
                t.classList.toggle('collapsed');
                g.classList.toggle('collapsed');
            });

            // Enable/disable toggle for local categories
            title.appendChild(createCategoryToggle(category, grid, catName));

            // Delete button for local categories
            var delBtn = document.createElement('button');
            delBtn.className = 'cat-delete';
            delBtn.textContent = '✕';
            delBtn.title = 'Delete this imported category';
            title.insertBefore(delBtn, title.querySelector('.cat-toggle'));
            delBtn.onclick = function (e) {
                e.stopPropagation();
                if (!confirm('Delete "' + category.querySelector('.category-title-text').textContent + '" and all its sounds?')) return;
                var catName = category.querySelector('.category-title-text').textContent;
                teardownCategory(category);
                category.remove();
                // Remove from IndexedDB
                openImportDB().then(function (db) {
                    var tx = db.transaction('files', 'readwrite');
                    var idx = tx.objectStore('files').index('category');
                    var req = idx.openCursor(IDBKeyRange.only(catName));
                    req.onsuccess = function () {
                        var cursor = req.result;
                        if (cursor) {
                            cursor.delete();
                            cursor.continue();
                        }
                    };
                }).catch(function () {});
                // Clean up disabled state
                try {
                    var arr = JSON.parse(localStorage.getItem('disabledCategories') || '[]');
                    var idx2 = arr.indexOf(catName);
                    if (idx2 !== -1) { arr.splice(idx2, 1); localStorage.setItem('disabledCategories', JSON.stringify(arr)); }
                } catch (e) {}
                updateTotalCount();
            };

            DOM.soundboard.insertBefore(category, DOM.soundboard.firstChild);
        }

        var newButtons = [];
        var filesToSave = [];
        for (var fi = 0; fi < files.length; fi++) {
            var entry = files[fi];
            var file = entry;
            var dbId = null;
            if (entry && entry.file) {
                file = entry.file;
                dbId = entry.dbId;
            }
            filesToSave.push(file);
            var blobUrl = URL.createObjectURL(file);
            var cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/_/g, ' ');

            var favKey = (dbId !== null && dbId !== undefined) ? 'local-id:' + dbId : 'local-pending:' + (++pendingLocalFavId);
            var btn = createSoundButton({
                name: cleanName,
                path: blobUrl,
                fileName: file.name,
                fileSize: file.size,
                isLocal: true,
                favKey: favKey
            });
            if (dbId !== null && dbId !== undefined) btn.dataset.dbId = String(dbId);
            newButtons.push(btn);
            allSounds.push(blobUrl);
            grid.appendChild(btn);
        }

        var count = grid.querySelectorAll('.sound-btn').length;
        var countSpan = category.querySelector('.folder-count');
        if (countSpan) countSpan.textContent = '[' + count + ' sounds]';
        else {
            countSpan = document.createElement('span');
            countSpan.className = 'folder-count';
            countSpan.textContent = '[' + count + ' sounds]';
            category.querySelector('.category-title').appendChild(countSpan);
        }
        updateTotalCount();
        if (!skipSave) {
            saveImportsToDB(filesToSave, catName, newButtons).catch(function () {
                showImportError('Could not save imports', 'These sounds will disappear after reload. Browser storage may be full.');
            });
        }
    }

    function playSound(path, triggerEl) {
        var speed = parseFloat(DOM.speedSlider.value);
        var cents = parseFloat(DOM.pitchSlider.value);

        triggerEl.classList.add('playing');

        // If Web Audio API is available and we can fetch, use proper pitch shift
        if (webAudioOk) {
            playWebAudio(path, triggerEl, speed, cents);
        } else {
            playFallback(path, triggerEl, speed, cents);
        }
    }

    // Web Audio API: speed changes speed+pitch, detune adjusts pitch
    function playWebAudio(path, triggerEl, speed, cents) {
        var ctx = getAudioCtx();

        if (!ctx) {
            webAudioOk = false;
            triggerEl.classList.remove('playing');
            playFallback(path, triggerEl, speed, cents);
            return;
        }

        function fallback() {
            triggerEl.classList.remove('playing');
            playFallback(path, triggerEl, speed, cents);
        }

        function startSource(buffer) {
            if (ctx.state === 'closed') {
                fallback();
                return;
            }

            var source = ctx.createBufferSource();
            source.buffer = buffer;
            source.playbackRate.value = speed;
            source.detune.value = cents;
            source.loop = triggerEl.dataset.loop === 'true';
            source.connect((eqActive && eqFilters.length > 0) ? eqFilters[0] : (bassFilter || masterGain));

            var entry = { source: source, el: triggerEl, path: path, buffer: buffer, startTime: ctx.currentTime, duration: buffer.duration };
            activeAudios.push(entry);
            addTile(entry);
            startProgressLoop();

            source.onended = function () {
                removeAudio(entry);
            };

            try {
                source.start(0);
            } catch (e) {
                removeAudio(entry);
                fallback();
            }
        }

        var cached = getBuffer(path);
        if (cached) {
            startSource(cached);
        } else {
            if (!bufferLoads[path]) {
                bufferLoads[path] = fetch(path)
                    .then(function (r) {
                        if (!r.ok) throw new Error('HTTP ' + r.status);
                        return r.arrayBuffer();
                    })
                    .then(function (buf) { return ctx.decodeAudioData(buf); })
                    .then(function (decoded) {
                        delete bufferLoads[path];
                        putBuffer(path, decoded);
                        return decoded;
                    }, function (err) {
                        delete bufferLoads[path];
                        throw err;
                    });
            }
            bufferLoads[path].then(function (decoded) {
                startSource(decoded);
            }).catch(function () {
                // Fetch/decode failed (bad file, offline, file://) — fall back for this sound only.
                fallback();
            });
        }
    }

    // Fallback: combined playbackRate (changes both speed and pitch, but works everywhere)
    function playFallback(path, triggerEl, speed, cents) {
        var combinedRate = speed * Math.pow(2, cents / 1200);

        var audio = new Audio(path);
        audio.volume = parseFloat(DOM.volumeSlider.value);
        audio.playbackRate = combinedRate;
        audio.loop = triggerEl.dataset.loop === 'true';

        var entry = { audio: audio, el: triggerEl, path: path };
        activeAudios.push(entry);
        addTile(entry);
        startProgressLoop();

        triggerEl.classList.add('playing');

        audio.addEventListener('ended', function () {
            removeAudio(entry);
        });

        audio.play().catch(function (err) {
            removeAudio(entry);
            console.log('Playback error:', err);
        });
    }

    function removeAudio(entry) {
        var idx = activeAudios.indexOf(entry);
        if (idx !== -1) activeAudios.splice(idx, 1);
        removeTile(entry);

        var stillPlaying = false;
        for (var i = 0; i < activeAudios.length; i++) {
            if (activeAudios[i].el === entry.el) {
                stillPlaying = true;
                break;
            }
        }
        if (!stillPlaying) {
            entry.el.classList.remove('playing');
            var fill = entry.el.querySelector('.progress-fill');
            if (fill) fill.style.width = '0%';
        }
    }

    function updateActiveRates() {
        var speed = parseFloat(DOM.speedSlider.value);
        var cents = parseFloat(DOM.pitchSlider.value);
        var combinedRate = speed * Math.pow(2, cents / 1200);

        for (var i = 0; i < activeAudios.length; i++) {
            var entry = activeAudios[i];
            if (entry.source) {
                entry.source.playbackRate.value = speed;
                entry.source.detune.value = cents;
            } else if (entry.audio) {
                entry.audio.playbackRate = combinedRate;
            }
        }
    }

    function toggleLoop(btn, loopBtn) {
        var on = btn.dataset.loop !== 'true';
        btn.dataset.loop = on ? 'true' : 'false';
        loopBtn.classList.toggle('loop-active', on);

        for (var i = 0; i < activeAudios.length; i++) {
            var entry = activeAudios[i];
            if (entry.el === btn) {
                if (entry.source) entry.source.loop = on;
                if (entry.audio) entry.audio.loop = on;
            }
        }
    }

    function stopSingle(el) {
        for (var i = activeAudios.length - 1; i >= 0; i--) {
            var entry = activeAudios[i];
            if (entry.el === el) {
                if (entry.source) {
                    try { entry.source.stop(); } catch (e) {}
                    entry.source.onended = null;
                }
                if (entry.audio) {
                    try { entry.audio.pause(); entry.audio.currentTime = 0; } catch (e) {}
                }
                removeTile(entry);
                activeAudios.splice(i, 1);
            }
        }
        el.classList.remove('playing');
        var fill = el.querySelector('.progress-fill');
        if (fill) fill.style.width = '0%';
    }

    function stopAll() {
        for (var i = activeAudios.length - 1; i >= 0; i--) {
            var entry = activeAudios[i];
            if (entry.source) {
                try { entry.source.stop(); } catch (e) {}
            }
            if (entry.audio) {
                try { entry.audio.pause(); entry.audio.currentTime = 0; } catch (e) {}
            }
            entry.el.classList.remove('playing');
            var fill = entry.el.querySelector('.progress-fill');
            if (fill) fill.style.width = '0%';
        }
        activeAudios = [];
        DOM.nowPlaying.innerHTML = '';
        stopProgressLoop();
    }

    function addTile(entry) {
        if (entry.tileEl) return;
        var name = entry.path.replace(/^.*[\\/]/, '').replace(/\.[^/.]+$/, '');
        var tile = document.createElement('div');
        tile.className = 'playing-tile';
        var nameSpan = document.createElement('span');
        nameSpan.className = 'tile-name';
        nameSpan.textContent = name;
        var stopBtn = document.createElement('button');
        stopBtn.className = 'tile-stop';
        stopBtn.textContent = '✕';
        stopBtn.title = 'Stop "' + name + '"';
        stopBtn.addEventListener('click', function (e) {
            e.stopPropagation();
            stopOne(entry);
        });
        tile.appendChild(nameSpan);
        tile.appendChild(stopBtn);
        DOM.nowPlaying.appendChild(tile);
        entry.tileEl = tile;
    }

    function removeTile(entry) {
        if (entry.tileEl) {
            entry.tileEl.remove();
            entry.tileEl = null;
        }
    }

    function stopOne(entry) {
        if (entry.source) {
            try { entry.source.stop(); } catch (e) {}
            entry.source.onended = null;
        } else if (entry.audio) {
            try { entry.audio.pause(); entry.audio.currentTime = 0; } catch (e) {}
        }
        removeAudio(entry);
    }

    // Tear down an imported category before removing it: stop any audio still
    // playing from its buttons, revoke the blob: URLs those buttons hold (each
    // import called URL.createObjectURL and nothing was freeing them), and drop
    // cached decoded buffers for those paths. Safe to call on any category;
    // only local (imported) buttons carry blob: paths worth revoking.
    function teardownCategory(catEl) {
        var btns = catEl.querySelectorAll('.sound-btn');
        for (var i = 0; i < btns.length; i++) {
            var btn = btns[i];
            var path = btn.dataset.path;
            forgetSoundPrefs(btn);
            stopSingle(btn);
            var pi = allSounds.indexOf(path);
            if (pi !== -1) allSounds.splice(pi, 1);
            if (path && path.indexOf('blob:') === 0) {
                URL.revokeObjectURL(path);
                forgetBuffer(path);
            }
        }
    }

    function deleteLocalSound(btn) {
        var catEl = btn.closest('.category-container');
        var catName = catEl ? catEl.querySelector('.category-title-text').textContent : '';
        var fileName = btn.dataset.fileName;
        var dbId = btn.dataset.dbId;
        if (!confirm('Delete "' + (btn.dataset.search || btn.textContent.trim()) + '" from "' + catName + '"?')) return;

        forgetSoundPrefs(btn);
        stopSingle(btn);
        var path = btn.dataset.path;
        if (path && path.indexOf('blob:') === 0) {
            URL.revokeObjectURL(path);
            forgetBuffer(path);
        }
        var pi = allSounds.indexOf(path);
        if (pi !== -1) allSounds.splice(pi, 1);

        if (dbId || fileName) {
            openImportDB().then(function (db) {
                return new Promise(function (resolve, reject) {
                    var tx = db.transaction('files', 'readwrite');
                    var store = tx.objectStore('files');
                    if (dbId) {
                        store.delete(Number(dbId));
                    } else if (fileName) {
                        var idx = store.index('category');
                        var req = idx.openCursor(IDBKeyRange.only(catName));
                        req.onsuccess = function () {
                            var cursor = req.result;
                            if (!cursor) return;
                            if (cursor.value.name === fileName) cursor.delete();
                            else cursor.continue();
                        };
                    }
                    tx.oncomplete = function () { resolve(); };
                    tx.onerror = tx.onabort = function () { reject(tx.error || new Error('delete failed')); };
                });
            }).catch(function () {
                showImportError('Could not delete import', 'Refresh and try again.');
            });
        }

        btn.remove();
        if (catEl) {
            var count = catEl.querySelectorAll('.sound-btn').length;
            var countSpan = catEl.querySelector('.folder-count');
            if (countSpan) countSpan.textContent = '[' + count + ' sounds]';
            if (count === 0) {
                teardownCategory(catEl);
                catEl.remove();
            }
        }
        updateTotalCount();
    }

    function filterSounds() {
        var query = DOM.searchInput.value.toLowerCase().trim();
        var filtering = query !== '' || favOnly;
        var categories = document.querySelectorAll('.category-container');
        var matched = [];
        var unmatched = [];
        var anyVisible = false;

        for (var ci = 0; ci < categories.length; ci++) {
            var cat = categories[ci];
            var title = cat.querySelector('.category-title');
            var grid = cat.querySelector('.buttons-grid');
            var buttons = grid.querySelectorAll('.sound-btn');
            var hasVisible = false;

            if (cat.classList.contains('cat-disabled')) {
                for (var bi2 = 0; bi2 < buttons.length; bi2++) {
                    buttons[bi2].classList.add('hidden');
                }
                cat.classList.toggle('fav-hidden', favOnly);
                if (filtering) unmatched.push(cat);
                else matched.push(cat);
                continue;
            }

            if (filtering) {
                title.classList.remove('collapsed');
                grid.classList.remove('collapsed');
            }

            for (var bi = 0; bi < buttons.length; bi++) {
                var btn = buttons[bi];
                var text = (btn.dataset.search || btn.textContent).toLowerCase();
                var match = (query === '' || text.indexOf(query) !== -1) && (!favOnly || isFavorite(btn));

                if (match) {
                    btn.classList.remove('hidden');
                    hasVisible = true;
                } else {
                    btn.classList.add('hidden');
                }
            }
            if (hasVisible) anyVisible = true;

            var existingNoResults = cat.querySelector('.no-results');
            if (favOnly) {
                cat.classList.toggle('fav-hidden', !hasVisible);
                if (existingNoResults) existingNoResults.remove();
            } else {
                cat.classList.remove('fav-hidden');
                if (!hasVisible && query !== '') {
                    if (!existingNoResults) {
                        var msg = document.createElement('div');
                        msg.className = 'no-results';
                        msg.textContent = '╳ NO MATCHES';
                        grid.parentNode.insertBefore(msg, grid.nextSibling);
                    }
                } else {
                    if (existingNoResults) {
                        existingNoResults.remove();
                    }
                }
            }

            if (hasVisible) matched.push(cat);
            else if (filtering) unmatched.push(cat);
            else matched.push(cat);
        }

        var emptyEl = document.getElementById('favorites-empty');
        if (emptyEl) {
            emptyEl.style.display = (favOnly && !anyVisible) ? 'block' : 'none';
            emptyEl.textContent = query !== '' ? 'NO MATCHES' : '\u2605 NO FAVORITES TO SHOW - CLICK A STAR ON ANY SOUND';
        }

        if (filtering) {
            matched.concat(unmatched).forEach(function (c) {
                DOM.soundboard.appendChild(c);
            });
        }
    }

    var progressRAF = null;

    function startProgressLoop() {
        if (progressRAF) return;
        function tick() {
            updateProgressBars();
            progressRAF = requestAnimationFrame(tick);
        }
        progressRAF = requestAnimationFrame(tick);
    }

    function stopProgressLoop() {
        if (progressRAF) {
            cancelAnimationFrame(progressRAF);
            progressRAF = null;
        }
    }

    function updateProgressBars() {
        var hasActive = false;
        for (var i = 0; i < activeAudios.length; i++) {
            var entry = activeAudios[i];
            var fill = entry.el.querySelector('.progress-fill');
            if (!fill) continue;
            var pct = 0;
            if (entry.audio) {
                if (entry.audio.duration && isFinite(entry.audio.duration)) {
                    pct = (entry.audio.currentTime / entry.audio.duration) * 100;
                }
            } else if (entry.source && entry.startTime) {
                var ctx = getAudioCtx();
                if (ctx && entry.duration) {
                    pct = ((ctx.currentTime - entry.startTime) / entry.duration) * 100;
                    if (pct > 100) pct = 100;
                }
            }
            fill.style.width = pct + '%';
            hasActive = true;
        }
        if (!hasActive) stopProgressLoop();
    }

    function skipSound(btn, delta) {
        for (var i = 0; i < activeAudios.length; i++) {
            var entry = activeAudios[i];
            if (entry.el !== btn) continue;

            var dur = entry.duration || (entry.audio ? entry.audio.duration : 0);
            if (!dur || !isFinite(dur)) continue;

            var cur = entry.audio ? entry.audio.currentTime : (entry.startTime ? (getAudioCtx().currentTime - entry.startTime) : 0);
            var offset = Math.max(0, Math.min(dur, cur + delta));

            if (entry.audio) {
                try { entry.audio.currentTime = offset; } catch (e) {}
            } else if (entry.source && entry.buffer) {
                var ctx = getAudioCtx();
                if (!ctx) continue;
                entry.source.onended = null;
                try { entry.source.stop(); } catch (e) {}
                var speed = parseFloat(DOM.speedSlider.value);
                var cents = parseFloat(DOM.pitchSlider.value);
                var src = ctx.createBufferSource();
                src.buffer = entry.buffer;
                src.playbackRate.value = speed;
                src.detune.value = cents;
                src.loop = entry.el.dataset.loop === 'true';
                src.connect((eqActive && eqFilters.length > 0) ? eqFilters[0] : (bassFilter || masterGain));
                src.start(0, offset);
                src.onended = function () { removeAudio(entry); };
                entry.source = src;
                entry.startTime = ctx.currentTime - offset;
            }
        }
    }

    function formatFreq(freq) {
        return freq >= 1000 ? (freq / 1000) + 'k' : freq + 'Hz';
    }

    function invPosX(px) {
        var w = DOM.eqCanvas.width / (window.devicePixelRatio || 1);
        var ratio = px / w;
        return Math.round(minFreq * Math.pow(maxFreq / minFreq, ratio));
    }
    function invPosY(py) {
        var h = DOM.eqCanvas.height / (window.devicePixelRatio || 1);
        return Math.max(-50, Math.min(50, Math.round(-50 + (1 - py / h) * 100)));
    }

    // Connect the EQ filter chain into the audio path so the EQ actually
    // affects playing sounds. Routes source -> eqFilters[0] -> ... -> bassFilter.
    // Safe to call when already active (no-op) or before any bands exist.
    function enableEqChain() {
        if (!audioCtx || eqActive) return;
        if (eqFilters.length === 0) return;
        eqActive = true;
        var dst = eqFilters[0];
        for (var asi = 0; asi < activeAudios.length; asi++) {
            var aSrc = activeAudios[asi].source;
            if (aSrc) {
                try { aSrc.disconnect(); } catch (e) {}
                aSrc.connect(dst);
            }
        }
    }

    // Bypass the EQ: route all playing sources straight to the bass filter so
    // closing the EQ panel reverts playback to flat. EQ band settings are kept.
    function disableEqChain() {
        if (!audioCtx || !eqActive) return;
        eqActive = false;
        for (var asi = 0; asi < activeAudios.length; asi++) {
            var aSrc = activeAudios[asi].source;
            if (aSrc) {
                try { aSrc.disconnect(); } catch (e) {}
                aSrc.connect(bassFilter);
            }
        }
    }

    function rebuildEqChain() {
        if (!audioCtx) return;
        var selected = (selectedBand >= 0 && selectedBand < eqBands.length) ? eqBands[selectedBand] : null;
        eqBands.forEach(function (b) {
            if (b.filter) try { b.filter.disconnect(); } catch (e) {}
        });
        eqBands.sort(function (a, b) { return a.freq - b.freq; });
        if (selected) selectedBand = eqBands.indexOf(selected);
        eqFilters = [];
        eqBands.forEach(function (band, idx) {
            if (!band.filter) {
                band.filter = audioCtx.createBiquadFilter();
                band.filter.type = 'peaking';
            }
            band.filter.frequency.value = band.freq;
            band.filter.gain.value = band.gain;
            band.filter.Q.value = band.q;
            eqFilters.push(band.filter);
        });
        for (var ri = 0; ri < eqFilters.length; ri++) {
            if (ri < eqFilters.length - 1) {
                eqFilters[ri].connect(eqFilters[ri + 1]);
            } else {
                eqFilters[ri].connect(bassFilter);
            }
        }
        // Reconnect actively-playing sources: into the chain only while the EQ
        // panel is open; otherwise bypass straight to the bass filter.
        if (eqActive) {
            var dst = eqFilters.length > 0 ? eqFilters[0] : bassFilter;
            for (var asi = 0; asi < activeAudios.length; asi++) {
                var aSrc = activeAudios[asi].source;
                if (aSrc) {
                    try { aSrc.disconnect(); } catch (e) {}
                    aSrc.connect(dst);
                }
            }
        }
    }

    function addEqBand(freq, gain) {
        var band = { freq: freq, gain: gain, q: 5, filter: null };
        eqBands.push(band);
        rebuildEqChain();
        return eqBands.indexOf(band);
    }

    function removeEqBand(index) {
        if (index < 0 || index >= eqBands.length) return;
        if (eqBands.length <= 1) return; // keep at least one dot
        eqBands.splice(index, 1);
        if (selectedBand === index) {
            selectedBand = -1;
            if (DOM.eqQRow) DOM.eqQRow.style.display = 'none';
        } else if (selectedBand > index) {
            selectedBand--;
        }
        rebuildEqChain();
    }

    function buildEqPanel() {
        getAudioCtx();
        eqCanvasCtx = DOM.eqCanvas.getContext('2d');
        resizeEqCanvas();

        function getBandAtPos(x, y) {
            var closest = -1;
            var minDist = 40;
            for (var bi = 0; bi < eqBands.length; bi++) {
                var bx = posX(eqBands[bi].freq);
                var by = posY(eqBands[bi].gain);
                var dx = x - bx;
                var dy = y - by;
                var dist = Math.sqrt(dx * dx + dy * dy);
                if (dist < minDist) {
                    minDist = dist;
                    closest = bi;
                }
            }
            return closest;
        }

        var clickStartX = 0, clickStartY = 0, clickMoved = false;

        function selectBand(index) {
            selectedBand = index;
            if (index >= 0 && index < eqBands.length) {
                DOM.eqQRow.style.display = 'flex';
                var q = eqBands[index].q;
                DOM.eqQSlider.value = Math.max(1, Math.min(100, Math.round(q * 10)));
                DOM.eqQVal.textContent = q.toFixed(1);
            } else {
                DOM.eqQRow.style.display = 'none';
            }
        }

        DOM.eqCanvas.addEventListener('pointerdown', function (e) {
            var rect = DOM.eqCanvas.getBoundingClientRect();
            var x = e.clientX - rect.left;
            var y = e.clientY - rect.top;
            var band = getBandAtPos(x, y);
            if (band >= 0) {
                dragBand = band;
                selectBand(band);
                dragStartY = y;
                dragStartX = x;
                dragStartGain = eqBands[band].gain;
                dragStartFreq = eqBands[band].freq;
                DOM.eqCanvas.setPointerCapture(e.pointerId);
                e.preventDefault();
            } else {
                clickStartX = x;
                clickStartY = y;
                clickMoved = false;
            }
        });

        DOM.eqCanvas.addEventListener('pointermove', function (e) {
            var rect = DOM.eqCanvas.getBoundingClientRect();
            var x = e.clientX - rect.left;
            var y = e.clientY - rect.top;
            if (dragBand >= 0) {
                var dy = dragStartY - y;
                var dx = x - dragStartX;
                var newGain = Math.max(-50, Math.min(50, Math.round(dragStartGain + dy * 0.8)));
                var newFreq = invPosX(posX(dragStartFreq) + dx);
                if (newFreq < 20) newFreq = 20;
                if (newFreq > 20000) newFreq = 20000;
                eqBands[dragBand].gain = newGain;
                eqBands[dragBand].freq = newFreq;
                eqBands[dragBand].filter.frequency.value = newFreq;
                if (!wobbleOn && !chaosOn) {
                    eqBands[dragBand].filter.gain.value = newGain;
                }
                var gainTxt = (newGain > 0 ? '+' : '') + newGain + 'dB';
                DOM.eqTooltip.innerHTML = '<span class="gain-val' + (newGain > 0 ? ' pos' : (newGain < 0 ? ' neg' : '')) + '">' + gainTxt + '</span>';
                DOM.eqTooltip.style.display = 'block';
                var tx = e.clientX - rect.left + 12;
                var ty = e.clientY - rect.top - 10;
                DOM.eqTooltip.style.left = tx + 'px';
                DOM.eqTooltip.style.top = ty + 'px';
                e.preventDefault();
            } else {
                if (Math.abs(x - clickStartX) > 5 || Math.abs(y - clickStartY) > 5) {
                    clickMoved = true;
                }
                // Hover tooltip over bands
                var hoverBand = getBandAtPos(x, y);
                if (hoverBand >= 0) {
                    var b = eqBands[hoverBand];
                    var hGain = b.filter ? b.filter.gain.value : b.gain;
                    var hQ = b.filter ? b.filter.Q.value : b.q;
                    var hGainTxt = (hGain > 0 ? '+' : '') + hGain + 'dB';
                    DOM.eqTooltip.innerHTML = '<span class="gain-val' + (hGain > 0 ? ' pos' : (hGain < 0 ? ' neg' : '')) + '">' + hGainTxt + '</span><span class="q-val">Q ' + hQ.toFixed(1) + '</span>';
                    DOM.eqTooltip.style.display = 'block';
                    DOM.eqTooltip.style.left = (x + 12) + 'px';
                    DOM.eqTooltip.style.top = (y - 10) + 'px';
                } else {
                    DOM.eqTooltip.style.display = 'none';
                }
            }
        });

        DOM.eqCanvas.addEventListener('pointerup', function () {
            if (dragBand >= 0) {
                dragBand = -1;
                DOM.eqTooltip.style.display = 'none';
            } else if (!clickMoved) {
                var rect = DOM.eqCanvas.getBoundingClientRect();
                var x = clickStartX;
                var y = clickStartY;
                var freq = invPosX(x);
                var gain = invPosY(y);
                var nidx = addEqBand(freq, gain);
                selectBand(nidx);
            }
        });

        DOM.eqCanvas.addEventListener('pointerleave', function () {
            if (dragBand >= 0) {
                dragBand = -1;
                DOM.eqTooltip.style.display = 'none';
            }
        });

        DOM.eqCanvas.addEventListener('dblclick', function (e) {
            var rect = DOM.eqCanvas.getBoundingClientRect();
            var x = e.clientX - rect.left;
            var y = e.clientY - rect.top;
            var band = getBandAtPos(x, y);
            if (band >= 0) {
                removeEqBand(band);
                e.preventDefault();
            }
        });

        DOM.eqCanvas.addEventListener('wheel', function (e) {
            var rect = DOM.eqCanvas.getBoundingClientRect();
            var x = e.clientX - rect.left;
            var y = e.clientY - rect.top;
            var band = getBandAtPos(x, y);
            if (band >= 0) {
                e.preventDefault();
                var b = eqBands[band];
                b.q = Math.max(0.1, Math.min(10, Math.round((b.q - e.deltaY * 0.005) * 10) / 10));
                if (b.filter) b.filter.Q.value = b.q;
                DOM.eqTooltip.innerHTML = '<span>Q ' + b.q.toFixed(1) + '</span>';
                DOM.eqTooltip.style.display = 'block';
                DOM.eqTooltip.style.left = (e.clientX - rect.left + 12) + 'px';
                DOM.eqTooltip.style.top = (e.clientY - rect.top - 10) + 'px';
                clearTimeout(DOM.eqTooltip._hide);
                DOM.eqTooltip._hide = setTimeout(function () { DOM.eqTooltip.style.display = 'none'; }, 1500);
            }
        }, { passive: false });

        // Wire up fun mode toolbar buttons
        DOM.eqWobble = document.getElementById('eq-wobble');
        DOM.eqScatter = document.getElementById('eq-scatter');
        DOM.eqChaos = document.getElementById('eq-chaos');
        DOM.wobbleSpeed = document.getElementById('wobble-speed');
        DOM.wobbleRow = document.getElementById('wobble-row');
        DOM.eqExtras = document.getElementById('eq-extras');

        if (DOM.eqQSlider) {
            DOM.eqQSlider.addEventListener('input', function () {
                updateSliderModified(this);
                if (selectedBand < 0 || selectedBand >= eqBands.length) return;
                var q = parseFloat(this.value) / 10;
                eqBands[selectedBand].q = q;
                if (eqBands[selectedBand].filter) {
                    eqBands[selectedBand].filter.Q.value = q;
                }
                DOM.eqQVal.textContent = q.toFixed(1);
            });
        }
        var eqQReset = document.getElementById('eq-q-reset');
        if (eqQReset) {
            eqQReset.addEventListener('click', function () {
                if (selectedBand < 0 || selectedBand >= eqBands.length) return;
                DOM.eqQSlider.value = 50;
                var q = 5.0;
                eqBands[selectedBand].q = q;
                if (eqBands[selectedBand].filter) {
                    eqBands[selectedBand].filter.Q.value = q;
                }
                DOM.eqQVal.textContent = q.toFixed(1);
                updateSliderModified(DOM.eqQSlider);
            });
        }

        if (DOM.eqWobble) {
            DOM.eqWobble.addEventListener('click', function () {
                wobbleOn = !wobbleOn;
                this.classList.toggle('active', wobbleOn);
                if (DOM.wobbleRow) DOM.wobbleRow.style.display = wobbleOn ? 'flex' : 'none';
                if (DOM.eqExtras) DOM.eqExtras.style.display = wobbleOn ? 'block' : 'none';
            });
        }
        if (DOM.wobbleSpeed) {
            DOM.wobbleSpeed.addEventListener('input', function () {
                updateSliderModified(this);
                wobbleSpeed = parseFloat(this.value);
                var v = document.getElementById('wobble-speed-val');
                if (v) v.textContent = this.value;
            });
        }
        if (DOM.eqScatter) {
            DOM.eqScatter.addEventListener('click', function () {
                if (eqBands.length === 0) return;
                eqBands.forEach(function (band) {
                    band.gain = Math.round((Math.random() * 60 - 30));
                    band.q = Math.round((0.2 + Math.random() * 4.8) * 10) / 10;
                    if (!wobbleOn && !chaosOn) {
                        band.filter.gain.value = band.gain;
                        band.filter.Q.value = band.q;
                    }
                });
            });
        }
        if (DOM.eqChaos) {
            DOM.eqChaos.addEventListener('click', function () {
                chaosOn = !chaosOn;
                this.classList.toggle('active', chaosOn);
            });
        }

        // Start with one default dot at 1kHz, 0dB
        if (eqBands.length === 0) {
            addEqBand(1000, 0);
        }

        startEqAnimation();
    }

    function resizeEqCanvas() {
        if (!eqCanvasCtx) return;
        var rect = DOM.eqCanvas.parentNode.getBoundingClientRect();
        var dpr = window.devicePixelRatio || 1;
        DOM.eqCanvas.width = rect.width * dpr;
        DOM.eqCanvas.height = rect.height * dpr;
        DOM.eqCanvas.style.width = rect.width + 'px';
        DOM.eqCanvas.style.height = rect.height + 'px';
        eqCanvasCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function applyEqModulations() {
        if (eqBands.length === 0) return;
        var t = Date.now() / 1000;

        for (var mi = 0; mi < eqBands.length; mi++) {
            var band = eqBands[mi];
            var g = band.gain;
            var q = band.q;

            if (wobbleOn) {
                var rate = wobbleSpeed * 0.5;
                g += Math.sin(t * rate * Math.PI * 2 + mi * 1.2) * 15;
            }
            if (chaosOn) {
                if (!band.chaosPhase) band.chaosPhase = 0;
                band.chaosPhase += (Math.random() - 0.5) * 0.4;
                if (band.chaosPhase > 1) band.chaosPhase = 1;
                if (band.chaosPhase < -1) band.chaosPhase = -1;
                g += band.chaosPhase * 15;
                q = Math.max(0.2, Math.min(3.0, q + (Math.random() - 0.5) * 0.05));
            }

            g = Math.max(-50, Math.min(50, Math.round(g)));
            if (band.filter) {
                band.filter.gain.value = g;
                band.filter.Q.value = q;
            }
        }
    }

    function drawEqVisualization() {
        if (!eqCanvasCtx) return;
        var w = DOM.eqCanvas.width / (window.devicePixelRatio || 1);
        var h = DOM.eqCanvas.height / (window.devicePixelRatio || 1);
        if (w === 0 || h === 0) return;

        var ctx = eqCanvasCtx;
        ctx.clearRect(0, 0, w, h);

        // Grid — horizontal (dB reference lines at -100, -80, -60, -40, -20, 0)
        ctx.strokeStyle = 'rgba(0, 255, 0, 0.06)';
        ctx.lineWidth = 1;
        for (var gdb = -100; gdb <= 0; gdb += 20) {
            var gy = (gdb + 100) / 100 * h;
            if (gy < 0 || gy > h) continue;
            ctx.beginPath();
            ctx.moveTo(0, gy);
            ctx.lineTo(w, gy);
            ctx.stroke();
        }
        // Grid — vertical (frequency band markers at each active band)
        for (var gvi = 0; gvi < eqBands.length; gvi++) {
            var gx = posX(eqBands[gvi].freq);
            ctx.beginPath();
            ctx.moveTo(gx, 0);
            ctx.lineTo(gx, h);
            ctx.stroke();
        }

        // Spectrum analyzer (FFT frequency data)
        if (analyser && freqDataArray) {
            analyser.getFloatFrequencyData(freqDataArray);
            var binCount = freqDataArray.length;
            var sampleRate = audioCtx.sampleRate || 48000;
            var binWidth = sampleRate / analyser.fftSize;
            var specPoints = 300;
            var specData = [];
            for (var spi = 0; spi <= specPoints; spi++) {
                var f = minFreq * Math.pow(maxFreq / minFreq, spi / specPoints);
                var bin = Math.round(f / binWidth);
                if (bin >= binCount) bin = binCount - 1;
                if (bin < 0) bin = 0;
                var dB = freqDataArray[bin];
                var norm = (dB + 100) / 100;
                if (norm < 0) norm = 0;
                if (norm > 1) norm = 1;
                var sx = posX(f);
                var sy = h * (1 - norm);
                specData.push({ x: sx, y: sy, db: dB });
            }

            ctx.beginPath();
            ctx.moveTo(specData[0].x, h);
            for (var si = 0; si < specData.length; si++) {
                ctx.lineTo(specData[si].x, specData[si].y);
            }
            ctx.lineTo(specData[specData.length - 1].x, h);
            ctx.closePath();
            var specGrad = ctx.createLinearGradient(0, 0, 0, h);
            specGrad.addColorStop(0, 'rgba(0, 255, 0, 0.18)');
            specGrad.addColorStop(0.4, 'rgba(0, 255, 0, 0.06)');
            specGrad.addColorStop(1, 'rgba(0, 255, 0, 0.01)');
            ctx.fillStyle = specGrad;
            ctx.fill();

            ctx.shadowColor = 'rgba(0, 255, 0, 0.4)';
            ctx.shadowBlur = 6;
            ctx.beginPath();
            ctx.moveTo(specData[0].x, specData[0].y);
            for (var sj = 1; sj < specData.length; sj++) {
                ctx.lineTo(specData[sj].x, specData[sj].y);
            }
            ctx.strokeStyle = 'rgba(0, 255, 0, 0.5)';
            ctx.lineWidth = 1.5;
            ctx.stroke();
            ctx.shadowBlur = 0;
        }

        // EQ frequency response curve (uses actual per-band Q from filters)
        var smpl = 200;
        var pts = [];
        for (var si = 0; si <= smpl; si++) {
            var freq = minFreq * Math.pow(maxFreq / minFreq, si / smpl);
            var totalDb = 0;
            for (var fi = 0; fi < eqBands.length; fi++) {
                var band = eqBands[fi];
                var gain = band.filter ? band.filter.gain.value : band.gain;
                if (gain === 0) continue;
                var bandQ = band.filter ? band.filter.Q.value : band.q;
                var w0 = freq / band.freq;
                var wReal = 1 - w0 * w0;
                var A = Math.pow(10, gain / 40);
                var numImag = w0 * A / bandQ;
                var denImag = w0 / (A * bandQ);
                var mag2 = (wReal * wReal + numImag * numImag) / (wReal * wReal + denImag * denImag);
                totalDb += 10 * Math.log10(mag2);
            }
            var x = posX(freq);
            var y = posY(totalDb);
            pts.push({ x: x, y: y });
        }

        ctx.shadowColor = '#00ff00';
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (var pj = 1; pj < pts.length; pj++) {
            ctx.lineTo(pts[pj].x, pts[pj].y);
        }
        ctx.strokeStyle = '#00ff00';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.shadowBlur = 0;

        // Dots at each band
        for (var di = 0; di < eqBands.length; di++) {
            var band = eqBands[di];
            var dx = posX(band.freq);
            var gainHere = band.filter ? band.filter.gain.value : band.gain;
            var dy = posY(gainHere);
            var isSelected = di === selectedBand;
            ctx.beginPath();
            ctx.arc(dx, dy, isSelected ? 13 : 10, 0, Math.PI * 2);
            ctx.fillStyle = isSelected ? 'rgba(255, 255, 0, 0.2)' : 'rgba(0, 255, 0, 0.15)';
            ctx.fill();
            ctx.beginPath();
            ctx.arc(dx, dy, 7, 0, Math.PI * 2);
            ctx.fillStyle = '#000';
            ctx.fill();
            ctx.strokeStyle = isSelected ? '#ffff00' : '#00ff00';
            ctx.lineWidth = isSelected ? 3 : 2.5;
            ctx.stroke();
        }

        // Center reference line
        ctx.beginPath();
        ctx.moveTo(0, h / 2);
        ctx.lineTo(w, h / 2);
        ctx.strokeStyle = 'rgba(0, 255, 0, 0.2)';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 6]);
        ctx.stroke();
        ctx.setLineDash([]);

        // Frequency labels at bottom with background boxes
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (var fl = 0; fl < eqBands.length; fl++) {
            var lx = posX(eqBands[fl].freq);
            var lyt = h - 12;
            var lyb = h - 3;
            if (fl % 2 === 0) { lyt = h - 24; lyb = h - 15; }
            ctx.font = 'bold 11px monospace';
            var txt = formatFreq(eqBands[fl].freq);
            var tw = ctx.measureText(txt).width + 6;
            var tx = lx - tw / 2;
            var ty = lyt;
            ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
            ctx.fillRect(tx, ty, tw, lyb - lyt);
            ctx.fillStyle = 'rgba(0, 255, 0, 0.9)';
            ctx.fillText(txt, lx, (lyt + lyb) / 2);
        }
    }

    function startEqAnimation() {
        if (eqAnimating) return;
        eqAnimating = true;
        function tick() {
            if (!eqAnimating) { eqAnimRAF = null; return; }
            applyEqModulations();
            drawEqVisualization();
            eqAnimRAF = requestAnimationFrame(tick);
        }
        if (eqAnimRAF) cancelAnimationFrame(eqAnimRAF);
        tick();
    }

    function stopEqAnimation() {
        eqAnimating = false;
        if (eqAnimRAF) {
            cancelAnimationFrame(eqAnimRAF);
            eqAnimRAF = null;
        }
    }

    function startAutoPitch() {
        var currentTarget = 0;
        var currentVal = 0;
        var startVal = 0;
        var progress = 1;

        function nextTarget() {
            switch (autoPitchModes[autoPitchMode]) {
                case 'STEP':
                    return currentVal > 0 ? -1200 : 1200;
                case 'DRIFT':
                    return currentVal + (Math.floor(Math.random() * 401) - 200);
                default: // RND
                    return Math.floor(Math.random() * 2401) - 1200;
            }
        }

        function tick() {
            if (!autoPitchOn) { autoPitchRAF = null; return; }
            if (progress >= 1) {
                startVal = currentVal;
                currentTarget = Math.max(-1200, Math.min(1200, nextTarget()));
                progress = 0;
            }
            progress += autoPitchSpeed / 600;
            if (progress > 1) progress = 1;
            var t = progress * progress * (3 - 2 * progress);
            currentVal = startVal + (currentTarget - startVal) * t;
            DOM.pitchSlider.value = Math.round(currentVal);
            DOM.pitchValue.textContent = Math.round(currentVal) + '¢';
            updateActiveRates();
            autoPitchRAF = requestAnimationFrame(tick);
        }
        if (autoPitchRAF) cancelAnimationFrame(autoPitchRAF);
        autoPitchRAF = requestAnimationFrame(tick);
    }

    function stopAutoPitch() {
        autoPitchOn = false;
        if (autoPitchRAF) {
            cancelAnimationFrame(autoPitchRAF);
            autoPitchRAF = null;
        }
        DOM.pitchSlider.value = '0';
        DOM.pitchValue.textContent = '0¢';
        if (DOM.pitchSpeedWrap) DOM.pitchSpeedWrap.style.display = 'none';
        updateActiveRates();
    }

    document.addEventListener('DOMContentLoaded', function () {
        start();
        // Restore imported files from IndexedDB after soundboard is built
        setTimeout(restoreImports, 100);
    });
})();
