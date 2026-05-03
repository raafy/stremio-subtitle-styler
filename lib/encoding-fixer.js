const iconv = require('iconv-lite');
const jschardet = require('jschardet');

function detectEncoding(buffer) {
    const result = jschardet.detect(buffer);
    if (result.confidence > 0.7) {
        return result.encoding;
    }
    return null;
}

function convertToUtf8(buffer, forceEncoding) {
    if (forceEncoding) {
        if (iconv.encodingExists(forceEncoding)) {
            return iconv.decode(buffer, forceEncoding);
        }
        return buffer.toString('utf-8');
    }

    const detected = detectEncoding(buffer);
    if (detected && detected.toLowerCase() !== 'utf-8' && iconv.encodingExists(detected)) {
        return iconv.decode(buffer, detected);
    }

    return buffer.toString('utf-8');
}

module.exports = { detectEncoding, convertToUtf8 };
