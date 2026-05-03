const { addonBuilder, serveHTTP } = require('stremio-addon-sdk');
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const url = require('url');

const styleInjector = require('./lib/style-injector');
const formatConverter = require('./lib/format-converter');
const timingAdjuster = require('./lib/timing-adjuster');
const encodingFixer = require('./lib/encoding-fixer');

const CONFIG_PATH = path.join(__dirname, 'config.json');
const FONTS_DIR = path.join(__dirname, 'fonts');

// Ensure fonts directory exists
if (!fs.existsSync(FONTS_DIR)) {
    fs.mkdirSync(FONTS_DIR, { recursive: true });
}

const defaultConfig = {
    style: {
        fontFamily: 'Arial',
        fontSize: 100,
        fontColor: '#ffffff',
        backgroundColor: 'rgba(0,0,0,0.75)',
        bold: false,
        italic: false,
        uppercase: false,
        letterSpacing: 0,
        lineHeight: 1.4,
        textTransform: 'none',
        opacity: 100,
        outlineColor: '#000000',
        outlineWidth: 1,
        shadowColor: 'rgba(0,0,0,0.5)',
        shadowOffsetX: 2,
        shadowOffsetY: 2,
        shadowBlur: 2,
        position: 'bottom',
        verticalMargin: 5,
        align: 'center',
        horizontalPadding: 20
    },
    timing: { offsetMs: 0, speed: 1.0 },
    encoding: { autoDetect: true, forceEncoding: null },
    format: { convertTo: 'vtt', stripFormatting: false },
    customFonts: []
};

function loadConfig() {
    try {
        const cfg = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8'));
        // Merge with defaults to ensure new fields exist
        return mergeDeep(JSON.parse(JSON.stringify(defaultConfig)), cfg);
    } catch {
        return JSON.parse(JSON.stringify(defaultConfig));
    }
}

function saveConfig(cfg) {
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2));
}

function mergeDeep(target, source) {
    const output = Object.assign({}, target);
    if (isObject(target) && isObject(source)) {
        Object.keys(source).forEach(key => {
            if (isObject(source[key])) {
                if (!(key in target)) {
                    Object.assign(output, { [key]: source[key] });
                } else {
                    output[key] = mergeDeep(target[key], source[key]);
                }
            } else {
                Object.assign(output, { [key]: source[key] });
            }
        });
    }
    return output;
}

function isObject(item) {
    return item && typeof item === 'object' && !Array.isArray(item);
}

// Parse multipart form data for font uploads
function parseMultipart(req, callback) {
    const contentType = req.headers['content-type'];
    if (!contentType || !contentType.includes('multipart/form-data')) {
        return callback(new Error('Invalid content type'));
    }

    const boundary = contentType.split('boundary=')[1];
    if (!boundary) {
        return callback(new Error('No boundary found'));
    }

    let body = Buffer.alloc(0);
    req.on('data', chunk => {
        body = Buffer.concat([body, chunk]);
    });

    req.on('end', () => {
        const boundaryBuffer = Buffer.from('--' + boundary);
        const parts = [];
        let start = 0;

        while (true) {
            const idx = body.indexOf(boundaryBuffer, start);
            if (idx === -1) break;

            const nextIdx = body.indexOf(boundaryBuffer, idx + boundaryBuffer.length);
            if (nextIdx === -1) break;

            let part = body.slice(idx + boundaryBuffer.length, nextIdx);
            // Remove leading \r\n and trailing \r\n--
            if (part.slice(0, 2).toString() === '\r\n') {
                part = part.slice(2);
            }
            if (part.slice(-2).toString() === '\r\n') {
                part = part.slice(0, -2);
            }
            if (part.slice(-2).toString() === '--') {
                part = part.slice(0, -2);
            }
            if (part.slice(0, 2).toString() === '--') {
                part = part.slice(2);
            }

            parts.push(part);
            start = nextIdx;
        }

        const result = { files: [], fields: {} };

        for (const part of parts) {
            const headerEnd = part.indexOf('\r\n\r\n');
            if (headerEnd === -1) continue;

            const headers = part.slice(0, headerEnd).toString();
            const data = part.slice(headerEnd + 4);

            const nameMatch = headers.match(/name="([^"]+)"/);
            const filenameMatch = headers.match(/filename="([^"]+)"/);

            if (filenameMatch && nameMatch) {
                result.files.push({
                    fieldname: nameMatch[1],
                    filename: filenameMatch[1],
                    data: data
                });
            } else if (nameMatch) {
                result.fields[nameMatch[1]] = data.toString().trim();
            }
        }

        callback(null, result);
    });
}

const builder = new addonBuilder({
    id: 'community.subtitle.styler',
    version: '1.1.0',
    name: 'Subtitle Styler Pro',
    description: 'Advanced subtitle customization with custom fonts, full styling control, encoding fixes, and format conversion',
    resources: ['subtitles'],
    types: ['movie', 'series'],
    idPrefixes: ['tt'],
    catalogs: [],
    behaviorHints: { 
        configurable: true, 
        configurationRequired: false,
        configurationURL: '/configure'
    }
});

builder.defineSubtitlesHandler(function(args) {
    return Promise.resolve({ subtitles: [] });
});

const addonInterface = builder.getInterface();
const configHtml = fs.readFileSync(path.join(__dirname, 'public', 'config.html'), 'utf-8');

// Font upload handler
function handleFontUpload(req, res) {
    parseMultipart(req, async (err, result) => {
        if (err) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Failed to parse upload' }));
            return;
        }

        if (!result.files || result.files.length === 0) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'No file uploaded' }));
            return;
        }

        const file = result.files[0];
        const ext = path.extname(file.filename).toLowerCase();
        
        if (!['.ttf', '.otf', '.woff', '.woff2'].includes(ext)) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Invalid file type. Only TTF, OTF, WOFF, WOFF2 allowed' }));
            return;
        }

        if (file.data.length > 10 * 1024 * 1024) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'File too large. Max 10MB' }));
            return;
        }

        // Generate safe filename
        const timestamp = Date.now();
        const safeName = file.filename.replace(/[^a-zA-Z0-9.-]/g, '_');
        const uniqueFilename = `${timestamp}-${safeName}`;
        const fontPath = path.join(FONTS_DIR, uniqueFilename);

        try {
            fs.writeFileSync(fontPath, file.data);
            
            // Extract font family name (simplified - just use filename without extension)
            const fontFamily = path.basename(file.filename, ext);
            
            // Update config with new font
            const cfg = loadConfig();
            const fontEntry = {
                name: fontFamily,
                filename: uniqueFilename,
                family: fontFamily + '-' + timestamp,
                originalName: file.filename,
                size: file.data.length,
                uploaded: new Date().toISOString()
            };
            
            cfg.customFonts = cfg.customFonts || [];
            cfg.customFonts.push(fontEntry);
            saveConfig(cfg);

            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({
                success: true,
                name: fontEntry.name,
                filename: fontEntry.filename,
                family: fontEntry.family
            }));
        } catch (e) {
            console.error('Font save error:', e);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Failed to save font' }));
        }
    });
}

// Font deletion handler
function handleFontDelete(req, res, filename) {
    try {
        const cfg = loadConfig();
        const fontIndex = cfg.customFonts.findIndex(f => f.filename === filename);
        
        if (fontIndex === -1) {
            res.writeHead(404, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Font not found' }));
            return;
        }

        const font = cfg.customFonts[fontIndex];
        const fontPath = path.join(FONTS_DIR, font.filename);
        
        // Delete file
        if (fs.existsSync(fontPath)) {
            fs.unlinkSync(fontPath);
        }
        
        // Remove from config
        cfg.customFonts.splice(fontIndex, 1);
        saveConfig(cfg);

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
    } catch (e) {
        console.error('Font delete error:', e);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Failed to delete font' }));
    }
}

// Fetch subtitle from URL (supports http and https)
function fetchSubtitle(subtitleUrl, callback) {
    const client = subtitleUrl.startsWith('https') ? https : http;
    const request = client.get(subtitleUrl, { timeout: 30000 }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
            // Follow redirects
            return fetchSubtitle(res.headers.location, callback);
        }
        if (res.statusCode !== 200) {
            return callback(new Error(`HTTP ${res.statusCode}`));
        }

        const chunks = [];
        res.on('data', chunk => chunks.push(chunk));
        res.on('end', () => {
            callback(null, Buffer.concat(chunks));
        });
    });

    request.on('error', callback);
    request.on('timeout', () => {
        request.destroy();
        callback(new Error('Request timeout'));
    });
}

const server = http.createServer(function(req, res) {
    const parsedUrl = url.parse(req.url, true);
    const pathname = parsedUrl.pathname;

    // CORS headers for all responses
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
        res.writeHead(200);
        res.end();
        return;
    }

    // Configuration UI
    if (pathname === '/configure' || pathname === '/configure/') {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(configHtml);
        return;
    }

    // Get config
    if (pathname === '/api/config' && req.method === 'GET') {
        const cfg = loadConfig();
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(cfg));
        return;
    }

    // Update config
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

    // Font upload
    if (pathname === '/api/upload-font' && req.method === 'POST') {
        handleFontUpload(req, res);
        return;
    }

    // Font delete
    if (pathname === '/api/delete-font' && req.method === 'DELETE') {
        const filename = parsedUrl.query.filename;
        if (!filename) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Missing filename' }));
            return;
        }
        handleFontDelete(req, res, filename);
        return;
    }

    // Font serving (for custom fonts in preview/subtitles)
    if (pathname.startsWith('/fonts/') && req.method === 'GET') {
        const fontFile = pathname.replace('/fonts/', '');
        const fontPath = path.join(FONTS_DIR, path.basename(fontFile));
        
        if (!fs.existsSync(fontPath)) {
            res.writeHead(404, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Font not found' }));
            return;
        }

        const ext = path.extname(fontPath);
        const contentTypes = {
            '.ttf': 'font/ttf',
            '.otf': 'font/otf',
            '.woff': 'font/woff',
            '.woff2': 'font/woff2'
        };

        res.writeHead(200, { 
            'Content-Type': contentTypes[ext] || 'application/octet-stream',
            'Cache-Control': 'public, max-age=31536000'
        });
        fs.createReadStream(fontPath).pipe(res);
        return;
    }

    // Process subtitle
    if (pathname === '/api/process' && req.method === 'GET') {
        const subtitleUrl = parsedUrl.query.url;
        if (!subtitleUrl) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Missing url parameter' }));
            return;
        }

        const cfg = loadConfig();

        fetchSubtitle(subtitleUrl, (err, buffer) => {
            if (err) {
                console.error('Fetch error:', err);
                res.writeHead(502, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: `Failed to fetch subtitle: ${err.message}` }));
                return;
            }

            try {
                // Encoding fix
                let content;
                if (cfg.encoding.autoDetect || cfg.encoding.forceEncoding) {
                    content = encodingFixer.convertToUtf8(buffer, cfg.encoding.forceEncoding);
                } else {
                    content = buffer.toString('utf-8');
                }

                // Strip formatting if requested
                if (cfg.format.stripFormatting) {
                    content = content.replace(/<[^>]+>/g, '').replace(/\{[^}]+\}/g, '');
                }

                // Format conversion
                const sourceFormat = formatConverter.detectFormat(content);
                let currentFormat = sourceFormat;
                
                if (cfg.format.convertTo && sourceFormat !== cfg.format.convertTo) {
                    content = formatConverter.convertTo(content, cfg.format.convertTo);
                    currentFormat = cfg.format.convertTo;
                }

                // Timing adjustment
                if (cfg.timing.offsetMs || cfg.timing.speed !== 1.0) {
                    content = timingAdjuster.adjustTiming(content, currentFormat, cfg.timing.offsetMs, cfg.timing.speed);
                }

                // Style injection
                if (currentFormat === 'vtt') {
                    content = styleInjector.injectStylesIntoVTT(content, cfg);
                } else if (currentFormat === 'ass') {
                    content = styleInjector.injectStylesIntoASS(content, cfg);
                }

                // Determine content type
                const contentTypes = {
                    'vtt': 'text/vtt; charset=utf-8',
                    'srt': 'text/srt; charset=utf-8',
                    'ass': 'text/x-ssa; charset=utf-8'
                };

                res.writeHead(200, { 
                    'Content-Type': contentTypes[currentFormat] || 'text/plain; charset=utf-8',
                    'Access-Control-Allow-Origin': '*'
                });
                res.end(content);
            } catch (e) {
                console.error('Processing error:', e);
                res.writeHead(500, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: `Processing failed: ${e.message}` }));
            }
        });
        return;
    }

    // Manifest
    if (pathname === '/manifest.json') {
        const manifest = addonInterface.manifest || {};
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(manifest));
        return;
    }

    // Fallback to addon SDK
    addonInterface(req, res, () => {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Not Found');
    });
});

const PORT = process.env.PORT || 7000;
server.listen(PORT, () => {
    console.log(`╔════════════════════════════════════════════════════════╗`);
    console.log(`║     🎬 Subtitle Styler Pro v1.1.0                      ║`);
    console.log(`╠════════════════════════════════════════════════════════╣`);
    console.log(`║  Server: http://127.0.0.1:${PORT}                      ║`);
    console.log(`║  Config: http://127.0.0.1:${PORT}/configure            ║`);
    console.log(`║  Manifest: http://127.0.0.1:${PORT}/manifest.json      ║`);
    console.log(`╚════════════════════════════════════════════════════════╝`);
});
