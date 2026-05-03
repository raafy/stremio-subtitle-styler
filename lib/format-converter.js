function srtToVtt(srtContent) {
    let vtt = 'WEBVTT\n\n';

    const blocks = srtContent.trim().split(/\n\s*\n/);

    for (const block of blocks) {
        const lines = block.trim().split('\n');
        if (lines.length < 3) continue;

        const timeLine = lines.find(l => l.includes('-->'));
        if (!timeLine) continue;

        const vttTimeLine = timeLine
            .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');

        const textStart = lines.indexOf(timeLine) + 1;
        const text = lines.slice(textStart).join('\n');

        vtt += `${vttTimeLine}\n${text}\n\n`;
    }

    return vtt;
}

function vttToSrt(vttContent) {
    let srt = '';
    let index = 1;

    const content = vttContent.replace(/^WEBVTT[^\n]*\n\n?/, '');
    const blocks = content.trim().split(/\n\s*\n/);

    for (const block of blocks) {
        if (block.trim().startsWith('STYLE') || block.trim().startsWith('NOTE')) continue;

        const lines = block.trim().split('\n');
        const timeLine = lines.find(l => l.includes('-->'));
        if (!timeLine) continue;

        const srtTimeLine = timeLine
            .replace(/(\d{2}:\d{2}:\d{2})\.(\d{3})/g, '$1,$2')
            .replace(/position:\S+/gi, '')
            .replace(/align:\S+/gi, '')
            .replace(/line:\S+/gi, '')
            .trim();

        const textStart = lines.indexOf(timeLine) + 1;
        const text = lines.slice(textStart).join('\n');

        srt += `${index}\n${srtTimeLine}\n${text}\n\n`;
        index++;
    }

    return srt.trim() + '\n';
}

function assToVtt(assContent) {
    let vtt = 'WEBVTT\n\n';
    const lines = assContent.split('\n');
    let inEvents = false;
    let textFormat = null;

    for (const line of lines) {
        const trimmed = line.trim();

        if (trimmed === '[Events]') {
            inEvents = true;
            continue;
        }
        if (trimmed.startsWith('[') && inEvents) {
            inEvents = false;
            continue;
        }
        if (inEvents && trimmed.startsWith('Format:')) {
            textFormat = trimmed.substring('Format:'.length).split(',').map(s => s.trim());
            continue;
        }
        if (inEvents && trimmed.startsWith('Dialogue:')) {
            const parts = trimmed.substring('Dialogue:'.length).split(',');
            if (parts.length < 10) continue;

            const fields = {};
            textFormat.forEach((key, i) => {
                fields[key] = i < 9 ? (parts[i] || '').trim() : parts.slice(i).join(',').trim();
            });

            const start = assTimeToVtt(fields.Start);
            const end = assTimeToVtt(fields.End);
            const text = (fields.Text || '')
                .replace(/\{[^}]*\}/g, '')
                .replace(/\\N/g, '\n')
                .replace(/\\n/g, '\n')
                .trim();

            if (text) {
                vtt += `${start} --> ${end}\n${text}\n\n`;
            }
        }
    }

    return vtt;
}

function assTimeToVtt(timeStr) {
    const match = timeStr.trim().match(/(\d+):(\d+):(\d+)\.(\d+)/);
    if (!match) return '00:00:00.000';
    const [, h, m, s, ms] = match;
    return `${pad(h)}:${pad(m)}:${pad(s)}.${ms.padEnd(3, '0').substring(0, 3)}`;
}

function pad(n) {
    return String(n).padStart(2, '0');
}

function detectFormat(content) {
    const trimmed = content.trim();
    if (trimmed.startsWith('WEBVTT')) return 'vtt';
    if (trimmed.match(/^\d+\s*\n\d{2}:\d{2}/m)) return 'srt';
    if (trimmed.includes('[V4+ Styles]') || trimmed.includes('[Script Info]')) return 'ass';
    if (trimmed.match(/^\d+\s*\n\d{2}:\d{2}:\d{2},\d{3}/m)) return 'srt';
    return 'unknown';
}

function convertTo(content, targetFormat) {
    const sourceFormat = detectFormat(content);

    if (sourceFormat === targetFormat) return content;

    switch (targetFormat) {
        case 'vtt':
            if (sourceFormat === 'srt') return srtToVtt(content);
            if (sourceFormat === 'ass') return assToVtt(content);
            return content;
        case 'srt':
            if (sourceFormat === 'vtt') return vttToSrt(content);
            if (sourceFormat === 'ass') return assToVtt(content).then(vttToSrt);
            return content;
        default:
            return content;
    }
}

module.exports = { detectFormat, convertTo, srtToVtt, vttToSrt, assToVtt };
