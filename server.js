const { addonBuilder, serveHTTP, publishToCentral } = require('stremio-addon-sdk');
const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');

const styleInjector = require('./lib/style-injector');
const formatConverter = require('./lib/format-converter');
const timingAdjuster = require('./lib/timing-adjuster');
const encodingFixer = require('./lib/encoding-fixer');

const CONFIG_PATH = path.join(__dirname, 'config.json');

function loadConfig() {
    try {
        return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8'));
    } catch {
        return {
            style: { fontSize: 100, fontColor: '#ffffff', fontFamily: 'Arial', bold: false, italic: false, backgroundColor: 'rgba(0,0,0,0.75)', outlineColor: '#000000', outlineWidth: 1, shadowColor: 'rgba(0,0,0,0.5)', shadowOffsetX: 2, shadowOffsetY: 2, shadowBlur: 2, position: 'bottom', verticalMargin: 5 },
            timing: { offsetMs: 0, speed: 1.0 },
            encoding: { autoDetect: true, forceEncoding: null },
            format: { convertTo: 'vtt' }
        };
    }
}

function saveConfig(cfg) {
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2));
}

const builder = new addonBuilder({
    id: 'community.subtitle.styler',
    version: '1.0.0',
    name: 'Subtitle Styler',
    description: 'Customize subtitles: styling, format conversion, timing adjustments, and encoding fixes',
    resources: ['subtitles'],
    types: ['movie', 'series'],
    idPrefixes: ['tt'],
    catalogs: [],
    behaviorHints: { configurable: true, configurationRequired: false }
});

builder.defineSubtitlesHandler(function(args) {
    return Promise.resolve({ subtitles: [] });
});

const addonInterface = builder.getInterface();
const originalRouter = addonInterface;

const configHtml = fs.readFileSync(path.join(__dirname, 'public', 'config.html'), 'utf-8');

const server = http.createServer(function(req, res) {
    const parsedUrl = url.parse(req.url, true);
    const pathname = parsedUrl.pathname;

    if (pathname === '/configure' || pathname === '/configure/') {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(configHtml);
        return;
    }

    if (pathname === '/api/config' && req.method === 'GET') {
        const cfg = loadConfig();
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(cfg));
        return;
    }

    if (pathname === '/api/config' && req.method === 'PUT') {
        let body = '';
        req.on('data', chunk => { body += chunk; });
        req.on('end', () => {
            try {
                const newCfg = JSON.parse(body);
                saveConfig(newCfg);
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: true }));
            } catch (e) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Invalid JSON' }));
            }
        });
        return;
    }

    if (pathname === '/api/process' && req.method === 'GET') {
        const subtitleUrl = parsedUrl.query.url;
        if (!subtitleUrl) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Missing url parameter' }));
            return;
        }

        const cfg = loadConfig();

        http.get(subtitleUrl, (subRes) => {
            const chunks = [];
            subRes.on('data', chunk => chunks.push(chunk));
            subRes.on('end', () => {
                const buffer = Buffer.concat(chunks);

                let content;
                if (cfg.encoding.autoDetect || cfg.encoding.forceEncoding) {
                    content = encodingFixer.convertToUtf8(buffer, cfg.encoding.forceEncoding);
                } else {
                    content = buffer.toString('utf-8');
                }

                const sourceFormat = formatConverter.detectFormat(content);
                if (cfg.format.convertTo && sourceFormat !== cfg.format.convertTo) {
                    content = formatConverter.convertTo(content, cfg.format.convertTo);
                }

                const currentFormat = cfg.format.convertTo || sourceFormat;

                if (cfg.timing.offsetMs || cfg.timing.speed !== 1.0) {
                    content = timingAdjuster.adjustTiming(content, currentFormat, cfg.timing.offsetMs, cfg.timing.speed);
                }

                if (currentFormat === 'vtt') {
                    content = styleInjector.injectStylesIntoVTT(content, cfg);
                } else if (currentFormat === 'ass') {
                    content = styleInjector.injectStylesIntoASS(content, cfg);
                }

                const contentType = currentFormat === 'vtt' ? 'text/vtt' : currentFormat === 'srt' ? 'text/srt' : 'text/plain';
                res.writeHead(200, { 'Content-Type': contentType, 'Access-Control-Allow-Origin': '*' });
                res.end(content);
            });
        }).on('error', (e) => {
            res.writeHead(502, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: `Failed to fetch subtitle: ${e.message}` }));
        });
        return;
    }

    if (pathname === '/manifest.json') {
        const manifest = addonInterface.manifest || addonInterface.getManifest ? (addonInterface.getManifest ? addonInterface.getManifest() : addonInterface.manifest) : {};
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(manifest));
        return;
    }

    addonInterface(req, res, () => {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Not Found');
    });
});

const PORT = process.env.PORT || 7000;
server.listen(PORT, () => {
    console.log(`Subtitle Styler addon running at http://127.0.0.1:${PORT}`);
    console.log(`Configuration UI: http://127.0.0.1:${PORT}/configure`);
    console.log(`Manifest: http://127.0.0.1:${PORT}/manifest.json`);
});
