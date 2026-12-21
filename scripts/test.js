const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');

// 1. config.js must match the audio folder exactly.
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(root, 'config.js'), 'utf8'), sandbox);
const cfg = sandbox.window.SOUND_CONFIG;
const audioDir = path.join(root, 'audio');
const ALLOWED = ['.mp3', '.wav', '.ogg', '.flac', '.m4a', '.aac', '.opus', '.webm'];

let expectedTotal = 0;
const dirs = fs.readdirSync(audioDir);
for (const item of dirs) {
    const dirPath = path.join(audioDir, item);
    if (!fs.statSync(dirPath).isDirectory()) continue;
    const files = fs.readdirSync(dirPath)
        .filter(f => ALLOWED.includes(path.extname(f).toLowerCase()) && !f.startsWith('DELETE_'))
        .sort();
    if (files.length === 0) {
        assert.strictEqual(cfg[item], undefined, `empty folder should not be in config: ${item}`);
        continue;
    }
    const listed = cfg[item];
    assert(Array.isArray(listed), `missing category in config: ${item}`);
    assert.deepStrictEqual(Array.from(listed, e => e[0]), files, `file list differs for ${item}`);
    for (const [file, size] of listed) {
        assert.strictEqual(size, fs.statSync(path.join(dirPath, file)).size, `wrong size for ${item}/${file}`);
    }
    expectedTotal += files.length;
}
assert.strictEqual(
    Object.values(cfg).reduce((sum, list) => sum + list.length, 0),
    expectedTotal,
    'config total does not match audio folder'
);
console.log(`config.js OK: ${Object.keys(cfg).length} categories, ${expectedTotal} sounds`);

// 2. Limiter must limit both stereo channels, not only the left one.
const limiterCtx = {
    sampleRate: 48000,
    Float32Array,
    Math,
    AudioWorkletProcessor: class { constructor() { this.port = { onmessage: null }; } },
    registerProcessor: (name, cls) => { limiterCtx.Processor = cls; }
};
vm.runInNewContext(fs.readFileSync(path.join(root, 'brickwall-limiter.js'), 'utf8'), limiterCtx);
const proc = new limiterCtx.Processor({ parameterData: { threshold: -6 } });
const frames = 128;
const thresholdLin = Math.pow(10, -6 / 20);
let maxRight = 0;
for (let block = 0; block < 40; block++) {
    const left = new Float32Array(frames);
    const right = new Float32Array(frames).fill(1);
    const outL = new Float32Array(frames);
    const outR = new Float32Array(frames);
    proc.process([[left, right]], [[outL, outR]]);
    for (let i = 0; i < frames; i++) {
        assert(Math.abs(outL[i]) < 1e-6, 'silent left channel should stay silent');
        maxRight = Math.max(maxRight, Math.abs(outR[i]));
    }
}
assert(maxRight <= thresholdLin * 1.02, `right channel not limited: peak ${maxRight} > ${thresholdLin * 1.02}`);
console.log(`limiter OK: right-channel peak ${maxRight.toFixed(4)} <= ${thresholdLin.toFixed(4)}`);
