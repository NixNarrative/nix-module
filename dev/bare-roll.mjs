// 1.7.9: find bare `new Roll(...).evaluate(...)` rolls with dice in v14 code. Under CAT Manual Rolls they roll
// digitally (no workflow / actor context) or prompt on the wrong client: use nixRoll / nixRolls (scripts/roll-tool.mjs).
// Allowed: fixed numbers (`new Roll(String(n))`, `new Roll('5')`, `new Roll(7)`) and `evaluate({maximize: true})` /
// minimize checks. A roll built first and evaluated later (`const r = new Roll(...)`, Eldritch Blast / Flurry pre-rolls)
// is not chained and not flagged.
// Used by v14-offline-check.mjs / v14-offline-check-court.mjs and the scripts/ scan in roll-tool.test.mjs.

// From an opening paren at `open`, the index of its closing paren (strings and template literals skipped).
function closeParen(src, open) {
    let depth = 0;
    for (let i = open; i < src.length; i++) {
        const c = src[i];
        if (c === '\'' || c === '"' || c === '`') {
            for (i++; i < src.length && src[i] !== c; i++) if (src[i] === '\\') i++;
            continue;
        }
        if (c === '(') depth++;
        else if (c === ')' && --depth === 0) return i;
    }
    return -1;
}

const FIXED = /^\s*(String\([^]*\)|\d+(\.\d+)?|'[\d\s+\-.]*'|"[\d\s+\-.]*")\s*$/;

/** Every bare roll in `src`: [{formula, evalArgs, line}]. */
export function bareRolls(src) {
    const s = String(src);
    const out = [];
    const re = /new\s+Roll\s*\(/g;
    let m;
    while ((m = re.exec(s))) {
        const open = m.index + m[0].length - 1;
        const close = closeParen(s, open);
        if (close < 0) continue;
        const after = s.slice(close + 1);
        const ev = after.match(/^\s*\.\s*evaluate\s*\(/);
        if (!ev) continue;
        const evOpen = close + 1 + ev[0].length - 1;
        const evClose = closeParen(s, evOpen);
        const formula = s.slice(open + 1, close);
        const evalArgs = evClose > 0 ? s.slice(evOpen + 1, evClose) : '';
        const firstArg = formula.split(/,(?![^()]*\))/)[0];
        if (FIXED.test(firstArg)) continue;
        if (/\b(maximize|minimize)\s*:\s*true\b/.test(evalArgs)) continue;
        out.push({formula: formula.trim(), evalArgs: evalArgs.trim(), line: s.slice(0, m.index).split('\n').length});
    }
    return out;
}
