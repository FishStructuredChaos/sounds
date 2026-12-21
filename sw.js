// Bump CACHE to discard old app shell/audio entries; config pruning removes deleted sounds.
var CACHE = 'soundboard-v3';
var CACHE_PREFIX = 'soundboard-';
var AUDIO_RE = /\.(mp3|wav|ogg|flac|m4a|aac|opus|webm)$/i;
var SHELL = ['index.html', 'app.js', 'config.js'];

function pruneAudioCache() {
    return fetch('config.js', { cache: 'no-cache' })
        .then(function (res) {
            if (!res.ok) throw new Error('config.js');
            return res.text();
        })
        .then(function (text) {
            var cfg = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
            var keep = {};
            Object.keys(cfg).forEach(function (cat) {
                (cfg[cat] || []).forEach(function (entry) {
                    var file = Array.isArray(entry) ? entry[0] : (entry && entry.name);
                    if (file) keep['audio/' + cat + '/' + file] = true;
                });
            });
            var scopePath = new URL('./', self.location.href).pathname;
            return caches.open(CACHE).then(function (cache) {
                return cache.keys().then(function (reqs) {
                    return Promise.all(reqs.map(function (req) {
                        var u = new URL(req.url);
                        if (!AUDIO_RE.test(u.pathname)) return;
                        var rel = decodeURIComponent(u.pathname.slice(scopePath.length));
                        if (!keep[rel]) return cache.delete(req);
                    }));
                });
            });
        })
        .catch(function () {});
}

self.addEventListener('install', function (e) {
    e.waitUntil(
        Promise.all([
            caches.open(CACHE).then(function (cache) { return cache.addAll(SHELL); }),
            pruneAudioCache()
        ]).then(function () {
            return self.skipWaiting();
        })
    );
});

self.addEventListener('activate', function (e) {
    e.waitUntil(
        caches.keys().then(function (keys) {
            return Promise.all(
                keys.filter(function (k) { return k.indexOf(CACHE_PREFIX) === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); })
            );
        }).then(function () {
            return self.clients.claim();
        })
    );
});

function handleAudio(request) {
    return caches.open(CACHE).then(function (cache) {
        return cache.match(request).then(function (cached) {
            // Always revalidate in the background so replaced sounds propagate.
            var network = fetch(request).then(function (res) {
                if (!res.ok) return res;
                return cache.put(request, res.clone()).then(function () { return res; }, function () { return res; });
            }).catch(function () {
                // Offline or fetch failed — fall back to cache if we have one.
                return cached || Response.error();
            });
            // Stale-while-revalidate: serve cache instantly if present, else wait on network.
            return cached || network;
        });
    });
}

function handleShell(request, url) {
    return fetch(request).then(function (res) {
        var isShell = request.mode === 'navigate' || /\.(html|js)$/.test(url.pathname);
        if (res.ok && isShell) {
            var copy = res.clone();
            caches.open(CACHE).then(function (cache) {
                return cache.put(request, copy);
            }).catch(function () {});
        }
        return res;
    }).catch(function () {
        return caches.match(request).then(function (cached) {
            if (cached) return cached;
            if (request.mode === 'navigate') {
                return caches.match('index.html').then(function (page) { return page || Response.error(); });
            }
            return Response.error();
        });
    });
}

self.addEventListener('fetch', function (e) {
    if (e.request.method !== 'GET') return;
    var url = new URL(e.request.url);
    if (url.origin !== self.location.origin) return;

    if (AUDIO_RE.test(url.pathname)) {
        e.respondWith(handleAudio(e.request));
        return;
    }
    e.respondWith(handleShell(e.request, url));
});

// Prune when the worker starts after a deploy, even if sw.js itself did not change.
pruneAudioCache();
