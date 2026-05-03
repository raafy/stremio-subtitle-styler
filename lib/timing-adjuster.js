function adjustVttTiming(vttContent, offsetMs, speed) {
    if (!offsetMs && speed === 1.0) return vttContent;

    const lines = vttContent.split('\n');
    const result = [];

    for (const line of lines) {
        const match = line.match(/^(\d{2}:\d{2}:\d{2}\.\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}\.\d{3})/);
        if (match) {
            const start = adjustTimestamp(match[1], offsetMs, speed);
            const end = adjustTimestamp(match[2], offsetMs, speed);
            const rest = line.substring(match[0].length);
            result.push(`${start} --> ${end}${rest}`);
        } else {
            result.push(line);
        }
    }

    return result.join('\n');
}

function adjustSrtTiming(srtContent, offsetMs, speed) {
    if (!offsetMs && speed === 1.0) return srtContent;

    const lines = srtContent.split('\n');
    const result = [];

    for (const line of lines) {
        const match = line.match(/^(\d{2}:\d{2}:\d{2},\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2},\d{3})/);
        if (match) {
            const start = adjustTimestamp(match[1].replace(',', '.'), offsetMs, speed).replace('.', ',');
            const end = adjustTimestamp(match[2].replace(',', '.'), offsetMs, speed).replace('.', ',');
            const rest = line.substring(match[0].length);
            result.push(`${start} --> ${end}${rest}`);
        } else {
            result.push(line);
        }
    }

    return result.join('\n');
}

function adjustTimestamp(ts, offsetMs, speed) {
    const totalMs = timestampToMs(ts);
    let adjusted = totalMs;

    if (speed !== 1.0) {
        adjusted = Math.round(totalMs * speed);
    }
    adjusted += offsetMs;

    if (adjusted < 0) adjusted = 0;

    return msToTimestamp(adjusted);
}

function timestampToMs(ts) {
    const parts = ts.match(/(\d{2}):(\d{2}):(\d{2})[.,](\d{3})/);
    if (!parts) return 0;
    const [, h, m, s, ms] = parts;
    return (parseInt(h) * 3600 + parseInt(m) * 60 + parseInt(s)) * 1000 + parseInt(ms);
}

function msToTimestamp(ms) {
    const totalSeconds = Math.floor(ms / 1000);
    const milliseconds = ms % 1000;
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(milliseconds).padStart(3, '0')}`;
}

function adjustTiming(content, format, offsetMs, speed) {
    offsetMs = offsetMs || 0;
    speed = speed || 1.0;

    if (format === 'vtt') return adjustVttTiming(content, offsetMs, speed);
    if (format === 'srt') return adjustSrtTiming(content, offsetMs, speed);
    return content;
}

module.exports = { adjustTiming, adjustVttTiming, adjustSrtTiming, timestampToMs, msToTimestamp };
