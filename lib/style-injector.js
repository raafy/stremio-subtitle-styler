const config = require('../config.json');

function generateVTTStyles(cfg) {
    const style = cfg.style;
    const cssProps = [];

    if (style.fontSize && style.fontSize !== 100) {
        cssProps.push(`font-size: ${style.fontSize}%`);
    }
    if (style.fontColor) {
        cssProps.push(`color: ${style.fontColor}`);
    }
    if (style.fontFamily) {
        cssProps.push(`font-family: ${style.fontFamily}`);
    }
    if (style.bold) {
        cssProps.push('font-weight: bold');
    }
    if (style.italic) {
        cssProps.push('font-style: italic');
    }
    if (style.backgroundColor) {
        cssProps.push(`background-color: ${style.backgroundColor}`);
    }
    if (style.outlineWidth > 0 && style.outlineColor) {
        cssProps.push(`text-shadow: ${style.outlineColor} 0px 0px ${style.outlineWidth}px, ${style.outlineColor} 0px 0px ${style.outlineWidth}px, ${style.outlineColor} 0px 0px ${style.outlineWidth}px, ${style.outlineColor} 0px 0px ${style.outlineWidth}px`);
    }
    if (style.shadowOffsetX || style.shadowOffsetY || style.shadowBlur) {
        const sx = style.shadowOffsetX || 0;
        const sy = style.shadowOffsetY || 0;
        const sb = style.shadowBlur || 0;
        const sc = style.shadowColor || 'rgba(0,0,0,0.5)';
        cssProps.push(`text-shadow: ${sc} ${sx}px ${sy}px ${sb}px`);
    }

    const positionCSS = getPositionCSS(style.position, style.verticalMargin);

    return `::cue {
    ${cssProps.join(';\n    ')};
    ${positionCSS}
}`;
}

function getPositionCSS(position, margin) {
    const m = margin || 5;
    switch (position) {
        case 'top':
            return `\n    position: top;\n    line-height: ${m}%;`;
        case 'middle':
            return `\n    position: middle;\n    line-height: 50%;`;
        case 'bottom':
        default:
            return `\n    line-height: ${100 - m}%;`;
    }
}

function injectStylesIntoVTT(vttContent, cfg) {
    cfg = cfg || config;
    const styleBlock = generateVTTStyles(cfg);

    if (vttContent.includes('STYLE')) {
        return vttContent.replace(/STYLE\s*\n/g, `STYLE\n${styleBlock}\n\nSTYLE\n`);
    }

    const headerEnd = vttContent.indexOf('\n\n');
    if (headerEnd === -1) {
        return `WEBVTT\n\nSTYLE\n${styleBlock}\n\n${vttContent}`;
    }

    const header = vttContent.substring(0, headerEnd);
    const body = vttContent.substring(headerEnd);
    return `${header}\n\nSTYLE\n${styleBlock}\n${body}`;
}

function injectStylesIntoASS(assContent, cfg) {
    cfg = cfg || config;
    const style = cfg.style;

    const fontSize = style.fontSize ? Math.round(style.fontSize * 0.72) : 36;
    const fontWeight = style.bold ? -1 : 0;
    const fontStyle = style.italic ? -1 : 0;
    const outlineWidth = style.outlineWidth || 0;

    const newStyleLine = `Style: CustomStyler,${style.fontFamily || 'Arial'},${fontSize},${style.fontColor || '&H00FFFFFF'},${style.backgroundColor || '&H80000000'},${style.backgroundColor || '&H80000000'},${style.fontColor || '&H00FFFFFF'},${fontWeight},${fontStyle},0,0,100,100,0,0,1,${outlineWidth},${style.outlineColor ? assColor(style.outlineColor) : '&H00000000'},2,${style.shadowOffsetX || 2},0,30,30,30,1`;

    if (assContent.includes('[V4+ Styles]')) {
        const lines = assContent.split('\n');
        let inStyles = false;
        const result = [];
        let styleInserted = false;

        for (const line of lines) {
            if (line.trim() === '[V4+ Styles]') {
                inStyles = true;
                result.push(line);
                continue;
            }
            if (inStyles && line.trim().startsWith('[')) {
                if (!styleInserted) {
                    result.push(newStyleLine);
                    styleInserted = true;
                }
                inStyles = false;
            }
            if (inStyles && line.trim().startsWith('Format:')) {
                result.push(line);
                result.push(newStyleLine);
                styleInserted = true;
                continue;
            }
            result.push(line);
        }

        return result.join('\n');
    }

    return assContent;
}

function assColor(hexColor) {
    if (hexColor.startsWith('&H')) return hexColor;
    hexColor = hexColor.replace('#', '');
    const r = hexColor.substring(0, 2);
    const g = hexColor.substring(2, 4);
    const b = hexColor.substring(4, 6);
    return `&H00${b}${g}${r}`;
}

module.exports = { generateVTTStyles, injectStylesIntoVTT, injectStylesIntoASS };
