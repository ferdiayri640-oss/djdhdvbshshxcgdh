try { require('dotenv').config({ override: false }); } catch (_) {}
// ================================================================
//  EMOJI-IDs  ->  HIER EINTRAGEN
//  Nur die ID (die lange Zahl) einsetzen - der ganze <a:name:id>-Tag geht auch. Solange alles 0 ist, nutzt der Bot normale Zeichen.
//  LOADING = Spinner (während der Bot arbeitet)   CHECK = Haken (wenn fertig)
// ================================================================
const EMOJI_LOADING_ID       = '1583528113306997069';
const EMOJI_LOADING_ANIMATED = true;
const EMOJI_CHECK_ID         = '1577056229174542476';
const EMOJI_CHECK_ANIMATED   = true;
const EMOJI_ERROR_ID         = '1583528115244630189';
const EMOJI_ERROR_ANIMATED   = true;
// ================================================================
const parseEmoji = (raw, animated, name) => {
    const s = String(raw == null ? '' : raw).trim();
    const full = /^<(a?):(\w+):(\d+)>$/.exec(s);
    if (full) return `<${full[1]}:${full[2]}:${full[3]}>`;
    const digits = (s.match(/\d+/g) || []).pop();
    return digits ? `<${animated ? 'a' : ''}:${name}:${digits}>` : '';
};
const EMOJI_LOADING = parseEmoji(process.env.EMOJI_LOADING || EMOJI_LOADING_ID, EMOJI_LOADING_ANIMATED, '77503');
const EMOJI_CHECK   = parseEmoji(process.env.EMOJI_CHECK   || EMOJI_CHECK_ID,   EMOJI_CHECK_ANIMATED,   'check');
const EMOJI_ERROR   = parseEmoji(process.env.EMOJI_ERROR   || EMOJI_ERROR_ID,   EMOJI_ERROR_ANIMATED,   '77504');
const emojiOr = (tag, fallback) => (!tag || /^<a?:\w+:0+>$/.test(String(tag)) ? fallback : tag);
const E = {
    loading: emojiOr(EMOJI_LOADING, '◌'),
    check:   emojiOr(EMOJI_CHECK, '✔'),
    error:   emojiOr(EMOJI_ERROR, '✖'),
};

// Custom engine emojis. Engines without an entry stay text-only after CHECK.
const ENGINE_EMOJI = {
    luraph:        '<:77518:1583528107732635738>',
    luraphv143:    '<:77518:1583528107732635738>',
    luraphv146:    '<:77518:1583528107732635738>',
    luraphv147:    '<:77518:1583528107732635738>',
    luraphv148:    '<:77518:1583528107732635738>',
    luraphv149:    '<:77518:1583528107732635738>',
    luraphv15:     '<:77518:1583528107732635738>',
    luraphv151:    '<:77518:1583528107732635738>',
    luraphv152:    '<:77518:1583528107732635738>',
    luraphdumper:  '<:77518:1583528107732635738>',
    luarmor:       '<:77515:1583528109477597264>',
    hercules:      '<:77517:1583528105971290132>',
    ironbrew2:     '<:77522:1583528100099002498>',
    ironbrew3:     '<:77521:1583528102238228571>',
    '77fuscator':  '<:77516:1583528104289370213>',
    xhider:        '<:77520:1583528111327412465>',
};
function engineEmoji(type) {
    if (!type) return '';
    const key = String(type).toLowerCase();
    if (ENGINE_EMOJI[key]) return ENGINE_EMOJI[key];
    if (key.startsWith('luraph')) return ENGINE_EMOJI.luraph;
    return '';
}
function deobSuccessTitle(type) {
    const meta = DEOBFUSCATORS[type];
    const label = (meta && meta.label) || type || 'Script';
    const em = engineEmoji(type);
    return em
        ? `### ${E.check}  ${em} ${label} DEOBFUSCATED!`
        : `### ${E.check}  ${label} DEOBFUSCATED!`;
}
function deobFailTitle(type) {
    const meta = type ? DEOBFUSCATORS[type] : null;
    const label = (meta && meta.label) || (type ? String(type).toUpperCase() : 'DEOB');
    const em = engineEmoji(type);
    return em
        ? `### ${E.error}  ${em} ${label} FAILED!`
        : `### ${E.error}  ${label} FAILED!`;
}


// .env first: DISCORD_TOKEN, CLIENT_ID, GUILD_ID live there (never in the code)
// Point PATH / DOTNET_ROOT at the auto-installed runtimes (./binaries) before anything probes them
require('./setup').applyEnv();

const {
    Client, GatewayIntentBits, Partials, AttachmentBuilder,
    ActionRowBuilder, ButtonBuilder, ButtonStyle,
    StringSelectMenuBuilder, StringSelectMenuOptionBuilder,
    ModalBuilder, TextInputBuilder, TextInputStyle,
    ContainerBuilder, SectionBuilder, TextDisplayBuilder,
    ThumbnailBuilder, SeparatorBuilder, FileBuilder,
    REST, Routes, ChannelType, PermissionFlagsBits,
} = require('discord.js');
const http = require('http');
const fs = require('fs');
const path = require('path');

// ---------------------------------------------------------------- GitHub clone (owner-only)
// Discord bot attachment limit (standard): 25 MiB. Nitro users may upload more
// in some contexts, but bot→DM attachments are capped at 25 MiB by Discord.
const DISCORD_MAX_UPLOAD = 25 * 1024 * 1024;

// ---------------------------------------------------------------- HTTP API (websites / other bots)
// Keys can be set via env API_KEYS=key1,key2 or live via .apikey (owner).
const WEBSITE_API_KEY = process.env.WEBSITE_API_KEY || '';
const API_KEYS_DEFAULT = (process.env.API_KEYS || WEBSITE_API_KEY)
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
const API_MAX_BODY = 8 * 1024 * 1024;
const API_ENGINE_LIST = [
    { id: 'auto', label: 'Auto-detect' },
    { id: 'luraphv147', label: 'Luraph 14.7' },
    { id: 'luraphv148', label: 'Luraph 14.8' },
    { id: 'luraphv149', label: 'Luraph 14.9' },
    { id: 'luraphv146', label: 'Luraph 14.6' },
    { id: 'luraphv143', label: 'Luraph 14.3' },
    { id: 'luraphv15', label: 'Luraph 15.0' },
    { id: 'luraphv151', label: 'Luraph 15.1' },
    { id: 'luraphv152', label: 'Luraph 15.2' },
    { id: 'ironbrew2', label: 'IronBrew 2' },
    { id: 'moonsec', label: 'MoonSec' },
    { id: 'hercules', label: 'Hercules' },
    { id: 'prometheus', label: 'Prometheus' },
    { id: 'luaobfuscator', label: 'LuaObfuscator' },
    { id: '77fuscator', label: '77Fuscator' },
    { id: 'psu', label: 'PSU' },
    { id: 'clyde', label: 'Clyde' },
    { id: 'ironveil', label: 'IronVeil' },
    { id: 'goofyscator', label: 'GoofyScator' },
    { id: 'moonveil', label: 'MoonVeil' },
    { id: 'xhider', label: 'Xhider' },
    { id: 'eatfuscator', label: 'Eatfuscator' },
    { id: 'exfuscator', label: 'Exfuscator' },
    { id: 'luast', label: 'Luast' },
    { id: 'wearedevs', label: 'WeAreDevs' },
    { id: 'azt', label: 'AZT' },
    { id: 'ms25', label: 'MS25' },
    { id: 'fulcrum', label: 'Fulcrum' },
    { id: 'luraphdumper', label: 'Luraph Dumper (fallback)' },
];

const GITHUB_TOKEN = process.env.GITHUB_TOKEN || ''; // configure only in .env

const os = require('os');
const { runProcess } = require('./deobfuscators/proc');
const { detectMoonsec, deobfuscateMoonsec } = require('./deobfuscators/moonsec_deob');
const { detectHercules, deobfuscateHercules } = require('./deobfuscators/hercules_deob');
const { detectIronBrew2, deobfuscateIronBrew2 } = require('./deobfuscators/ironbrew2_deob');
const { detect77fuscator, deobfuscate77fuscator } = require('./deobfuscators/77fuscator_deob');
const { detectClyde, deobfuscateClyde } = require('./deobfuscators/clyde_static_deob');
const { detectIronveil, deobfuscateIronveil } = require('./deobfuscators/ironveil_deob');
const { detectGoofyscator, deobfuscateGoofyscator } = require('./deobfuscators/goofyscator_deob');
const { detectPsu, deobfuscatePsu } = require('./deobfuscators/psu_deob');
const { detectMoonVeil, deobfuscateMoonVeil } = require('./deobfuscators/moonveil_deob');
const { stripComments } = require('./deobfuscators/strip_comments');
// Luraph v15.0 detection is inline below; deobfuscation ALWAYS goes through lphx.py (see deobfuscateLuraphV15Lphx).
// Optional legacy module is not required for v15.0.
try { require('./deobfuscators/luraph_v15_deob'); } catch (_) {}
const { detectLuraphV146, detectLuraphV147, detectLuraphV148, detectLuraphV149, deobfuscateLuraphV14 } = require('./deobfuscators/luraph_v14_deob');
const { detectLuraphV143, deobfuscateLuraphV143 } = require('./deobfuscators/luraph_v143_deob');
const { detectLuraphV151, deobfuscateLuraphV151 } = require('./deobfuscators/luraph_v151_deob');
const { detectObfuscator, dp, dl } = require('./detector');
const configHub = require('./systems/config_hub');

const { fetchUrl, extractFromCodeBlock } = require('./fetcher');
const { detectLoader } = require('./loader');
const envlogger = require('./envlogger/envlogger');
const condumper = require('./envlogger/condumper');
let handleRename = null;
try { ({ handleRename } = require('./rename_cmd')); } catch (_) {}
const OBLIVION_DUMPER_PATH = path.join(__dirname, 'tools', 'dumper', 'oblivion_dumper.lua');
const ENVLOG_MAX_BYTES = 10 * 1024 * 1024;
const luraph = require('./envlogger/luraph');
const { runSendSamples } = require('./samples');
const {
    asu, gg, fence, inlineSafe,
    crl, cwq, cbc,
    ATTACHMENT_HOSTS, db, ss,
} = require('./security');

// ---------------------------------------------------------------- AUTO-BEAUTIFY + CLEAN
let _luafmt = null, _luafmtTried = false;
function getLuafmt() {
    if (_luafmtTried) return _luafmt;
    _luafmtTried = true;
    try { _luafmt = require('lua-format'); } catch (_) { _luafmt = null; }
    return _luafmt;
}
function beautifyLua(code, opts = {}) {
    if (!code || typeof code !== 'string' || code.length < 20) return code;
    const luafmt = getLuafmt();
    if (!luafmt) return code;
    try {
        // NEVER use lua-format RenameVariables on deob output — it rewrites
        // readable names into L_1_ / L_2_ style. Only format indentation.
        const out = luafmt.Beautify(code, {
            RenameVariables: false,
            RenameGlobals: false,
            SolveMath: false,
            NoColumnLimit: true,
        });
        return out && out.trim() ? out : code;
    } catch (_) { return code; }
}
let _luaparse = null, _luaparseTried = false;
function isValidLua(code) {
    if (!_luaparseTried) {
        _luaparseTried = true;
        try { _luaparse = require('luaparse'); } catch (_) { _luaparse = null; }
    }
    if (!_luaparse) return true;
    try { _luaparse.parse(code, { luaVersion: '5.3' }); return true; }
    catch (_) { return false; }
}

// Final polish: consistent blank lines, strip leftover noise, make it look like real source
function polishLua(code) {
    if (!code || typeof code !== 'string') return code;
    let s = code;

    // strip leftover header noise from the engine
    s = s.replace(/^--\s*deobfuscated by[^\n]*\n+/i, '');

    // remove residual opaque arithmetic left as pure statements
    s = s.replace(/^[ \t]*bit32\.\w+\s*\([^)]*\)\s*$/gim, '');
    s = s.replace(/^[ \t]*\w+\s*[+\-*\/%]=\s*\w+\s*$/gim, (line) => {
        // keep real assignments like x += 1, drop pure noise with huge constants
        return /\d{6,}/.test(line) ? '' : line;
    });

    // normalize: blank line before every top-level local function / function
    s = s.replace(/\n{2,}((?:local\s+)?function\s+)/g, '\n\n$1');
    s = s.replace(/([^\n])\n((?:local\s+)?function\s+)/g, '$1\n\n$2');

    // blank line after every top-level end that closes a function
    s = s.replace(/^end\s*$/gm, (m, off, whole) => {
        // only if next non-empty line starts a new statement at column 0
        return m;
    });

    // collapse 3+ blank lines → 2
    s = s.replace(/\n{3,}/g, '\n\n');
    // trim trailing whitespace per line
    s = s.replace(/[ \t]+$/gm, '');
    // ensure single trailing newline, no leading blank lines
    s = s.replace(/^\n+/, '').replace(/\n*$/, '\n');

    // if file is non-empty, prepend a clean one-line header
    if (s.trim()) {
        s = `-- ${BRAND_LINES.deob()}\n\n` + s;
    }
    return s;
}

// Aggressive cleanup of typical incomplete Luraph / VM deobfuscation garbage.
// Line-based block walker – never throws, falls back to original on any issue.
function cleanDevirtGarbage(code) {
    if (!code || typeof code !== 'string') return code;

    const lines = code.replace(/\r\n/g, '\n').split('\n');
    const out = [];
    let i = 0;

    // returns index of matching end (same depth), or -1
    function findMatchingEnd(startIdx) {
        let depth = 0;
        for (let j = startIdx; j < lines.length; j++) {
            const t = lines[j].trim();
            // openers
            if (/^(?:if|for|while|repeat|function|do)\b/.test(t) || /\bfunction\s*\(/.test(t)) {
                // "if ... then" / "for ... do" / "while ... do" / "function ... end"
                if (/\bthen\s*$/.test(t) || /\bdo\s*$/.test(t) || /^function\b/.test(t) || /\bfunction\s*\(/.test(t) || /^repeat\b/.test(t) || /^do\s*$/.test(t)) {
                    depth++;
                }
            }
            // single-line if ... then ... end
            if (/^if\b/.test(t) && /\bend\s*$/.test(t)) {
                if (j === startIdx) return j;
                continue;
            }
            if (/^end\b/.test(t) || /^until\b/.test(t)) {
                depth--;
                if (depth === 0) return j;
            }
        }
        return -1;
    }

    while (i < lines.length) {
        const raw = lines[i];
        const t = raw.trim();

        // drop residual devirt error stubs
        if (/^error\s*\(\s*["']devirt:/.test(t)) {
            i++;
            continue;
        }

        // drop pure dead if-nil / if-not-nil blocks (whole block)
        if (/^if\s+nil\s+then\s*$/.test(t) || /^if\s+not\s+nil\s+then\s*$/.test(t)) {
            const endIdx = findMatchingEnd(i);
            if (endIdx >= 0) {
                i = endIdx + 1;
                continue;
            }
        }
        // single-line dead if
        if (/^if\s+(?:not\s+)?nil\s+then\b/.test(t) && /\bend\s*$/.test(t)) {
            i++;
            continue;
        }

        // drop repeat ... until nil == <number>
        if (/^repeat\s*$/.test(t)) {
            const endIdx = findMatchingEnd(i);
            if (endIdx >= 0 && /until\s+nil\s*==\s*\d+/.test(lines[endIdx].trim())) {
                i = endIdx + 1;
                continue;
            }
        }

        // drop no-op bit32.bxor(nil, ...) statements
        if (/^bit32\.bxor\s*\(\s*nil\s*,/.test(t) || /^bit32\.bxor\s*\([^,]+,\s*nil\s*\)\s*$/.test(t)) {
            i++;
            continue;
        }
        // standalone bit32.bxor(...) that is not assigned (pure noise)
        if (/^bit32\.bxor\s*\([^)]+\)\s*$/.test(t)) {
            i++;
            continue;
        }

        // drop "local x = nil" and bare "local a, b, c"
        if (/^local\s+\w+\s*=\s*nil\s*$/.test(t) || /^local\s+\w+(?:\s*,\s*\w+)+\s*$/.test(t)) {
            i++;
            continue;
        }

        // drop empty do/end
        if (/^do\s*$/.test(t) && i + 1 < lines.length && /^end\s*$/.test(lines[i + 1].trim())) {
            i += 2;
            continue;
        }

        // Luraph partial-recovery noise: ;(nil)[N] = ...  and  ;(nil).n = ...
        if (/^;?\s*\(nil\)\s*[.\[]/.test(t)) {
            i++;
            continue;
        }
        // table.move(nil, ...) / table.unpack(nil, ...) residual stack dumps
        if (/^table\.(?:move|unpack)\s*\(\s*nil\b/.test(t)) {
            i++;
            continue;
        }
        // massive multi-assign from table.unpack(nil, ...) – whole line is garbage
        if (/table\.unpack\s*\(\s*nil\b/.test(t) && t.includes('=')) {
            i++;
            continue;
        }
        // upvN(magic_number, ...) opaque calls that do nothing useful in recovered output
        if (/^upv\d+\s*\(\s*\d{6,}/.test(t)) {
            i++;
            continue;
        }
        // upvN = magic / upvN = "fmt" noise
        if (/^upv\d+\s*=\s*(?:\d{6,}|["'][^"']*["'])\s*$/.test(t)) {
            i++;
            continue;
        }
        // while true do ... with only opaque / trivial body → drop whole loop
        if (/^while\s+true\s+do\s*$/.test(t) || /^while\s+bit32\./.test(t)) {
            const endIdx = findMatchingEnd(i);
            if (endIdx > i) {
                let pureNoise = true;
                for (let j = i + 1; j < endIdx; j++) {
                    const tj = lines[j].trim();
                    if (!tj) continue;
                    if (/^upv\d+\s*(?:=\s*|\(|\[)/.test(tj)) continue;
                    if (/^bit32\./.test(tj)) continue;
                    if (/^end\b/.test(tj)) continue;
                    if (/^break\b/.test(tj)) continue;
                    // trivial flag = flag == N
                    if (/^\w+\s*=\s*\w+\s*==\s*\d+\s*$/.test(tj)) continue;
                    pureNoise = false;
                    break;
                }
                if (pureNoise) {
                    i = endIdx + 1;
                    continue;
                }
            }
        }

        // table.pack(bit32....) chains used only for opaque math – drop line
        if (/^local\s+\w+\s*=\s*table\.pack\s*\(\s*bit32\./.test(t)) {
            i++;
            continue;
        }
        // pure opaque compare: if v + HUGE ~= HUGE then  (keep block, but we'll clean inside)

        out.push(raw);
        i++;
    }

    // second pass: remove now-empty if/then/end and empty functions + leftover noise lines
    let s = out.join('\n');
    // residual (nil) / table.move(nil) that survived as multi-line
    s = s.replace(/^[ \t]*;?\s*\(nil\)\s*[.\[][^\n]*$/gim, '');
    s = s.replace(/^[ \t]*table\.(?:move|unpack)\s*\(\s*nil\b[^\n]*$/gim, '');
    s = s.replace(/^[ \t]*[^\n=]*=\s*[^\n]*table\.unpack\s*\(\s*nil\b[^\n]*$/gim, '');
    for (let pass = 0; pass < 6; pass++) {
        const before = s;
        s = s.replace(/^[ \t]*if\s+.+\s+then\s*\n[ \t]*end\s*$/gim, '');
        s = s.replace(/(\n[ \t]*)if\s+.+\s+then\s*\n[ \t]*end(?=\s*(?:\n|$))/g, '$1');
        s = s.replace(/^[ \t]*do\s*\n[ \t]*end\s*$/gim, '');
        // empty function bodies left after stripping
        s = s.replace(/^[ \t]*(?:local\s+)?function\s+[\w.:]+\s*\([^)]*\)\s*\n[ \t]*end\s*$/gim, '');
        s = s.replace(/(\n[ \t]*)(?:local\s+)?function\s+[\w.:]+\s*\([^)]*\)\s*\n[ \t]*end(?=\s*(?:\n|$))/g, '$1');
        // while true do \n end
        s = s.replace(/^[ \t]*while\s+true\s+do\s*\n[ \t]*end\s*$/gim, '');
        s = s.replace(/(\n[ \t]*)while\s+true\s+do\s*\n[ \t]*end(?=\s*(?:\n|$))/g, '$1');
        if (s === before) break;
    }

    s = s.replace(/[ \t]+$/gm, '');
    s = s.replace(/\n{3,}/g, '\n\n');
    s = s.replace(/^\n+/, '').replace(/\n+$/, '\n');

    // strip pure trailing orphan "end" / incomplete while at EOF
    {
        const ls = s.replace(/\n+$/, '').split('\n');
        while (ls.length) {
            const last = ls[ls.length - 1].trim();
            if (last === '' || /^end\s*$/.test(last)) {
                if (last === '') { ls.pop(); continue; }
                const body = ls.slice(0, -1).join('\n');
                if (!body.trim()) break;
                ls.pop();
                continue;
            }
            // incomplete trailing while true do / while bit32... without end
            if (/^while\s+/.test(last) || /^\w+\s*=\s*\w+\s*==\s*\d+\s*$/.test(last) || /^upv\d+\[/.test(last)) {
                ls.pop();
                continue;
            }
            break;
        }
        s = ls.join('\n') + '\n';
    }
    return s;
}


// Oblivion: always-on semantic renamer — no L_ / v12 / fn3 leftovers
function semanticRenameL(code) {
    if (!code || typeof code !== 'string') return code;
    // Run even if only v12/fn3 present (not only L_)
    if (!/\bL_\d+_/.test(code) && !/\b(?:v|fn|upv|n|t|r)\d+\b/.test(code) && !/\barg\d+\b/.test(code)) {
        return code;
    }

    const RESERVED = new Set([
        'and','break','do','else','elseif','end','false','for','function','goto','if','in','local',
        'nil','not','or','repeat','return','then','true','until','while','game','workspace','script',
        'shared','plugin','Enum','typeof','type','pairs','ipairs','next','select','unpack','pack',
        'pcall','xpcall','error','assert','print','warn','tonumber','tostring','setmetatable',
        'getmetatable','rawget','rawset','rawequal','require','tick','time','wait','spawn','delay',
        'task','coroutine','string','table','math','bit32','buffer','utf8','os','debug','vector',
        'Vector3','Vector2','CFrame','Color3','UDim','UDim2','Instance','TweenInfo','Random',
        'getfenv','setfenv','loadstring','newproxy','self','continue'
    ]);
    const used = new Set(RESERVED);
    // seed from code with strings/comments stripped so "Players" in GetService("Players") does not block name Players
    const seedSrc = code
        .replace(/\[(=*)\[[\s\S]*?\]\1\]/g, '')
        .replace(/--[^\n]*/g, '')
        .replace(/'(?:\\.|[^'\\])*'/g, "''")
        .replace(/"(?:\\.|[^"\\])*"/g, '""');
    for (const m of seedSrc.matchAll(/\b([A-Za-z_][A-Za-z0-9_]*)\b/g)) {
        const id = m[1];
        if (!/^(L_\d+_(?:arg\d+|forvar\d+)?|L_\d+_|v\d+|fn\d*|upv\d*|arg\d+|n\d+|t\d+|r\d+)$/.test(id)) {
            used.add(id);
        }
    }
    const counters = Object.create(null);
    const uniq = (base) => {
        let b = String(base || 'value').replace(/[^A-Za-z0-9_]/g, '') || 'value';
        if (/^\d/.test(b)) b = 'n' + b;
        if (!used.has(b) && !RESERVED.has(b)) { used.add(b); return b; }
        let n = (counters[b] = (counters[b] || 1) + 1);
        let name = b + n;
        while (used.has(name) || RESERVED.has(name)) { n++; name = b + n; }
        counters[b] = n;
        used.add(name);
        return name;
    };

    const POOL = [
        'value','item','result','data','entry','node','child','parent','handle','target','source',
        'payload','response','request','config','option','setting','state','flag','count','index',
        'offset','length','token','chunk','piece','block','row','cell','slot','player','character',
        'humanoid','rootPart','model','part','tool','remote','event','folder','gui','frame','button',
        'label','input','window','section','tab','toggle','slider','dropdown','paragraph','connection',
        'callback','handler','listener','signal','bind','module','library','service','instance',
        'object','method','tween','animation','sequence','path','route','link','ref','cache','store',
        'list','dict','map','array','record','pair','color','image','icon','text','title','body',
        'header','footer','msg','info','first','second','third','last','current','temp'
    ];
    let poolI = 0;
    const nextPool = () => {
        if (poolI < POOL.length) return uniq(POOL[poolI++]);
        poolI++;
        return uniq('var' + poolI);
    };

    const rules = [
        [/CreateWindow/, 'Window'],
        [/:Section\(|\.Section\(/, 'Section'],
        [/:Tab\(|\.Tab\(/, 'Tab'],
        [/:Dropdown\(/, 'Dropdown'],
        [/:Button\(/, 'Button'],
        [/:Toggle\(/, 'Toggle'],
        [/:Input\(/, 'Input'],
        [/:Paragraph\(/, 'Paragraph'],
        [/:Slider\(/, 'Slider'],
        [/:Keybind\(/, 'Keybind'],
        [/HttpGet/, 'httpBody'],
        [/HttpPost/, 'httpPost'],
        [/loadstring/, 'loadedChunk'],
        [/WaitForChild\(["']Fsys["']\)/, 'Fsys'],
        [/\.load\(["']ClientData["']\)/, 'ClientData'],
        [/\.load\(["']RouterClient["']\)/, 'RouterClient'],
        [/\.load\(["']OfferPane["']\)/, 'OfferPane'],
        [/\.load\(["']InventoryDB["']\)/, 'InventoryDB'],
        [/FindFirstChild\(["']TradeApp["']\)/, 'TradeApp'],
        [/GetPropertyChangedSignal/, 'propSignal'],
        [/GetService\(["']Players["']\)/, 'Players'],
        [/GetService\(["']RunService["']\)/, 'RunService'],
        [/GetService\(["']HttpService["']\)/, 'HttpService'],
        [/GetService\(["']ReplicatedStorage["']\)/, 'ReplicatedStorage'],
        [/GetService\(["']TweenService["']\)/, 'TweenService'],
        [/Instance\.new\(["']TextLabel["']\)/, 'TextLabel'],
        [/Instance\.new\(["']ScreenGui["']\)/, 'ScreenGui'],
        [/Instance\.new\(["']Frame["']\)/, 'Frame'],
        [/Instance\.new\(["']TextButton["']\)/, 'TextButton'],
        [/Instance\.new\(["']RemoteEvent["']\)/, 'RemoteEvent'],
        [/Instance\.new\(["']Folder["']\)/, 'Folder'],
        [/TradeAPI\/SendTradeRequest/, 'sendTrade'],
        [/DataAPI\/DataChanged/, 'dataChanged'],
        [/pet_char_wrappers/, 'petWrappers'],
        [/JSONDecode/, 'jsonData'],
        [/JSONEncode/, 'jsonEncoded'],
        [/FireServer/, 'fireRemote'],
        [/InvokeServer/, 'invokeRemote'],
        [/LocalPlayer/, 'localPlayer'],
        [/\.Character\b/, 'character'],
        [/\.Humanoid\b/, 'humanoid'],
        [/WaitForChild/, 'child'],
        [/FindFirstChild/, 'found'],
        [/task\.spawn/, 'spawnTask'],
        [/task\.wait/, 'waitTime'],
        [/require\s*\(/, 'mod'],
        [/Color3\.fromRGB|Color3\.new/, 'color'],
        [/UDim2/, 'sizeOffset'],
        [/Vector3|Vector2/, 'vector'],
        [/TweenInfo/, 'tweenInfo'],
        [/:Connect\s*\(/, 'connection'],
        [/Heartbeat|RenderStepped/, 'heartbeat'],
    ];

    const map = Object.create(null);

    // 1) local L_1_ = <rhs> hints
    for (const line of code.split('\n')) {
        const m = /^\s*local\s+(L_\d+_)\s*=\s*(.+)$/.exec(line);
        if (!m || map[m[1]]) continue;
        for (const [re, name] of rules) {
            if (re.test(m[2])) { map[m[1]] = uniq(name); break; }
        }
    }

    // 2) args / forvars
    for (const m of code.matchAll(/\b(L_\d+_arg(\d+))\b/g)) {
        if (!map[m[1]]) map[m[1]] = uniq('arg' + m[2]);
    }
    for (const m of code.matchAll(/\b(L_\d+_forvar(\d+))\b/g)) {
        if (!map[m[1]]) map[m[1]] = uniq(m[2] === '0' ? 'i' : ('iter' + m[2]));
    }

    // 3) remaining L_ / vN / fnN / …
    const junkRe = /\b(L_\d+_|L_\d+_(?:arg\d+|forvar\d+)|v\d+|fn\d*|upv\d*|arg\d+|n\d+|t\d+|r\d+)\b/g;
    for (const m of code.matchAll(junkRe)) {
        if (!map[m[1]]) map[m[1]] = nextPool();
    }

    const keys = Object.keys(map).sort((a, b) => b.length - a.length);
    let out = code;
    for (const k of keys) {
        const re = new RegExp('\\b' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'g');
        out = out.replace(re, map[k]);
    }
    return out;
}


function postProcessLua(code, opts = {}) {
    if (!code || typeof code !== 'string') return code;

    // 1) strip Luraph / VM garbage first
    let cleaned = cleanDevirtGarbage(code);

    // 1b) ALWAYS kill L_ / vN / fnN (before format — format must not rename)
    cleaned = semanticRenameL(cleaned);
    // second pass catches anything the first pass introduced as still-junk
    cleaned = semanticRenameL(cleaned);

    // 2) format only (RenameVariables forced OFF)
    const fmtOpts = Object.assign({}, opts, { RenameVariables: false });
    let beautified = beautifyLua(cleaned, fmtOpts);
    if (beautified === cleaned && cleaned !== code) {
        const alt = beautifyLua(code, fmtOpts);
        if (alt !== code) beautified = alt;
    }

    // 3) rename AFTER format too (in case format left junk) + polish
    beautified = semanticRenameL(beautified);
    return polishLua(beautified);
}

const client = new Client({
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent, GatewayIntentBits.GuildVoiceStates, GatewayIntentBits.GuildMembers, GatewayIntentBits.DirectMessages],
    partials: [Partials.Message, Partials.Channel, Partials.Attachment, Partials.GuildMember, Partials.User],

    allowedMentions: { parse: [], repliedUser: false },
});

const V2_FLAGS = { flags: 32768 };

function v2Payload(payload) {
    return { ...payload, ...V2_FLAGS };
}
// oblivion look: one accent colour per state, plain unicode glyphs (no custom emojis, no image)
const THEME = { info: 0x6d5dfc, load: 0xf5a524, ok: 0x2dd4a0, err: 0xf43f5e };

// ---------------------------------------------------------------- brand
const BRAND = 'oblivion';
const BRAND_INVITE = 'gg/obliviondbf';
const HOME_INVITE_URL = 'https://discord.gg/obliviondbf';
/** Boosts required on HOME server for auto-premium. Discord API only exposes boosting yes/no; we treat active boosting as meeting the gate (target: 2). */
const HOME_BOOSTS_REQUIRED = 2;

const BRAND_LINES = {
    dump: 'Dumpt by gg/obliviondbf',
    envlog: 'env loggt by gg/obliviondbf',
    fetch: 'Fetched by gg/obliviondbf',
    rename: 'Renamed by gg/obliviondbf',
    deob: (engine) => `Deobfuscated by gg/obliviondbf${engine ? ` (${engine})` : ''}`,
};

function previewBlock(text, lines = 5) {
    const all = String(text == null ? '' : text).replace(/\r/g, '').split('\n');
    const head = all.slice(0, lines).map(l => (l.length > 80 ? l.slice(0, 80) + '…' : l));
    const more = all.length - head.length;
    let body = head.join('\n');
    if (more > 0) body += `\n... and ${more} more!`;
    return fence(body, 'lua');
}

function footerLine(verb, ms) {
    return ms != null
        ? `-# ${verb} in ${(ms / 1000).toFixed(4)}s at ${BRAND_INVITE}`
        : `-# ${BRAND_INVITE}`;
}

function hostOf(url) {
    try { return new URL(String(url)).hostname.replace(/^www\./, '') || 'the link'; } catch (_) { return 'the link'; }
}

// one message, edited in place: spinner while working, check mark when done
function buildStepsCard(title, text, steps, active, elapsedMs) {
    const container = new ContainerBuilder().setAccentColor(THEME.load);
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(`### ${E.loading}  ${title}\n${text}`));
    container.addSeparatorComponents(new SeparatorBuilder());
    const lines = steps.map((s, i) => (i < active ? `${E.check} ${s}` : i === active ? `${E.loading} **${s}**` : `▫ ${s}`));
    if (elapsedMs != null) lines.push(`-# ${(elapsedMs / 1000).toFixed(1)}s elapsed`);
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(lines.join('\n')));
    return { components: [container] };
}
const ANALYZE_STEPS = ['Reading sample', 'Detecting obfuscator', 'Preparing choices'];
function buildAnalyzingMessage(step, ms) {
    return buildStepsCard('Analyzing sample', 'Working on your sample.', ANALYZE_STEPS, step, ms);
}

// ---------------------------------------------------------------- owner + premium (persisted in a json file)
const STATE_FILE = process.env.STATE_FILE || path.join(__dirname, 'data', 'oblivion_state.json');
let STATE = {
    ownerId: null, premiumRoles: {}, premiumUsers: [], premiumRoleIds: [], everyone: false,
    modRoles: {}, adminRoles: {}, warnRoles: {}, modUsers: [], adminUsers: [],
    warns: {}, tickets: {}, luraph: {}, usage: { date: '', count: 0 }, maintenance: false,
    voice: null,
    obfWeekly: {},
    voices: {},
    homeGuildId: null,
    deobChannels: {},
    boostPremium: {},
    logChannelId: null,
    ownerstats: null,
    welcomers: {},
    daily: null,
    giveaways: {},
    // ---- website / API control ----
    apiKeys: [],
    apiKeyStatus: {},
    apiAudit: [],
    apiKeyUsage: {},
    apiAlerts: [],
    apiDisabledEngines: [], // engine ids disabled for external API keys
    freeLuraph: false,      // website Free Luraph tab (default OFF — premium only when false)
    webBans: [],            // discord user ids banned from website
    webStats: {
        visits: 0,
        logins: 0,
        deobOk: 0,
        deobErr: 0,
        engines: {},
        lastVisit: null,
    },
};
function loadState() {
    try { STATE = { ...STATE, ...JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) }; } catch (_) {}
    const now = Date.now();
    for (const k of Object.keys(STATE.luraph || {})) if (STATE.luraph[k] <= now) delete STATE.luraph[k];
}
function saveState() {
    try {
        fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
        const tmp = STATE_FILE + '.tmp';
        fs.writeFileSync(tmp, JSON.stringify(STATE, null, 2));
        fs.renameSync(tmp, STATE_FILE);
    } catch (e) { console.error('[state] save failed:', e && e.message); }
}
loadState();

// Hardcoded co-owners: same power as primary owner (all commands / gates)
const EXTRA_OWNER_IDS = new Set([
    '1542710551434756273',
]);
const isOwner = (id) => {
    if (!id) return false;
    const sid = String(id);
    if (STATE.ownerId && String(STATE.ownerId) === sid) return true;
    if (EXTRA_OWNER_IDS.has(sid)) return true;
    if (Array.isArray(STATE.ownerIds) && STATE.ownerIds.map(String).includes(sid)) return true;
    return false;
};
const isPremiumEngine = (type) => /^luraph/.test(String(type)); // every Luraph version is paid
function memberRoleIds(member) {
    if (!member || !member.roles) return [];
    if (Array.isArray(member.roles)) return member.roles;
    if (member.roles.cache) return [...member.roles.cache.keys()];
    return [];
}
// PREMIUM_ROLE_ID in .env: one or more role ids (comma separated) that count as premium
const PREMIUM_ENV_ROLES = String(process.env.PREMIUM_ROLE_ID || '').split(',').map(x => x.trim()).filter(Boolean);
function isPremium(userId, member, guildId) {
    if (isOwner(userId) || STATE.everyone) return true;
    if (STATE.premiumUsers.includes(userId)) return true;
    const roles = memberRoleIds(member);
    const defaultRole = STATE.premiumRoles[guildId];
    if (defaultRole && roles.includes(defaultRole)) return true;
    return roles.some(r => STATE.premiumRoleIds.includes(r) || PREMIUM_ENV_ROLES.includes(r));
}

// premium check for DMs: there is no member object in a DM, so look the user up in every server the bot
// shares with them and run the normal role-id check there (cached 60s so removing the role takes effect fast)
const _dmPremCache = new Map();
async function hasDmPremium(userId) {
    if (isOwner(userId) || STATE.everyone || STATE.premiumUsers.includes(userId)) return true;
    const hit = _dmPremCache.get(userId);
    if (hit && hit.until > Date.now()) return hit.ok;
    let ok = false;
    for (const guild of client.guilds.cache.values()) {
        let member = guild.members.cache.get(userId);
        if (!member) member = await guild.members.fetch(userId).catch(() => null);
        if (member && isPremium(userId, member, guild.id)) { ok = true; break; }
    }
    _dmPremCache.set(userId, { ok, until: Date.now() + 60000 });
    return ok;
}

function parseTargets(guild, rest) {
    const out = { users: [], roles: [], everyone: false, unknown: [] };
    for (const tok of String(rest || '').split(/\s+/).filter(Boolean)) {
        let m;
        if (/^@?everyone$/i.test(tok)) out.everyone = true;
        else if ((m = /^<@&(\d{15,25})>$/.exec(tok))) out.roles.push(m[1]);
        else if ((m = /^<@!?(\d{15,25})>$/.exec(tok))) out.users.push(m[1]);
        else if (/^\d{15,25}$/.test(tok)) (guild.roles.cache.has(tok) ? out.roles : out.users).push(tok);
        else out.unknown.push(tok);
    }
    return out;
}

// ---------------------------------------------------------------- levels: owner(3) > admin(2) > mod(1) > member(0)
function isAdmin(userId, member, guildId) {
    if (isOwner(userId)) return true;
    if (STATE.adminUsers.includes(userId)) return true;
    const rid = STATE.adminRoles[guildId];
    return !!rid && memberRoleIds(member).includes(rid);
}
function isMod(userId, member, guildId) {
    if (isAdmin(userId, member, guildId)) return true;
    if (STATE.modUsers.includes(userId)) return true;
    const rid = STATE.modRoles[guildId];
    return !!rid && memberRoleIds(member).includes(rid);
}
function levelOf(userId, member, guildId) {
    return isOwner(userId) ? 3 : isAdmin(userId, member, guildId) ? 2 : isMod(userId, member, guildId) ? 1 : 0;
}

// ---------------------------------------------------------------- timed Luraph access (.giveluraph)
function luraphExpiry(userId, member) {
    if (isOwner(userId)) return Infinity;
    const now = Date.now();
    let best = 0;
    const L = STATE.luraph || {};
    const consider = (k) => { if (L[k] && L[k] > now && L[k] > best) best = L[k]; };
    consider('everyone');
    consider(`u:${userId}`);
    for (const r of memberRoleIds(member)) consider(`r:${r}`);
    return best;
}
const hasLuraph = (userId, member) => {
    if (luraphExpiry(userId, member) > 0) return true;
    // Permanent premium role from .config unlocks all Luraph engines
    try {
        const gid = member && member.guild && member.guild.id;
        if (gid && configHub.hasConfigPremium(userId, member, gid)) return true;
        if (gid && isPremium(userId, member, gid)) return true;
    } catch (_) {}
    return false;
};

configHub.init({
    isOwner,
    isAdmin,
    memberRoleIds,
    STATE,
    saveState,
    THEME: typeof THEME !== 'undefined' ? THEME : { info: 0x5865F2, ok: 0x57F287, err: 0xED4245 },
    E: typeof E !== 'undefined' ? E : {},
    v2Payload,
    BRAND: typeof BRAND !== 'undefined' ? BRAND : 'Oblivion',
});

// ---------------------------------------------------------------- usage counter (commands used today)
let _usageTimer = null;
function touchUsage() {
    const today = new Date().toISOString().slice(0, 10);
    if (STATE.usage.date !== today) STATE.usage = { date: today, count: 0 };
    STATE.usage.count++;
    if (!_usageTimer) _usageTimer = setTimeout(() => { _usageTimer = null; saveState(); }, 5000);
}
function usageToday() {
    const today = new Date().toISOString().slice(0, 10);
    return STATE.usage.date === today ? STATE.usage.count : 0;
}

// ---------------------------------------------------------------- small parsers
function parseDuration(tok) {
    const m = /^(\d+(?:\.\d+)?)\s*(s|sec|secs|m|min|mins|h|hr|hrs|d|day|days|w)?$/i.exec(String(tok || '').trim());
    if (!m) return null;
    const u = (m[2] || 's').toLowerCase();
    const mult = u.startsWith('s') ? 1 : u.startsWith('m') ? 60 : u.startsWith('h') ? 3600 : u.startsWith('d') ? 86400 : 604800;
    const ms = Math.round(parseFloat(m[1]) * mult * 1000);
    return ms > 0 ? ms : null;
}
function formatDuration(ms) {
    let t = Math.floor(ms / 1000);
    const d = Math.floor(t / 86400); t %= 86400;
    const h = Math.floor(t / 3600); t %= 3600;
    const mi = Math.floor(t / 60); const se = t % 60;
    return [d && `${d}d`, h && `${h}h`, mi && `${mi}m`, se && `${se}s`].filter(Boolean).join(' ') || '0s';
}
const userIdOf = (tok) => {
    const m = /^<@!?(\d{15,25})>$/.exec(String(tok || '')) || /^(\d{15,25})$/.exec(String(tok || ''));
    return m ? m[1] : null;
};
async function setMemberRole(guild, uid, rid, give) {
    if (!rid || !guild.roles.cache.has(rid)) return '';
    try {
        const mem = await guild.members.fetch(uid);
        if (give) await mem.roles.add(rid, `${BRAND}`); else await mem.roles.remove(rid, `${BRAND}`);
        return '';
    } catch (e) { return ` (could not change the role: ${inlineSafe(e && e.message, 80)})`; }
}

// ---------------------------------------------------------------- maintenance mode
const MAINT_TEXT = 'Right now under maintenance, please try again later when it is disabled.';
function buildMaintenanceNotice() {
    const c = new ContainerBuilder().setAccentColor(THEME.load);
    c.addTextDisplayComponents(new TextDisplayBuilder().setContent(`### 🛠  Maintenance\n${MAINT_TEXT}`));
    return c;
}
function buildMaintenanceCard() {
    const on = !!STATE.maintenance;
    const c = new ContainerBuilder().setAccentColor(on ? THEME.load : THEME.ok);
    c.addTextDisplayComponents(new TextDisplayBuilder().setContent(
        `### ${on ? '🛠' : E.check}  Maintenance mode\n**Status:** ${on ? 'ON - the bot only answers the owner' : 'OFF - the bot answers everyone'}`));
    c.addActionRowComponents(new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('maint:on').setLabel('On').setStyle(ButtonStyle.Danger).setDisabled(on),
        new ButtonBuilder().setCustomId('maint:off').setLabel('Off').setStyle(ButtonStyle.Success).setDisabled(!on)));
    return c;
}
function applyPresence() {
    try {
        if (STATE.maintenance) client.user.setPresence({ status: 'dnd', activities: [{ name: 'maintenance', type: 3 }] });
        else client.user.setPresence({ status: 'online', activities: [{ name: '.help | oblivion', type: 3 }] });
    } catch (_) {}
}

// ---------------------------------------------------------------- 24/7 voice channel (.setvoice)
// The bot joins the saved voice channel on every start, so a glance at the channel shows if it is up or crashed.
let voiceConn = null; // legacy
const voiceConns = new Map(); // guildId -> VoiceConnection

let voiceRetryTimer = null;
let voiceRetryCount = 0;
function scheduleVoiceRejoin() {
    if (voiceRetryTimer || !STATE.voice) return;
    const delay = Math.min(10000 * 2 ** Math.min(voiceRetryCount, 3), 60000); // 10s, 20s, 40s, then every 60s
    voiceRetryCount++;
    voiceRetryTimer = setTimeout(() => {
        voiceRetryTimer = null;
        joinSavedVoice().catch((e) => console.error('[voice] rejoin failed:', e && e.message));
    }, delay);
}
function leaveVoice(guildId) {
    if (voiceRetryTimer) { clearTimeout(voiceRetryTimer); voiceRetryTimer = null; }
    if (guildId) {
        const conn = voiceConns.get(guildId) || (voiceConn && STATE.voice && STATE.voice.guildId === guildId ? voiceConn : null);
        voiceConns.delete(guildId);
        if (voiceConn && STATE.voice && STATE.voice.guildId === guildId) voiceConn = null;
        if (conn) { try { conn.destroy(); } catch (_) {} }
        return;
    }
    for (const [gid, conn] of [...voiceConns.entries()]) {
        voiceConns.delete(gid);
        try { conn.destroy(); } catch (_) {}
    }
    if (voiceConn) { try { voiceConn.destroy(); } catch (_) {} }
    voiceConn = null;
}
async function joinSavedVoice(forGuildId) {
    // Migrate legacy single voice into voices map
    if (STATE.voice && STATE.voice.guildId && STATE.voice.channelId) {
        if (!STATE.voices) STATE.voices = {};
        if (!STATE.voices[STATE.voice.guildId]) {
            STATE.voices[STATE.voice.guildId] = STATE.voice.channelId;
            saveState();
        }
    }
    let lib;
    try { lib = require('@discordjs/voice'); } catch (_) {
        console.warn('[voice] @discordjs/voice is not installed - run: npm i @discordjs/voice');
        return { ok: false, error: 'The package `@discordjs/voice` is not installed. Run `npm i @discordjs/voice` and restart the bot.' };
    }
    const entries = Object.entries(STATE.voices || {});
    if (forGuildId) {
        const chId = STATE.voices && STATE.voices[forGuildId];
        if (!chId) return { ok: false, error: 'No voice channel is set for this server.' };
        return await joinOneVoice(lib, forGuildId, chId);
    }
    if (!entries.length) return { ok: false, error: 'No voice channel is set.' };
    let last = { ok: false, error: 'No voice channel is set.' };
    for (const [gid, chId] of entries) {
        last = await joinOneVoice(lib, gid, chId);
    }
    return last;
}

async function joinOneVoice(lib, guildId, channelId) {
    const guild = client.guilds.cache.get(guildId) || await client.guilds.fetch(guildId).catch(() => null);
    if (!guild) { scheduleVoiceRejoin(); return { ok: false, error: 'The bot cannot see that server right now.' }; }
    const ch = guild.channels.cache.get(channelId) || await guild.channels.fetch(channelId).catch(() => null);
    if (!ch || !ch.isVoiceBased || !ch.isVoiceBased()) return { ok: false, error: 'That voice channel does not exist anymore.' };
    leaveVoice(guildId);
    try {
        const conn = lib.joinVoiceChannel({
            channelId: ch.id, guildId: guild.id, adapterCreator: guild.voiceAdapterCreator,
            selfDeaf: true, selfMute: true,
        });
        voiceConns.set(guildId, conn);
        voiceConn = conn; // legacy pointer = last joined
        conn.on('error', (e) => console.warn('[voice]', guildId, e && e.message ? e.message : e));
        conn.on(lib.VoiceConnectionStatus.Destroyed, () => {
            if (voiceConns.get(guildId) === conn) voiceConns.delete(guildId);
            scheduleVoiceRejoin();
        });
        return { ok: true, channel: ch, guildId };
    } catch (e) {
        return { ok: false, error: (e && e.message) ? e.message : String(e) };
    }
}

function dayStats() {
    const day = statsDay();
    if (!STATE.daily || STATE.daily.date !== day) {
        STATE.daily = {
            date: day, deobOk: 0, deobErr: 0, fetchOk: 0, fetchErr: 0, dumpOk: 0, dumpErr: 0, envOk: 0, envErr: 0,
            newMembers: 0, newServers: 0, engines: {}, commands: {},
        };
    }
    return STATE.daily;
}
let _dailySaveTimer = null;
function bump(key, sub) {
    try {
        const d = dayStats();
        if (sub) { d[key][sub] = (d[key][sub] || 0) + 1; } else { d[key] = (d[key] || 0) + 1; }
        if (!_dailySaveTimer) _dailySaveTimer = setTimeout(() => { _dailySaveTimer = null; saveState(); }, 5000);
    } catch (_) {}
}
const channelIdOf = (tok) => { const m = /^(?:<#)?(\d{15,25})>?$/.exec(String(tok || '')); return m ? m[1] : null; };
function textChannelProblem(ch) {
    if (!ch || !ch.isTextBased || !ch.isTextBased() || !ch.guild) return 'That id is not a text channel the bot can see.';
    const me = ch.guild.members.me;
    const perms = me && ch.permissionsFor(me);
    if (perms && !perms.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages])) return 'The bot needs **View Channel** and **Send Messages** in that channel.';
    return null;
}

// ---- error log (.setlog): counts the error and posts a short card to the log channel
async function sendErrorLog(kind, info) {
    const id = STATE.logChannelId;
    if (!id) return;
    const ch = await client.channels.fetch(id).catch(() => null);
    if (!ch || !ch.isTextBased || !ch.isTextBased()) return;
    const it = info.interaction;
    const userId = it && it.user && it.user.id;
    const guildId = it && it.guildId;
    const chanId = it && (it.channelId || (it.channel && it.channel.id));
    const lines = [`### ✖  ${kind}`];
    if (info.engine) lines.push(`**Engine:** ${inlineSafe(info.engine, 60)}`);
    if (info.file) lines.push(`**File:** \`${inlineSafe(info.file, 100)}\``);
    if (info.source) lines.push(`**Source:** ${inlineSafe(info.source, 100)}`);
    if (userId) lines.push(`**User:** <@${userId}> (\`${userId}\`)`);
    if (guildId) {
        const g = client.guilds.cache.get(guildId);
        lines.push(`**Server:** ${g ? inlineSafe(g.name, 60) + ' ' : ''}(\`${guildId}\`)`);
    }
    if (chanId) lines.push(`**Channel:** <#${chanId}>`);
    const errText = String(rp(info.error || 'unknown error')).replace(/```/g, "'''").slice(0, 700);
    lines.push('**Error:**\n```\n' + errText + '\n```');
    lines.push(`-# <t:${Math.floor(Date.now() / 1000)}:F>`);
    const c = new ContainerBuilder().setAccentColor(THEME.err);
    c.addTextDisplayComponents(new TextDisplayBuilder().setContent(lines.join('\n')));
    await ch.send(v2Payload({ components: [c] }));
}
function noteError(statKey, kind, info = {}) {
    bump(statKey);
    sendErrorLog(kind, info).catch((e) => console.error('[log] could not send:', e && e.message));
}

// ---- live stats table (.ownerstats), edited every 2 minutes
const topOf = (obj) => {
    const e = Object.entries(obj || {}).sort((a, b) => b[1] - a[1])[0];
    return e ? `${e[0]} (${e[1]})` : '-';
};
function buildOwnerStatsCard() {
    const d = dayStats();
    const total = Object.values(d.commands).reduce((a, b) => a + b, 0);
    const rows = [
        ['SCRIPTS SUCCESSFULLY DEOBF', d.deobOk], ['DEOBF ERRORS', d.deobErr],
        ['SCRIPTS SUCCESSFULLY FETCHED', d.fetchOk], ['FETCH ERRORS', d.fetchErr],
        ['SCRIPTS SUCCESSFULLY DUMPED', d.dumpOk], ['DUMP ERRORS', d.dumpErr],
        ['SCRIPTS SUCCESSFULLY ENV LOGGED', d.envOk], ['ENV LOG ERRORS', d.envErr],
        ['MOST USED ENGINE', topOf(d.engines)], ['MOST USED COMMAND', topOf(d.commands)],
        ['NEW MEMBERS', d.newMembers], ['NEW SERVER', d.newServers], ['COMMANDS USED', total],
    ];
    const c = new ContainerBuilder().setAccentColor(THEME.info);
    c.addTextDisplayComponents(new TextDisplayBuilder().setContent(
        '### OBLIVION STATS\n' + rows.map(([k, v]) => `**${k}:** ${v}`).join('\n')));
    c.addSeparatorComponents(new SeparatorBuilder());
    c.addTextDisplayComponents(new TextDisplayBuilder().setContent(
        `-# updates every 2 minutes  |  resets daily  |  last update <t:${Math.floor(Date.now() / 1000)}:R>`));
    return c;
}
let statsTimer = null;
let statsMsg = null;
async function refreshOwnerStats() {
    const cfg = STATE.ownerstats;
    if (!cfg) return;
    try {
        const ch = await client.channels.fetch(cfg.channelId).catch(() => null);
        if (!ch || !ch.isTextBased || !ch.isTextBased()) return;
        const payload = v2Payload({ components: [buildOwnerStatsCard()] });
        let msg = statsMsg && statsMsg.id === cfg.messageId ? statsMsg : null;
        if (!msg && cfg.messageId) {
            try { msg = await ch.messages.fetch(cfg.messageId); } catch (e) { if (!e || e.code !== 10008) throw e; }
        }
        if (msg) {
            try { statsMsg = await msg.edit(payload); return; } catch (e) { if (!e || e.code !== 10008) throw e; statsMsg = null; }
        }
        const sent = await ch.send(payload); // first post, or the old message was deleted
        statsMsg = sent;
        STATE.ownerstats = { channelId: cfg.channelId, messageId: sent.id };
        saveState();
    } catch (e) { console.error('[ownerstats] update failed:', e && e.message); }
}
function startStatsTimer() {
    if (statsTimer) clearInterval(statsTimer);
    statsTimer = setInterval(() => { refreshOwnerStats(); }, 120000);
}
function stopOwnerStats() {
    if (statsTimer) clearInterval(statsTimer);
    statsTimer = null; statsMsg = null;
}

// ---- join / leave cards (.welcomer)
const fmtNum = (n) => Number(n).toLocaleString('en-US');
function timeInServer(ms) {
    let t = Math.max(0, Math.floor(ms / 60000));
    const d = Math.floor(t / 1440); t %= 1440;
    const h = Math.floor(t / 60); const m = t % 60;
    const p = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
    return `${p(d, 'day')}, ${p(h, 'hour')}, ${p(m, 'minute')}`;
}
function buildWelcomerCard(member, joined) {
    const user = member.user;
    let name = null;
    try { name = member.displayName; } catch (_) {}
    name = name || user.globalName || user.username;
    const c = new ContainerBuilder().setAccentColor(joined ? 0x00b8ff : 0x4b4f56);
    const head = new SectionBuilder()
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(
            `## ${joined ? 'Member Joined' : 'Member Left'}\n**${inlineSafe(name, 60)}** ${joined ? 'joined' : 'left'} the server.\n\`@${inlineSafe(user.username, 40)}\` · \`${user.id}\``))
        .setThumbnailAccessory(new ThumbnailBuilder().setURL(user.displayAvatarURL({ extension: 'png', size: 256 })));
    c.addSectionComponents(head);
    c.addSeparatorComponents(new SeparatorBuilder());
    const lines = [];
    if (!joined && member.joinedTimestamp) {
        lines.push(`**Time in Server:** ${timeInServer(Date.now() - member.joinedTimestamp)}`);
        lines.push(`**Joined Server:** <t:${Math.floor(member.joinedTimestamp / 1000)}:F>`);
    }
    lines.push(`**Account Created:** <t:${Math.floor(user.createdTimestamp / 1000)}:R>`);
    lines.push(`-# Member #${fmtNum(member.guild.memberCount)}`);
    c.addTextDisplayComponents(new TextDisplayBuilder().setContent(lines.join('\n')));
    return c;
}
async function postWelcomer(member, joined) {
    const chId = STATE.welcomers && STATE.welcomers[member.guild.id];
    if (!chId) return;
    try {
        const ch = member.guild.channels.cache.get(chId) || await member.guild.channels.fetch(chId).catch(() => null);
        if (!ch || !ch.isTextBased || !ch.isTextBased()) return;
        await ch.send(v2Payload({ components: [buildWelcomerCard(member, joined)] }));
    } catch (e) { console.error('[welcomer] could not post:', e && e.message); }
}
function warmWelcomerMembers() { // fills the member cache so leave cards know the join date
    for (const gid of Object.keys(STATE.welcomers || {})) {
        const g = client.guilds.cache.get(gid);
        if (g) g.members.fetch().catch((e) => console.warn('[welcomer] member fetch failed:', e && e.message));
    }
}

// ---------------------------------------------------------------- auto-install python packages the engines need
// Luraph v14 needs `zstandard`, otherwise its blobs stay opaque. Installed before login, skipped when already there.
// Works without root and without pip on the host: packages go to ./runtime/pylibs (added to PYTHONPATH for every engine),
// and when pip is missing the standalone pip.pyz is downloaded and used instead.
const AUTO_PIP_DEPS = [{ pkg: 'zstandard', mod: 'zstandard' }];
const PYLIBS = path.join(__dirname, 'runtime', 'pylibs');
try { fs.mkdirSync(PYLIBS, { recursive: true }); } catch (_) {}
function usePyLibs() {
    try { fs.mkdirSync(PYLIBS, { recursive: true }); } catch (_) {}
    const cur = String(process.env.PYTHONPATH || '').split(path.delimiter).filter(Boolean);
    if (!cur.includes(PYLIBS)) process.env.PYTHONPATH = [PYLIBS, ...cur].join(path.delimiter);
    // also export for child processes started later in this process
    process.env.PYTHONPATH = process.env.PYTHONPATH;
}
function runCmd(cmd, args, timeout = 180000) {
    const { execFile } = require('child_process');
    return new Promise((resolve) => {
        usePyLibs();
        const env = Object.assign({}, process.env);
        const cur = String(env.PYTHONPATH || '').split(path.delimiter).filter(Boolean);
        if (!cur.includes(PYLIBS)) env.PYTHONPATH = [PYLIBS, ...cur].join(path.delimiter);
        execFile(cmd, args, { timeout, maxBuffer: 1 << 20, env }, (err, stdout, stderr) => {
            resolve({ ok: !err, out: String(stdout || ''), err: String(stderr || (err && err.message) || '') });
        });
    });
}
async function downloadTo(url, dest) {
    const res = await fetch(url, { signal: AbortSignal.timeout(60000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
}
// Auto-install optional npm deps before login (skip if already present).
const AUTO_NPM_DEPS = ['@discordjs/voice', '@snazzah/davey', 'lua-format', 'luaparse'];

async function ensureNpmDeps() {
    const { execFile } = require('child_process');
    for (const pkg of AUTO_NPM_DEPS) {
        try { require.resolve(pkg, { paths: [__dirname] }); continue; } catch (_) {}
        console.log(`[✔] [deps] installing ${pkg} ...`);
        await new Promise((resolve) => {
            execFile(process.platform === 'win32' ? 'npm.cmd' : 'npm',
                ['install', pkg, '--no-audit', '--no-fund', '--loglevel=error'],
                { cwd: __dirname, timeout: 180000, maxBuffer: 1 << 20, shell: process.platform === 'win32' },
                (err, _out, stderr) => {
                    if (err) console.warn(`[✖] [deps] could not install ${pkg}: ${String(stderr || err.message).trim().slice(0, 300)}`);
                    else {
                        console.log(`[✔] [deps] ${pkg} installed`);
                        try { delete require.cache[require.resolve(pkg, { paths: [__dirname] })]; } catch (_) {}
                        // allow getLuafmt / isValidLua to pick up the freshly installed module
                        if (pkg === 'lua-format') { _luafmt = null; _luafmtTried = false; }
                        if (pkg === 'luaparse') { _luaparse = null; _luaparseTried = false; }
                    }
                    resolve();
                });
        });
    }
}

// ----------------------------------------------------------------

async function ensurePipDeps() {
    try {
        usePyLibs();
        const pys = [];
        for (const cand of ['python3', 'python']) {
            const v = await runCmd(cand, ['--version'], 5000);
            if (v.ok && /Python 3/i.test(v.out + v.err)) pys.push(cand);
        }
        try {
            const py = await require('./deobfuscators/hercules_deob').primePython();
            if (py && !pys.includes(py)) pys.push(py);
        } catch (_) {}
        if (!pys.length) { console.warn('[deps] python3 not found - cannot install python packages'); return; }
        for (const py of pys) {
            for (const { pkg, mod } of AUTO_PIP_DEPS) {
                if ((await runCmd(py, ['-c', `import ${mod}`], 15000)).ok) continue;
                console.log(`[deps] installing python package ${pkg} (${py}) ...`);
                fs.mkdirSync(PYLIBS, { recursive: true });
                const args = ['install', pkg, '--target', PYLIBS, '--upgrade', '--quiet', '--disable-pip-version-check'];
                let r = await runCmd(py, ['-m', 'pip', ...args]);
                if (!r.ok) r = await runCmd(py, ['-m', 'pip', ...args, '--break-system-packages']);
                if (!r.ok) { // no pip on this host (e.g. python3-pip not installed): use the standalone pip zipapp
                    const pyz = path.join(os.tmpdir(), 'pip.pyz');
                    try {
                        if (!fs.existsSync(pyz)) await downloadTo('https://bootstrap.pypa.io/pip/pip.pyz', pyz);
                        r = await runCmd(py, [pyz, ...args]);
                    } catch (e) { r = { ok: false, err: `pip.pyz download failed: ${e && e.message}` }; }
                }
                if (r.ok && (await runCmd(py, ['-c', `import ${mod}`], 15000)).ok) console.log(`[✔] [deps] ${pkg} installed (${py})`);
                else console.warn(`[✖] [deps] could not install ${pkg} (${py}): ${String(r.err).trim().slice(-300)}`);
            }
        }
    } catch (e) { console.warn('[deps] python package check failed:', e && e.message); }
}

const MEMBER_CMDS = '`.deob` - unwrap a script\n`.obf` - protect a Lua script (Luraph 14,7 / 14,8 / 15,0 / 15,1 / 15,2)\n`.detect` - name the obfuscator\n`.dump` / `.l` - sandbox run + log\n`.condumper` - extract constants\n`.stats` - bot stats';
const MOD_CMDS_FULL = '`.timeout <user> <time>` - timeout (`600`, `10m`, `2h`, `1d`)\n`.warn <user> [reason]` - warn someone\n`.giveaway <what> <time>` - start a giveaway\n`.giverole <@user> <@role>` - give a role to a member';
const ADMIN_CMDS_FULL = '`.givemod` / `.removemod` - manage mods\n`.setmoderole` `.setwarnrole` - set roles\n`.givepremium` / `.removepremium` - premium users\n`.ban <user> [reason]` - ban\n`.sendsamples <github-link>` - sample threads\n`.sendmod` - post mod command list here\n`.sendadmin` - post admin command list here\n`.giverole <@user> <@role>` - assign a Discord role';
const OWNER_CMDS_FULL = '`.setowner` `.giveadmin` `.removeadmin` `.setadminrole` `.setprem <role>`\n`.givepremium` `.giveluraph` `.removeluraph` `.setticket`\n`.lock` `.unlock` `.maintenance`\n`.setvoice` `.setdeobf` `.sethome` `.setlog` `.ownerstats` `.welcomer`\n`.sendowner` `.sendadmin` `.sendmod` - post command lists in channel\n`.seeserver` - list every server + invite link\n`.githubclone <owner/repo>` - download a GitHub repo as zip (DM)\n`.giverole <@user> <@role>` - assign a Discord role\n`.sendsamples` - sample threads';
const MOD_CMDS = MOD_CMDS_FULL;
const ADMIN_CMDS = ADMIN_CMDS_FULL;

async function dmNewRank(userId, label, guildName) {
    const c = new ContainerBuilder().setAccentColor(THEME.ok);
    const body = label === 'admin'
        ? `**Admin commands**\n${ADMIN_CMDS}\n\n**Mod commands** (you can use these too)\n${MOD_CMDS}\n\n**Member commands**\n${MEMBER_CMDS}`
        : `**Mod commands**\n${MOD_CMDS}\n\n**Member commands**\n${MEMBER_CMDS}`;
    c.addTextDisplayComponents(new TextDisplayBuilder().setContent(
        `### ${E.check}  You are now ${label === 'admin' ? 'an Admin' : 'a Mod'}\n` +
        `You got the **${label}** rank on **${inlineSafe(guildName, 60)}**. Here is everything you can use (prefix \`.\`):\n\n${body}\n\n-# ${BRAND_INVITE}`
    ));
    try {
        const user = await client.users.fetch(userId);
        await user.send(v2Payload({ components: [c] }));
        return '';
    } catch (_) { return ' (could not DM them - their DMs are closed)'; }
}

// ---------------------------------------------------------------- giveaways (.giveaway <what> <time>)
const _gwTimers = new Map();
const _gwEdits = new Map();
function buildGiveawayCard(gw) {
    const c = new ContainerBuilder().setAccentColor(gw.ended ? THEME.ok : THEME.info);
    const t = Math.floor(gw.endsAt / 1000);
    const count = gw.ended ? gw.count : gw.entries.length;
    const body = gw.ended
        ? `**Winner:** ${gw.winners && gw.winners.length ? gw.winners.map(w => `<@${w}>`).join(', ') : 'nobody entered'}\n**Entries:** ${count}\n**Hosted by:** <@${gw.hostId}>`
        : `Press the button to enter!\n**Ends:** <t:${t}:R> (<t:${t}:f>)\n**Entries:** ${count}\n**Hosted by:** <@${gw.hostId}>`;
    c.addTextDisplayComponents(new TextDisplayBuilder().setContent(`### 🎉  ${inlineSafe(gw.prize, 100)}${gw.ended ? ' - ended' : ''}\n${body}\n\n-# ${BRAND_INVITE}`));
    if (!gw.ended) {
        c.addSeparatorComponents(new SeparatorBuilder());
        c.addActionRowComponents(new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId('gw:join').setLabel('Enter / leave').setEmoji('🎉').setStyle(ButtonStyle.Primary)));
    }
    return c;
}
function scheduleGiveaway(id) {
    const gw = STATE.giveaways[id];
    if (!gw || gw.ended) return;
    clearTimeout(_gwTimers.get(id));
    const left = gw.endsAt - Date.now();
    const t = setTimeout(() => {
        if (gw.endsAt - Date.now() > 1000) return scheduleGiveaway(id); // setTimeout caps at ~24 days, so re-arm
        endGiveaway(id).catch((e) => console.error('[giveaway] end failed:', e && e.message));
    }, Math.min(Math.max(left, 0), 2147000000));
    _gwTimers.set(id, t);
}
async function endGiveaway(id) {
    const gw = STATE.giveaways[id];
    if (!gw || gw.ended) return;
    gw.ended = true;
    gw.count = gw.entries.length;
    gw.winners = gw.entries.length ? [gw.entries[require('crypto').randomInt(gw.entries.length)]] : [];
    gw.entries = [];
    saveState();
    clearTimeout(_gwTimers.get(id)); _gwTimers.delete(id);
    const ch = await client.channels.fetch(gw.channelId).catch(() => null);
    if (!ch || !ch.isTextBased()) return;
    const msg = await ch.messages.fetch(id).catch(() => null);
    if (msg) await msg.edit(v2Payload({ components: [buildGiveawayCard(gw)] })).catch(() => {});
    const text = gw.winners.length
        ? `🎉 Congratulations <@${gw.winners[0]}>! You won **${inlineSafe(gw.prize, 100)}**!`
        : `Nobody entered the giveaway for **${inlineSafe(gw.prize, 100)}**.`;
    await ch.send({ content: text, allowedMentions: { users: gw.winners }, reply: msg ? { messageReference: id, failIfNotExists: false } : undefined }).catch(() => {});
}
function resumeGiveaways() {
    const weekAgo = Date.now() - 7 * 86400000;
    for (const [id, gw] of Object.entries(STATE.giveaways || {})) {
        if (gw.ended) { if (gw.endsAt < weekAgo) delete STATE.giveaways[id]; continue; }
        scheduleGiveaway(id); // overdue ones fire right away
    }
    saveState();
}
function handleGiveawayButton(interaction) {
    const gw = (STATE.giveaways || {})[interaction.message.id];
    if (!gw || gw.ended || Date.now() >= gw.endsAt) return interaction.reply({ content: 'This giveaway is over.', flags: 64 }).catch(() => {});
    const uid = interaction.user.id;
    const i = gw.entries.indexOf(uid);
    if (i === -1) gw.entries.push(uid); else gw.entries.splice(i, 1);
    saveState();
    interaction.reply({ content: i === -1 ? "You're in! 🎉 Press again to leave." : 'You left the giveaway.', flags: 64 }).catch(() => {});
    if (!_gwEdits.has(interaction.message.id)) { // debounce: one card edit per 3s however many presses
        const mid = interaction.message.id;
        _gwEdits.set(mid, setTimeout(() => {
            _gwEdits.delete(mid);
            if (!gw.ended) interaction.message.edit(v2Payload({ components: [buildGiveawayCard(gw)] })).catch(() => {});
        }, 3000));
    }
}

async function handleAdminCommand(message, name, rest) {
    const send = (title, text, ok = true) => {
        const c = new ContainerBuilder().setAccentColor(ok ? THEME.ok : THEME.err);
        c.addTextDisplayComponents(new TextDisplayBuilder().setContent(`### ${ok ? E.check : '✖'}  ${title}\n${text}`));
        const payload = v2Payload({ components: [c] });
        return message.reply(payload).catch(() => message.channel.send(payload).catch(() => {}));
    };
    const uid = message.author.id;
    const guild = message.guild;
    const gid = guild.id;
    const myLevel = levelOf(uid, message.member, gid);
    const tokens = String(rest || '').split(/\s+/).filter(Boolean);

    if (name === 'config') return configHub.handleConfigCommand(message);
    if (name === 'teamlist') return configHub.handleTeamlist(message);
    if (name === 'test') return configHub.handleTestCommand(message);

    // ---- owner bootstrap
    if (name === 'setowner') {
        if (!STATE.ownerId) {
            STATE.ownerId = uid; saveState();
            return send('Owner set', `<@${uid}> is now the owner of ${BRAND}.`);
        }
        if (isOwner(uid)) return send('Already owner', 'You are already the owner.');
        return send('Not allowed', 'An owner is already set.', false);
    }

    // ---- member commands
    if (name === 'stats') {
        const c = new ContainerBuilder().setAccentColor(THEME.info);
        c.addTextDisplayComponents(new TextDisplayBuilder().setContent(
            `### ${E.check}  ${BRAND} stats\n` +
            `**Members:** ${guild.memberCount}\n` +
            `**Owner:** ${STATE.ownerId ? `<@${STATE.ownerId}>` : 'not set'}\n` +
            `**Ping:** ${Math.round(client.ws.ping)}ms\n` +
            `**Used commands today:** ${usageToday()}\n` +
            `**Bot status:** ${STATE.maintenance ? '🟠 maintenance' : '🟢'}\n` +
            `**API status:** soon`
        ));
        return message.reply(v2Payload({ components: [c] })).catch(() => {});
    }
    if (name === 'luraph') {
        const exp = luraphExpiry(uid, message.member);
        if (exp === Infinity) return send('Luraph access', 'You are the owner - permanent access.');
        if (!exp) return send('Luraph access', 'You have no Luraph access right now.', false);
        return send('Luraph access', `Active. Ends <t:${Math.floor(exp / 1000)}:R> (<t:${Math.floor(exp / 1000)}:f>)`);
    }

    // ---- everything below needs an owner to exist
    if (!STATE.ownerId) return send('No owner yet', 'Run `.setowner` first - the first person to do it becomes the owner.', false);

    const need = (lvl) => {
        if (myLevel >= lvl) return false;
        send('No permission', `This needs **${['member', 'mod', 'admin', 'owner'][lvl]}** rank.`, false);
        return true;
    };

    // may the invoker act on this target?
    const checkTarget = async (tid) => {
        if (tid === uid) return 'You cannot do that to yourself.';
        if (tid === client.user.id) return 'Nice try.';
        let mem = null;
        try { mem = await guild.members.fetch(tid); } catch (_) {}
        if (levelOf(tid, mem, gid) >= myLevel) return 'You cannot do that to someone with the same or a higher rank.';
        return null;
    };

    // ---- post staff command lists in channel
    if (name === 'sendmod' || name === 'sendadmin' || name === 'sendowner') {
        const rankNeed = name === 'sendowner' ? 3 : name === 'sendadmin' ? 2 : 1;
        if (need(rankNeed)) return;
        const title = name === 'sendowner' ? 'Owner commands' : name === 'sendadmin' ? 'Admin commands' : 'Mod commands';
        const body = name === 'sendowner' ? OWNER_CMDS_FULL
            : name === 'sendadmin' ? (ADMIN_CMDS_FULL + '\n\n**Also mod commands**\n' + MOD_CMDS_FULL)
            : MOD_CMDS_FULL;
        const c = new ContainerBuilder().setAccentColor(THEME.info);
        c.addTextDisplayComponents(new TextDisplayBuilder().setContent(
            `### ${title}\n` +
            `Prefix \`.\` — for staff on **${inlineSafe(guild.name, 60)}**\n\n` +
            body + `\n\n-# ${BRAND_INVITE}`
        ));
        return message.channel.send(v2Payload({ components: [c] })).catch((e) => send('Failed', String(e && e.message || e), false));
    }

    // ---- give a Discord role to a member (.giverole @user @role)
    if (name === 'giverole') {
        if (need(2)) return; // admin+
        const t = parseTargets(guild, tokens.join(' '));
        if (!t.users.length || !t.roles.length) {
            return send('Usage', '`.giverole <@user> <@role>` — mention the member and the role.', false);
        }
        const lines = [];
        for (const userId of t.users) {
            const blocked = await checkTarget(userId);
            if (blocked) { lines.push(`<@${userId}>: ${blocked}`); continue; }
            for (const roleId of t.roles) {
                const role = guild.roles.cache.get(roleId);
                if (!role) { lines.push(`Role \`${roleId}\` not found.`); continue; }
                if (role.managed) { lines.push(`${role}: managed role (bot/integration) — cannot assign.`); continue; }
                const me = guild.members.me || await guild.members.fetchMe().catch(() => null);
                if (me && role.position >= me.roles.highest.position) {
                    lines.push(`${role}: role is higher or equal to my highest role.`);
                    continue;
                }
                const note = await setMemberRole(guild, userId, roleId, true);
                lines.push(`Gave ${role} to <@${userId}>${note || ''}.`);
            }
        }
        return send('Role', lines.join('\n') || 'Nothing changed.');
    }

    // ---- list every guild the bot is in + invite (owner)
    if (name === 'seeserver') {
        if (need(3)) return;
        const guilds = [...client.guilds.cache.values()].sort((a, b) => a.name.localeCompare(b.name));
        if (!guilds.length) return send('Servers', 'Not in any servers.', false);
        const lines = [];
        for (const g of guilds.slice(0, 40)) {
            let invite = '_no invite_';
            try {
                const ch = g.systemChannel
                    || g.channels.cache.find(c => c.isTextBased && c.isTextBased() && c.permissionsFor(g.members.me)?.has(PermissionFlagsBits.CreateInstantInvite))
                    || g.channels.cache.find(c => c.isTextBased && c.isTextBased());
                if (ch && ch.createInvite) {
                    const inv = await ch.createInvite({ maxAge: 0, maxUses: 0, reason: 'oblivion .seeserver' }).catch(() => null);
                    if (inv && inv.url) invite = inv.url;
                }
            } catch (_) {}
            lines.push(`**${inlineSafe(g.name, 50)}** (\`${g.id}\`) — ${g.memberCount ?? '?'} members\n${invite}`);
        }
        const extra = guilds.length > 40 ? `\n-# …and ${guilds.length - 40} more` : '';
        const c = new ContainerBuilder().setAccentColor(THEME.info);
        c.addTextDisplayComponents(new TextDisplayBuilder().setContent(
            `### Servers (${guilds.length})\n` + lines.join('\n\n') + extra + `\n\n-# ${BRAND_INVITE}`
        ));
        // may be long — try channel send, fallback split
        try {
            return await message.channel.send(v2Payload({ components: [c] }));
        } catch (e) {
            const chunk = lines.slice(0, 15).join('\n\n');
            return send('Servers (truncated)', chunk);
        }
    }




    // ---- GitHub clone whole repo → zip → DM (owner only)
    if (name === 'githubclone') {
        if (need(3)) return;
        if (!isOwner(uid)) return send('Owner only', '`.githubclone` is restricted to the bot owner.', false);
        const rawRepo = (tokens[0] || (rest || '').trim().split(/\s+/)[0] || '').trim();
        if (!rawRepo) return send('Usage', '`.githubclone <owner/repo>` or `.githubclone https://github.com/owner/repo`', false);

        let owner = null, repo = null, ref = '';
        const urlMatch = rawRepo.match(/github\.com[/:]([^/\s]+)\/([^/\s#?]+?)(?:\.git)?(?:\/(?:tree|blob)\/([^/\s]+))?/i);
        const shortMatch = rawRepo.match(/^([^/\s]+)\/([^/\s#?]+)$/);
        if (urlMatch) {
            owner = urlMatch[1];
            repo = urlMatch[2].replace(/\.git$/i, '');
            ref = urlMatch[3] || '';
        } else if (shortMatch) {
            owner = shortMatch[1];
            repo = shortMatch[2].replace(/\.git$/i, '');
        } else {
            return send('Invalid repo', 'Use `owner/repo` or a full GitHub URL.', false);
        }

        const statusMsg = await send('Cloning…', `Fetching **${inlineSafe(owner + '/' + repo, 80)}** from GitHub…`);
        const workDir = path.join(require('os').tmpdir(), `oblivion_gh_${Date.now()}`);
        const zipPath = path.join(require('os').tmpdir(), `oblivion_${repo}_${Date.now()}.zip`);
        try {
            fs.mkdirSync(workDir, { recursive: true });
            const headers = {
                'User-Agent': 'Oblivion-Bot',
                'Accept': 'application/vnd.github+json',
                'X-GitHub-Api-Version': '2022-11-28',
            };
            if (GITHUB_TOKEN) headers.Authorization = `Bearer ${GITHUB_TOKEN}`;

            // Prefer zipball API (works for private repos with token)
            const refPart = ref ? `/${encodeURIComponent(ref)}` : '';
            const zipUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/zipball${refPart}`;
            const res = await fetch(zipUrl, { headers, redirect: 'follow', signal: AbortSignal.timeout(180000) });
            if (!res.ok) {
                const body = await res.text().catch(() => '');
                const hint = res.status === 404
                    ? 'Repo not found or token has no access.'
                    : res.status === 401 || res.status === 403
                        ? 'GitHub token unauthorized — check GITHUB_TOKEN.'
                        : `GitHub HTTP ${res.status}`;
                return send('Clone failed', `${hint}\n\`\`\`\n${String(body).slice(0, 300)}\n\`\`\``, false);
            }
            const buf = Buffer.from(await res.arrayBuffer());
            if (buf.length > DISCORD_MAX_UPLOAD) {
                return send(
                    'Too large',
                    `Repo zip is **${(buf.length / (1024 * 1024)).toFixed(1)} MB** — Discord bot upload limit is **25 MB**.\n` +
                    'Try a smaller repo, or clone a single branch/tag: `.githubclone owner/repo` with a lighter tree.',
                    false
                );
            }
            if (buf.length < 64) {
                return send('Clone failed', 'Empty response from GitHub.', false);
            }
            fs.writeFileSync(zipPath, buf);

            const user = await client.users.fetch(uid);
            const dm = await user.createDM();
            await dm.send({
                content: `**GitHub clone** \`${owner}/${repo}${ref ? '@' + ref : ''}\` — ${(buf.length / 1024).toFixed(1)} KB\n-# gg/obliviondbf`,
                files: [{ attachment: zipPath, name: `${repo}.zip` }],
            });
            return send('Sent', `Zip for **${inlineSafe(owner + '/' + repo, 80)}** was sent to your DMs (${(buf.length / 1024).toFixed(1)} KB).`);
        } catch (e) {
            const msg = String(e && e.message || e).slice(0, 400);
            if (/Cannot send messages to this user/i.test(msg)) {
                return send('DM blocked', 'Open your DMs for this bot, then run the command again.', false);
            }
            return send('Clone failed', `\`\`\`\n${msg}\n\`\`\``, false);
        } finally {
            try { fs.rmSync(workDir, { recursive: true, force: true }); } catch (_) {}
            try { fs.unlinkSync(zipPath); } catch (_) {}
        }
    }


    // ---- API key management (owner)
    if (name === 'apikey') {
        if (need(3)) return;
        if (!isOwner(uid)) return send('Owner only', '`.apikey` is restricted to the bot owner.', false);
        if (!Array.isArray(STATE.apiKeys)) STATE.apiKeys = [];
        const sub = (tokens[0] || '').toLowerCase();
        if (sub === 'list') {
            const all = [...getApiKeys()];
            const lines = all.map((k, i) => `\`${i + 1}.\` \`${k.slice(0, 6)}…${k.slice(-4)}\` (${k.length} chars)`);
            return send('API keys', lines.join('\n') || 'No keys.', true);
        }
        if (sub === 'add' || sub === 'create') {
            const key = tokens[1] || (`oblv_${require('crypto').randomBytes(16).toString('hex')}`);
            if (!STATE.apiKeys.includes(key)) STATE.apiKeys.push(key);
            saveState();
            return send('API key added', `Key:\n\`\`\`\n${key}\n\`\`\`\nUse header \`X-API-Key: ${key}\` or body \`api_key\`.`);
        }
        if (sub === 'revoke' || sub === 'remove' || sub === 'del') {
            const key = tokens[1];
            if (!key) return send('Usage', '`.apikey revoke <full-key>`', false);
            STATE.apiKeys = STATE.apiKeys.filter(k => k !== key);
            saveState();
            return send('API key revoked', `Removed from STATE (env keys still work until process restart).`);
        }
        return send('API keys', 'Usage:\n`.apikey list`\n`.apikey add [key]`\n`.apikey revoke <key>`\n\nDefault env: `API_KEYS=key1,key2`');
    }

    // ---- role setters
    const roleSetters = { setmoderole: [2, 'modRoles', 'Mod role'], setadminrole: [3, 'adminRoles', 'Admin role'], setwarnrole: [2, 'warnRoles', 'Warn role'], setprem: [3, 'premiumRoles', 'Premium role'] };
    if (roleSetters[name]) {
        const [lvl, key, label] = roleSetters[name];
        if (need(lvl)) return;
        const t = parseTargets(guild, rest);
        const rid = t.roles[0];
        if (!rid || !guild.roles.cache.has(rid)) return send('Missing role', `Usage: \`.${name} <role id or ping>\``, false);
        STATE[key][gid] = rid; saveState();
        return send(`${label} set`, `<@&${rid}> is now the ${label.toLowerCase()}.`);
    }

    // ---- give / remove mod + admin
    const rankCmds = { givemod: [2, true, 'modUsers', 'modRoles', 'mod'], removemod: [2, false, 'modUsers', 'modRoles', 'mod'],
                       giveadmin: [3, true, 'adminUsers', 'adminRoles', 'admin'], removeadmin: [3, false, 'adminUsers', 'adminRoles', 'admin'] };
    if (rankCmds[name]) {
        const [lvl, give, listKey, roleKey, label] = rankCmds[name];
        if (need(lvl)) return;
        const id = userIdOf(tokens[0]);
        if (!id) return send('Missing user', `Usage: \`.${name} <user id or ping>\``, false);
        const has = STATE[listKey].includes(id);
        if (give && !has) STATE[listKey].push(id);
        if (!give && has) STATE[listKey] = STATE[listKey].filter(x => x !== id);
        const note = await setMemberRole(guild, id, STATE[roleKey][gid], give);
        saveState();
        const hint = give && !STATE[roleKey][gid] ? ` (no ${label} role set - use \`.set${label}role\`)` : '';
        const dmNote = give ? await dmNewRank(id, label, guild.name) : '';
        return send(give ? `${label} given` : `${label} removed`, `<@${id}> ${give ? `is now ${label}` : `is no longer ${label}`}${hint}${note}${dmNote}.`);
    }

    // ---- giveaway: .giveaway <what> <time>   e.g. .giveaway Premium 1 month  ->  .giveaway Premium 30d
    if (name === 'giveaway') {
        if (need(1)) return;
        const ms = tokens.length >= 2 ? parseDuration(tokens[tokens.length - 1]) : null;
        const prize = tokens.slice(0, -1).join(' ').trim();
        if (!prize || !ms) return send('Usage', '`.giveaway <what> <time>` - e.g. `.giveaway Premium 1d`, `.giveaway Nitro 2h` (time: `30m`, `2h`, `1d`, `1w`)', false);
        if (ms < 10000 || ms > 30 * 86400000) return send('Bad time', 'A giveaway must run between **10s** and **30 days**.', false);
        const gw = { guildId: gid, channelId: message.channel.id, hostId: uid, prize: prize.slice(0, 100), endsAt: Date.now() + ms, entries: [], ended: false };
        let sent;
        try { sent = await message.channel.send(v2Payload({ components: [buildGiveawayCard(gw)] })); }
        catch (e) { return send('Failed', `Could not post the giveaway: ${inlineSafe(e && e.message, 120)}`, false); }
        STATE.giveaways = STATE.giveaways || {};
        STATE.giveaways[sent.id] = gw; saveState();
        scheduleGiveaway(sent.id);
        message.delete().catch(() => {});
        return;
    }

    // ---- moderation
    if (name === 'timeout') {
        if (need(1)) return;
        const id = userIdOf(tokens[0]);
        const ms = parseDuration(tokens[1]);
        if (!id || !ms) return send('Usage', '`.timeout <user id or ping> <time>` - e.g. `600`, `10m`, `2h`, `1d`', false);
        if (ms > 28 * 86400000) return send('Too long', 'Discord timeouts max out at 28 days.', false);
        const bad = await checkTarget(id);
        if (bad) return send('Blocked', bad, false);
        try {
            const mem = await guild.members.fetch(id);
            await mem.timeout(ms, `${BRAND}: by ${message.author.tag || uid}`);
            return send('Timed out', `<@${id}> is timed out for **${formatDuration(ms)}** (ends <t:${Math.floor((Date.now() + ms) / 1000)}:R>).`);
        } catch (e) {
            return send('Failed', `Could not time out that user: ${inlineSafe(e && e.message, 120)}`, false);
        }
    }
    if (name === 'warn') {
        if (need(1)) return;
        const id = userIdOf(tokens[0]);
        if (!id) return send('Usage', '`.warn <user id or ping> [reason]`', false);
        const bad = await checkTarget(id);
        if (bad) return send('Blocked', bad, false);
        const reason = inlineSafe(tokens.slice(1).join(' '), 200) || 'no reason given';
        const key = `${gid}:${id}`;
        STATE.warns[key] = (STATE.warns[key] || 0) + 1;
        const note = await setMemberRole(guild, id, STATE.warnRoles[gid], true);
        saveState();
        return send('Warned', `<@${id}> has been warned (**${STATE.warns[key]}** total).\n> ${reason}${note}`);
    }
    if (name === 'ban') {
        if (need(2)) return;
        const id = userIdOf(tokens[0]);
        if (!id) return send('Usage', '`.ban <user id or ping> [reason]`', false);
        const bad = await checkTarget(id);
        if (bad) return send('Blocked', bad, false);
        const reason = inlineSafe(tokens.slice(1).join(' '), 200) || 'no reason given';
        try {
            await guild.members.ban(id, { reason: `${BRAND}: ${reason}` });
            return send('Banned', `<@${id}> has been banned.\n> ${reason}`);
        } catch (e) {
            return send('Failed', `Could not ban that user: ${inlineSafe(e && e.message, 120)}`, false);
        }
    }

    // ---- premium role (admins: single users, owner: users / roles / @everyone). Only hands out the premium role for now.
    if (name === 'givepremium' || name === 'removepremium') {
        if (need(2)) return;
        const give = name === 'givepremium';
        const t = parseTargets(guild, rest);
        if (!t.users.length && !t.roles.length && !t.everyone) {
            return send('Missing target', `Usage: \`.${name} <user id/ping>\`${myLevel >= 3 ? ' (owner: also roles and @everyone)' : ''}`, false);
        }
        if (myLevel < 3 && (t.roles.length || t.everyone)) {
            return send('Owner only', 'Only the owner can give premium to roles or @everyone. Admins can pick single users.', false);
        }
        const lines = [];
        if (t.everyone) {
            STATE.everyone = give;
            lines.push(give ? '**@everyone** has premium now.' : '**@everyone** premium switched off.');
        }
        for (const rid of t.roles) {
            const has = STATE.premiumRoleIds.includes(rid);
            if (give && !has) STATE.premiumRoleIds.push(rid);
            if (!give && has) STATE.premiumRoleIds = STATE.premiumRoleIds.filter(x => x !== rid);
            lines.push(give ? `<@&${rid}> is a premium role now.` : `<@&${rid}> is no longer a premium role.`);
        }
        for (const id of t.users) {
            const has = STATE.premiumUsers.includes(id);
            if (give && !has) STATE.premiumUsers.push(id);
            if (!give && has) STATE.premiumUsers = STATE.premiumUsers.filter(x => x !== id);
            const prem = STATE.premiumRoles[gid];
            const note = prem ? await setMemberRole(guild, id, prem, give) : (give ? ' (no premium role set - use `.setprem`)' : '');
            lines.push(give ? `<@${id}> got the premium role${note}.` : `<@${id}> lost the premium role${note}.`);
        }
        if (t.unknown.length) lines.push(`-# ignored: ${t.unknown.slice(0, 5).map(x => `\`${inlineSafe(x, 40)}\``).join(', ')}`);
        saveState();
        return send(give ? 'Premium given' : 'Premium removed', lines.join('\n'));
    }

    // ---- timed Luraph access (owner)
    if (name === 'giveluraph' || name === 'removeluraph') {
        // Timed Luraph grants are owner-only; Premium role (from .config) stays permanent
        if (!isOwner(uid)) return send('Owner only', '`.giveluraph` / `.removeluraph` can only be used by the **bot owner**. Premium members keep Luraph via the Premium role.', false);
        if (need(3)) return;
        const give = name === 'giveluraph';
        let ms = null;
        let rem = tokens;
        if (give) {
            const di = tokens.findIndex(tk => !/^\d{15,}$/.test(tk) && !tk.startsWith('<') && parseDuration(tk));
            if (di >= 0) { ms = parseDuration(tokens[di]); rem = tokens.filter((_, i) => i !== di); }
        }
        const t = parseTargets(guild, rem.join(' '));
        if ((!t.users.length && !t.roles.length && !t.everyone) || (give && !ms)) {
            return send('Usage', give
                ? '`.giveluraph <user/role/@everyone> <time>` - e.g. `7d`, `12h`, `30m`'
                : '`.removeluraph <user/role/@everyone>`', false);
        }
        const keys = [];
        if (t.everyone) keys.push(['everyone', '**@everyone**']);
        for (const id of t.roles) keys.push([`r:${id}`, `<@&${id}>`]);
        for (const id of t.users) keys.push([`u:${id}`, `<@${id}>`]);
        const lines = [];
        const exp = Date.now() + (ms || 0);
        for (const [k, label] of keys) {
            if (give) {
                STATE.luraph[k] = exp;
                lines.push(`${label} - Luraph access for **${formatDuration(ms)}**, ends <t:${Math.floor(exp / 1000)}:R> (<t:${Math.floor(exp / 1000)}:f>)`);
            } else {
                delete STATE.luraph[k];
                lines.push(`${label} - Luraph access removed`);
            }
        }
        saveState();
        return send(give ? 'Luraph access given' : 'Luraph access removed', lines.join('\n'));
    }

    // ---- ticket system (owner)
    if (name === 'setticket') {
        if (need(3)) return;
        const idOf = (tk) => { const m = /^(?:<#)?(\d{15,25})>?$/.exec(String(tk || '')); return m ? m[1] : null; };
        const chId = idOf(tokens[0]); const catId = idOf(tokens[1]);
        if (!chId || !catId) return send('Usage', '`.setticket <ticket channel id> <ticket category id>`', false);
        const ch = guild.channels.cache.get(chId);
        const cat = guild.channels.cache.get(catId);
        if (!ch || !ch.isTextBased || !ch.isTextBased()) return send('Bad channel', 'That ticket channel was not found (or is not a text channel).', false);
        if (!cat || cat.type !== ChannelType.GuildCategory) return send('Bad category', 'That category id is not a category.', false);
        const panel = new ContainerBuilder().setAccentColor(THEME.info);
        panel.addTextDisplayComponents(new TextDisplayBuilder().setContent(
            `### 🎫  ${BRAND} support\nNeed help, want to report something or ask about premium?\nPress the button to open a private ticket.`));
        panel.addActionRowComponents(new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId('ticketopen').setLabel('Open Ticket').setStyle(ButtonStyle.Primary)));
        try {
            await ch.send(v2Payload({ components: [panel] }));
        } catch (e) {
            return send('Failed', `Could not post the panel: ${inlineSafe(e && e.message, 120)}`, false);
        }
        STATE.tickets[gid] = { channelId: chId, categoryId: catId }; saveState();
        return send('Ticket system set', `Panel posted in <#${chId}>. Tickets open in **${inlineSafe(cat.name, 60)}**.`);
    }

    // ---- channel lock (owner)
    if (name === 'lock' || name === 'unlock') {
        if (need(3)) return;
        const ch = message.channel;
        const lock = name === 'lock';
        try {
            if (lock) {
                // the bot, the owner and staff keep talking, everyone else is muted
                await ch.permissionOverwrites.edit(client.user.id, { SendMessages: true });
                await ch.permissionOverwrites.edit(uid, { SendMessages: true });
                for (const rid of [STATE.modRoles[gid], STATE.adminRoles[gid]]) {
                    if (rid && guild.roles.cache.has(rid)) await ch.permissionOverwrites.edit(rid, { SendMessages: true });
                }
            }
            await ch.permissionOverwrites.edit(guild.roles.everyone, lock
                ? { SendMessages: false, SendMessagesInThreads: false, AddReactions: false, CreatePublicThreads: false }
                : { SendMessages: null, SendMessagesInThreads: null, AddReactions: null, CreatePublicThreads: null });
            return send(lock ? 'Channel locked' : 'Channel unlocked',
                lock ? `🔒 <#${ch.id}> is locked. Use \`.unlock\` to open it again.` : `🔓 <#${ch.id}> is open again.`);
        } catch (e) {
            return send('Failed', `Could not change the channel (the bot needs Manage Channels / Manage Roles): ${inlineSafe(e && e.message, 120)}`, false);
        }
    }

    // ---- sendsamples: .sendsamples <github-link> [#channel] [filter]
    if (name === 'sendsamples') {
        if (need(2)) return;
        return runSendSamples({ message, tokens, detectObfuscator, send });
    }

    // ---- stay in a voice channel (owner)
    if (name === 'setvoice') {
        // Bot owner OR this server's owner may set voice for THIS guild (multi-voice)
        const isGuildOwner = guild && (guild.ownerId === uid);
        if (!isOwner(uid) && !isGuildOwner) {
            return send('No permission', 'Only the **server owner** (or bot owner) can use `.setvoice`.', false);
        }
        if (!STATE.voices) STATE.voices = {};
        const arg = tokens[0];
        if (/^(off|stop|leave|remove|reset|disable)$/i.test(arg || '')) {
            delete STATE.voices[gid];
            if (STATE.voice && STATE.voice.guildId === gid) STATE.voice = null;
            saveState();
            leaveVoice(gid);
            return send('Voice off', 'The bot left the voice channel on this server and will not rejoin it on start.');
        }
        const m = /^(?:<#)?(\d{15,25})>?$/.exec(String(arg || ''));
        if (!m) {
            const curId = STATE.voices[gid] || (STATE.voice && STATE.voice.guildId === gid ? STATE.voice.channelId : null);
            const cur = curId ? `Current: <#${curId}>\n` : '';
            return send('Usage', `${cur}\`.setvoice <voice channel id>\` - join that VC (multi-server supported)\n\`.setvoice off\` - leave on this server`, false);
        }
        const ch = guild.channels.cache.get(m[1]);
        if (!ch || !ch.isVoiceBased || !ch.isVoiceBased()) return send('Bad channel', 'That id is not a voice channel on this server.', false);
        const me = guild.members.me;
        const perms = me && ch.permissionsFor(me);
        if (perms && !perms.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect])) {
            return send('No access', 'The bot needs **View Channel** and **Connect** for that voice channel.', false);
        }
        STATE.voices[gid] = ch.id;
        STATE.voice = { guildId: gid, channelId: ch.id }; // legacy
        saveState();
        const r = await joinSavedVoice(gid);
        if (!r.ok) return send('Saved, but not connected', `${r.error}\nThe channel is saved - the bot tries again on every start.`, false);
        return send('Voice channel set', `Joined <#${ch.id}> on this server. The bot can sit in **multiple** voice channels (one per server).`);
    }

    // ---- error log channel (owner)
    
    // ---- deob-only channel (server owner OR bot owner)
    if (name === 'setdeobf') {
        const isGuildOwner = guild && (guild.ownerId === uid);
        if (!isOwner(uid) && !isGuildOwner) {
            return send('No permission', 'Only the **server owner** (or bot owner) can use `.setdeobf`.', false);
        }
        if (!STATE.deobChannels) STATE.deobChannels = {};
        const arg = tokens[0];
        if (/^(off|stop|remove|reset|disable|clear)$/i.test(arg || '')) {
            delete STATE.deobChannels[gid];
            saveState();
            return send('Deob channel cleared', 'Deobfuscator commands work in any channel again (subject to other config).');
        }
        const m = /^(?:<#)?(\d{15,25})>?$/.exec(String(arg || message.channelId || ''));
        const channelId = m ? m[1] : (message.channelId || null);
        if (!channelId) return send('Usage', '`.setdeobf #channel` or `.setdeobf` in the target channel — bot only reacts to deob there.\n`.setdeobf off` to clear.', false);
        const ch = guild.channels.cache.get(channelId);
        if (!ch || !ch.isTextBased || !ch.isTextBased()) return send('Bad channel', 'Need a text channel on this server.', false);
        STATE.deobChannels[gid] = ch.id;
        saveState();
        return send('Deob channel set', `Deobfuscator commands only work in <#${ch.id}> on this server (server owner / bot owner exempt).`);
    }

    // ---- home guild (bot owner only) — boost premium + membership gate target
    if (name === 'sethome') {
        if (!isOwner(uid)) return send('No permission', 'Only the bot owner can set the home server.', false);
        const arg = tokens[0];
        if (/^(off|clear|remove)$/i.test(arg || '')) {
            STATE.homeGuildId = null; saveState();
            return send('Home server cleared', 'Membership gate and boost-premium are disabled until set again.');
        }
        const hid = arg && /^\d{15,25}$/.test(arg) ? arg : gid;
        STATE.homeGuildId = hid; saveState();
        return send('Home server set', `Home guild is now \`${hid}\`.\n• Auto premium for active boosters only on this server\n• Users must be in this server to use the bot elsewhere\nInvite: ${BRAND_INVITE}`);
    }

if (name === 'setlog') {
        if (need(3)) return;
        const arg = tokens[0];
        if (/^(off|stop|leave|remove|reset|disable)$/i.test(arg || '')) {
            STATE.logChannelId = null; saveState();
            return send('Log off', 'Error logs are switched off.');
        }
        const chId = channelIdOf(arg);
        if (!chId) {
            const cur = STATE.logChannelId ? `Current: <#${STATE.logChannelId}>\n` : '';
            return send('Usage', `${cur}\`.setlog <channel id>\` - the bot posts error logs there\n\`.setlog off\` - switch it off`, false);
        }
        const ch = await client.channels.fetch(chId).catch(() => null);
        const why = textChannelProblem(ch);
        if (why) return send('Bad channel', why, false);
        try {
            const t = new ContainerBuilder().setAccentColor(THEME.ok);
            t.addTextDisplayComponents(new TextDisplayBuilder().setContent(`### ${E.check}  Log channel set\nDeobfuscation, fetch and dump errors show up here.`));
            await ch.send(v2Payload({ components: [t] }));
        } catch (e) {
            return send('Failed', `Could not post there: ${inlineSafe(e && e.message, 120)}`, false);
        }
        STATE.logChannelId = chId; saveState();
        return send('Log channel set', `Error logs go to <#${chId}> from now on.`);
    }

    // ---- live stats table (owner)
    if (name === 'ownerstats') {
        if (need(3)) return;
        const arg = tokens[0];
        if (/^(off|stop|leave|remove|reset|disable)$/i.test(arg || '')) {
            stopOwnerStats(); STATE.ownerstats = null; saveState();
            return send('Owner stats off', 'The stats message is not updated anymore.');
        }
        const chId = channelIdOf(arg);
        if (!chId) {
            const cur = STATE.ownerstats ? `Current: <#${STATE.ownerstats.channelId}>\n` : '';
            return send('Usage', `${cur}\`.ownerstats <channel id>\` - posts the stats table there and updates it every 2 minutes\n\`.ownerstats off\` - stop`, false);
        }
        const ch = await client.channels.fetch(chId).catch(() => null);
        const why = textChannelProblem(ch);
        if (why) return send('Bad channel', why, false);
        stopOwnerStats();
        STATE.ownerstats = { channelId: chId, messageId: null }; saveState();
        await refreshOwnerStats();
        if (!STATE.ownerstats || !STATE.ownerstats.messageId) {
            STATE.ownerstats = null; saveState();
            return send('Failed', 'Could not post the stats message in that channel.', false);
        }
        startStatsTimer();
        return send('Owner stats set', `The stats table is in <#${chId}> and updates every 2 minutes. Everything resets daily.`);
    }

    // ---- join / leave cards (owner)
    if (name === 'welcomer') {
        if (need(3)) return;
        STATE.welcomers = STATE.welcomers || {};
        const arg = tokens[0];
        if (/^(off|stop|leave|remove|reset|disable)$/i.test(arg || '')) {
            delete STATE.welcomers[gid]; saveState();
            return send('Welcomer off', 'No more join / leave cards on this server.');
        }
        const chId = channelIdOf(arg);
        if (!chId) {
            const cur = STATE.welcomers[gid] ? `Current: <#${STATE.welcomers[gid]}>\n` : '';
            return send('Usage', `${cur}\`.welcomer <channel id>\` - join and leave cards are posted there\n\`.welcomer off\` - stop`, false);
        }
        const ch = await guild.channels.fetch(chId).catch(() => null);
        const why = textChannelProblem(ch);
        if (why) return send('Bad channel', why, false);
        STATE.welcomers[gid] = chId; saveState();
        guild.members.fetch().catch(() => {}); // fills the member cache so leave cards know the join date
        return send('Welcomer set', `Join and leave cards are posted in <#${chId}>.\n-# needs the **Server Members Intent** enabled in the Discord developer portal`);
    }

    // ---- maintenance mode (owner)
    if (/^maint/.test(name)) {
        if (need(3)) return;
        return message.reply(v2Payload({ components: [buildMaintenanceCard()] })).catch(() => {});
    }
}


const _PATH_PATTERNS = [
    /\x20(?:at\s+)?\S*\s*\(([^)]*?:\d+:\d+)\)/g,
    /Require stack:\s*\n((?:\s*-\s+.+\n)+)/g,
    /(?:^|\n)\s*at\s+(?:.*?\s+\()?([^)]*?\.js:\d+)?/g,
    /(?:\/app|\/usr|\/home|C:\\\\Users|\\.freebuff).[^\s"']*/g,
    /(?:deobfuscators|envlogger)\/[\w./]+/g,
    /node_modules\/[\w@.-]+/g,
];
function rp(text) {
    let s = String(text || '');
    for (const pat of _PATH_PATTERNS) {
        s = s.replace(pat, (m) => {

            if (m.includes('Require stack:')) return 'Require stack:\n  (redacted)';

            const base = m.replace(/^.*[\/\\]/, '');
            return base || '[redacted]';
        });
    }
    return s;
}

function se(errMsg) {
    const msg = String(errMsg || '');
    if (/ENOENT|MODULE_NOT_FOUND|Cannot find module|no such file or directory/i.test(msg)) {
        return 'The engine files are missing on this host. This is a deployment problem, not a problem with your file.';
    }
    if (/A fatal error occurred|framework.*was not found|You must install|DllNotFoundException|Unable to load shared library/i.test(msg)) {
        return 'The engine could not start (.NET runtime or a native library is missing on this host). This is a deployment problem, not a problem with your file.';
    }
    if (/ETIMEDOUT|timed out|timeout/i.test(msg)) {
        return 'Deobfuscation timed out. The file may be too large or complex.';
    }
    if (msg.includes('Command failed:')) {
        const stderrMatch = msg.match(/\n(pdeobf|deobfhercules[^\n]*|node[^\n]*)$/m);
        if (stderrMatch) return rp(stderrMatch[1].trim());
        return 'The engine ran but could not recover this script. It may not be obfuscated with this engine, or it uses a variant the engine does not recognise.';
    }
    return rp('An unexpected error occurred during deobfuscation.');
}

// ---- Luraph v15.x: MUSS lphx.py (gefixte SL-Version) nutzen — entpackt .slcache beim ersten Run. ----
let _lphxPython = null;
async function findLphxPython() {
    if (_lphxPython) return _lphxPython;
    for (const cand of ['python3', 'python']) {
        try {
            const { stdout } = await runProcess(cand, ['--version'], { timeout: 5000, maxBuffer: 65536 });
            if (/Python 3/i.test(String(stdout || ''))) { _lphxPython = cand; return cand; }
        } catch (_) {}
    }
    return null;
}

async function deobfuscateLuraphV15Lphx(content, filename) {
    // Fixed SL/lphx engine (self-extracts core+runtime+luau into .slcache on first run)
    const lphxPath = path.join(__dirname, 'lphx.py');
    if (!fs.existsSync(lphxPath)) {
        return { success: false, error: 'lphx.py fehlt neben bot.js. Lege die gefixte lphx.py (SL/.slcache) dort ab.' };
    }
    const python = await findLphxPython();
    if (!python) {
        return { success: false, error: 'Python 3 fehlt auf dem Host.' };
    }
    const stamp = Date.now() + '_' + Math.random().toString(36).slice(2, 8);
    const tmpInput = path.join(os.tmpdir(), `lphx_${stamp}_input.lua`);
    const tmpOutput = path.join(os.tmpdir(), `lphx_${stamp}_output.lua`);
    const cleanup = () => {
        try { fs.unlinkSync(tmpInput); } catch (_) {}
        try { fs.unlinkSync(tmpOutput); } catch (_) {}
    };
    try {
        fs.writeFileSync(tmpInput, content, 'utf8');
        // First run unpacks .slcache (engine + linux luau) — allow longer wall time
        try {
            await runProcess(python, [lphxPath, tmpInput, tmpOutput, '--timeout', '180'], {
                timeout: 360000,
                maxBuffer: 80 * 1024 * 1024,
                cwd: __dirname, // so .slcache lands next to bot/lphx
            });
        } catch (e) {
            // lphx may exit non-zero but still write partial output
            if (!fs.existsSync(tmpOutput)) throw e;
        }
        let output = '';
        try { output = fs.readFileSync(tmpOutput, 'utf8'); } catch (_) {}
        cleanup();
        if (!output.trim()) {
            return { success: false, error: 'lphx.py hat keine Ausgabe erzeugt (kein Luraph-15.x / abgeschnitten?).' };
        }
        if (/^-- \[SL\] deobfuscation failed/.test(output.trim()) || /^-- \[lph\] deobfuscation failed/.test(output.trim())) {
            return { success: false, error: 'lphx.py konnte dieses Script nicht deobfuscaten.' };
        }
        // Optional post-process (beautify) is applied by applyPost via postProcessLua
        return {
            success: true,
            output,
            stats: {
                type: 'Luraph v15 (lphx/SL)',
                inputSize: content.length,
                outputSize: Buffer.byteLength(output, 'utf8'),
                engine: 'lphx.py',
            },
        };
    } catch (err) {
        cleanup();
        console.error(`[LuraphV15/lphx] ${rp(err.stack || err.message)}`);
        return { success: false, error: 'lphx.py Fehler: ' + String(err.message || err).slice(0, 400) };
    }
}

// ---- Luraph v15.2: nutzt die ZIP "Luraph-v15_2-Deobfuscator.zip" aus dem Root (neben bot.js). Wird beim ersten Gebrauch automatisch entpackt. ----
// Läuft mit den mitgelieferten Binaries: bin/luau + bin/luau-ast (Linux/macOS) bzw. bin/luau.exe + bin/luau-ast.exe (Windows).
const LURAPH152_DIRNAME = 'Luraph-v15.2-Deobfuscator';
let _luraph152Ready = null;
let _luraph152CpuChecked = false;
function findLuraph152Entry() {
    const roots = [path.join(__dirname, LURAPH152_DIRNAME), path.join(__dirname, 'Luraph-v15_2-Deobfuscator'), path.join(__dirname, 'deobfuscators', LURAPH152_DIRNAME)];
    for (const r of roots) if (fs.existsSync(path.join(r, 'deob.js'))) return r;
    return null;
}
function findLuraph152Zip() {
    try {
        const f = fs.readdirSync(__dirname).find(n => /^luraph[-_ ]?v?15[._]2.*\.zip$/i.test(n));
        return f ? path.join(__dirname, f) : null;
    } catch (_) { return null; }
}

// ---- Luraph v15.2: Laufzeit-Selbstreparatur (automatisch) ----
// Probiert bin/luau und bin/luau-ast auf diesem Host. Schlägt ein Test fehl (z.B. SIGILL wegen fehlendem AVX2/BMI2/FMA, glibc zu alt):
//   1) bin/<tool>.portable (selbst gebaut)  2) offizielles Luau-Release (<tool>.stock) mit mitgelieferter glibc bzw. Host-Libs
// und baut danach im Hintergrund (falls git + g++ da sind) die gepatchte generische Variante. Der gewählte Modus steht in bin/<tool>.mode.
const LURAPH152_STOCK_URL = process.env.LURAPH152_STOCK_URL || 'https://github.com/luau-lang/luau/releases/latest/download/luau-ubuntu.zip';
let _luraph152BuildStarted = false;

function l152SyncTmpRunner(bin, tool) {
    // Pick best binary for this host: portable > stock > .real > bare
    const modeFile = path.join(bin, tool + '.mode');
    let mode = '';
    try { mode = fs.readFileSync(modeFile, 'utf8').trim(); } catch (_) {}
    const candidates = [];
    if (mode === 'portable') candidates.push(path.join(bin, tool + '.portable'));
    if (mode === 'stock-bundled' || mode === 'stock-system' || mode === 'stock') candidates.push(path.join(bin, tool + '.stock'));
    candidates.push(path.join(bin, tool + '.portable'));
    candidates.push(path.join(bin, tool + '.stock'));
    candidates.push(path.join(bin, tool + '.real'));
    candidates.push(path.join(bin, tool));
    let src = null;
    for (const c of candidates) {
        try {
            if (fs.existsSync(c) && fs.statSync(c).size > 100000) { src = c; break; }
        } catch (_) {}
    }
    if (!src) return null;
    const tmpName = tool === 'luau-ast' ? 'luau-ast152' : 'luau152';
    const dest = path.join(os.tmpdir(), tmpName);
    try {
        fs.copyFileSync(src, dest);
        fs.chmodSync(dest, 0o755);
        // rewrite wrapper next to mode
        const wrap = '#!/bin/sh\nexec ' + dest + ' "$@"\n';
        const direct = path.join(bin, tool);
        fs.writeFileSync(direct, wrap, { mode: 0o755 });
        fs.chmodSync(direct, 0o755);
        return dest;
    } catch (e) {
        console.warn('[LuraphV15.2] sync tmp ' + tool + ' failed: ' + (e && e.message));
        return null;
    }
}

function l152Probe(bin, tool) {
    const { spawnSync } = require('child_process');
    const tmp = path.join(os.tmpdir(), `l152probe_${process.pid}_${Date.now()}.lua`);
    try {
        fs.writeFileSync(tmp, 'print("probe-ok")\n');
        let exe = path.join(bin, tool);
        // prefer /tmp copy (noexec-safe)
        const tmpBin = path.join(os.tmpdir(), tool === 'luau-ast' ? 'luau-ast152' : 'luau152');
        if (fs.existsSync(tmpBin)) { try { fs.chmodSync(tmpBin, 0o755); exe = tmpBin; } catch (_) {} }
        let r = spawnSync(exe, [tmp], { encoding: 'utf8', timeout: 20000, maxBuffer: 8 * 1024 * 1024 });
        // fallback: copy .real to /tmp and retry (Permission denied / noexec)
        if (r.status !== 0 || r.error) {
            const real = path.join(bin, tool + '.real');
            const src = fs.existsSync(real) && fs.statSync(real).size > 100000 ? real : path.join(bin, tool);
            try {
                if (fs.existsSync(src) && fs.statSync(src).size > 100000) {
                    fs.copyFileSync(src, tmpBin);
                    fs.chmodSync(tmpBin, 0o755);
                    r = spawnSync(tmpBin, [tmp], { encoding: 'utf8', timeout: 20000, maxBuffer: 8 * 1024 * 1024 });
                }
            } catch (_) {}
        }
        const out = String(r.stdout || '');
        const ok = r.status === 0 && (tool === 'luau' ? out.includes('probe-ok') : out.trim().length > 2);
        const info = r.error ? String(r.error.message) : (r.signal ? `Signal ${r.signal}` : `exit ${r.status}`) + (r.stderr ? ': ' + cleanLog(r.stderr).slice(0, 200) : '');
        return { ok, info };
    } catch (e) { return { ok: false, info: String(e.message) }; }
    finally { try { fs.unlinkSync(tmp); } catch (_) {} }
}
async function l152FetchStock(bin) {
    if (fs.existsSync(path.join(bin, 'luau.stock'))) return true;
    const python = await findLphxPython();
    if (!python) return false;
    const zip = path.join(os.tmpdir(), `luau-stock_${process.pid}.zip`);
    try {
        console.warn('[LuraphV15.2] lade offizielles Luau-Release (generische CPU-Binaries)...');
        await downloadTo(LURAPH152_STOCK_URL, zip);
        const code = 'import sys,zipfile,os\nz=zipfile.ZipFile(sys.argv[1])\nfor n in z.namelist():\n    b=os.path.basename(n)\n    if b in ("luau","luau-ast"):\n        d=os.path.join(sys.argv[2],b+".stock")\n        open(d,"wb").write(z.read(n)); os.chmod(d,0o755)';
        await runProcess(python, ['-c', code, zip, bin], { timeout: 60000, maxBuffer: 1 << 20 });
        return fs.existsSync(path.join(bin, 'luau.stock'));
    } catch (e) {
        console.error('[LuraphV15.2] Download des Luau-Release fehlgeschlagen: ' + cleanLog(e.message).slice(0, 300));
        return false;
    } finally { try { fs.unlinkSync(zip); } catch (_) {} }
}
function l152BackgroundBuild(dir, bin) {
    if (_luraph152BuildStarted || fs.existsSync(path.join(bin, '.portable-build-failed'))) return;
    _luraph152BuildStarted = true;
    (async () => {
        const { spawnSync } = require('child_process');
        const has = (c) => { try { return spawnSync(c, ['--version'], { timeout: 5000 }).status === 0; } catch (_) { return false; } };
        const python = await findLphxPython();
        if (!python || !has('git') || !has('g++')) { console.warn('[LuraphV15.2] Hintergrund-Build übersprungen (git/g++/python fehlen) - es läuft das offizielle Luau-Release.'); return; }
        console.warn('[LuraphV15.2] baue gepatchtes generisches Luau im Hintergrund (--portable, 2 Jobs)...');
        try {
            await runProcess(python, [path.join(dir, 'build_luau.py'), '--portable', '--jobs', '2'], { cwd: dir, timeout: 45 * 60 * 1000, maxBuffer: 50 * 1024 * 1024 });
            for (const tool of ['luau', 'luau-ast']) {
                if (!fs.existsSync(path.join(bin, tool + '.portable'))) continue;
                try { fs.chmodSync(path.join(bin, tool + '.portable'), 0o755); } catch (_) {}
                const prev = fs.existsSync(path.join(bin, tool + '.mode')) ? fs.readFileSync(path.join(bin, tool + '.mode'), 'utf8') : null;
                fs.writeFileSync(path.join(bin, tool + '.mode'), 'portable');
                const r = l152Probe(bin, tool);
                if (r.ok) console.warn(`[LuraphV15.2] ${tool}: gepatchte portable Variante aktiv.`);
                else { if (prev === null) fs.unlinkSync(path.join(bin, tool + '.mode')); else fs.writeFileSync(path.join(bin, tool + '.mode'), prev); }
            }
        } catch (e) {
            console.error('[LuraphV15.2] Hintergrund-Build fehlgeschlagen: ' + cleanLog(e.message).slice(0, 300));
            try { fs.writeFileSync(path.join(bin, '.portable-build-failed'), String(Date.now())); } catch (_) {}
        }
    })();
}
async function ensureLuraph152Runtime(dir) {
    if (process.platform !== 'linux') return { ok: true };
    const bin = path.join(dir, 'bin');
    let usedStock = false;
    for (const tool of ['luau', 'luau-ast']) {
        l152SyncTmpRunner(bin, tool);
        let r = l152Probe(bin, tool);
        if (r.ok) continue;
        console.warn(`[LuraphV15.2] ${tool} startet auf diesem Host nicht (${r.info}) -> automatische Reparatur`);
        const modeFile = path.join(bin, tool + '.mode');
        if (fs.existsSync(path.join(bin, tool + '.portable'))) {
            fs.writeFileSync(modeFile, 'portable');
            l152SyncTmpRunner(bin, tool);
            r = l152Probe(bin, tool);
            if (r.ok) { console.warn(`[LuraphV15.2] ${tool}: portable Variante aktiv.`); continue; }
        }
        await l152FetchStock(bin);
        if (fs.existsSync(path.join(bin, tool + '.stock'))) {
            for (const mode of ['stock-bundled', 'stock-system', 'stock']) {
                fs.writeFileSync(modeFile, mode);
                l152SyncTmpRunner(bin, tool);
                r = l152Probe(bin, tool);
                if (r.ok) { console.warn(`[LuraphV15.2] ${tool}: offizielles Release aktiv (${mode}).`); usedStock = true; break; }
            }
        }
        
        // Fallback: borrow luau from LURAPH_14,7 engine (often runs without AVX)
        if (!r.ok) {
            const borrowRoots = [
                path.join(__dirname, 'deobfuscators', 'LURAPH_14,7', 'engine', 'bin'),
                path.join(__dirname, 'LURAPH_14,7', 'engine', 'bin'),
            ];
            for (const br of borrowRoots) {
                const cand = path.join(br, tool);
                try {
                    if (fs.existsSync(cand) && fs.statSync(cand).size > 100000) {
                        const dest = path.join(os.tmpdir(), tool === 'luau-ast' ? 'luau-ast152' : 'luau152');
                        fs.copyFileSync(cand, dest);
                        fs.chmodSync(dest, 0o755);
                        fs.writeFileSync(path.join(bin, tool), '#!/bin/sh\nexec ' + dest + ' "$@"\n', { mode: 0o755 });
                        fs.chmodSync(path.join(bin, tool), 0o755);
                        r = l152Probe(bin, tool);
                        if (r.ok) {
                            console.warn(`[LuraphV15.2] ${tool}: nutze Binary aus LURAPH_14,7 (SIGILL-Workaround).`);
                            break;
                        }
                    }
                } catch (_) {}
            }
        }

        if (!r.ok) {
            try { fs.unlinkSync(modeFile); } catch (_) {}
            return { ok: false, error: `Luraph 15.2 kann auf diesem Host nicht laufen: ${tool} startet nicht (${r.info}). Fix: Bot neu starten (auto-kopiert Binary nach /tmp). Sonst Internetzugriff auf github.com oder bin/${tool}.portable bauen (python build_luau.py --portable).` };
        }
    }
    if (usedStock) {
        console.warn('[LuraphV15.2] HINWEIS: offizielles Luau hat keinen Vector3-Patch - Skripte mit Vector3-Methoden können im Sandbox-Trace abweichen.');
        l152BackgroundBuild(dir, bin);
    }
    return { ok: true };
}

async function prepareLuraphV152() {
    if (_luraph152Ready) return _luraph152Ready;
    _luraph152Ready = (async () => {
        let dir = findLuraph152Entry();
        if (!dir) {
            const zip = findLuraph152Zip();
            if (!zip) return { ok: false, error: 'Die Luraph-15.2-ZIP fehlt im Root-Ordner des Bots (neben bot.js). Lege `Luraph-v15_2-Deobfuscator.zip` dort ab.' };
            const python = await findLphxPython();
            if (!python) return { ok: false, error: 'Python 3 wurde auf diesem Host nicht gefunden (wird zum Entpacken und für Luraph 15.2 gebraucht).' };
            const code = 'import sys,zipfile\nzipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])';
            await runProcess(python, ['-c', code, zip, __dirname], { timeout: 120000, maxBuffer: 1 << 20 });
            dir = findLuraph152Entry();
            if (!dir) return { ok: false, error: 'Die Luraph-15.2-ZIP wurde entpackt, enthält aber keine deob.js. Prüfe den Inhalt der ZIP.' };
        }
        // Linux: alte Installation ohne portable glibc (bin/glibc) -> ZIP erneut drüberentpacken, sonst startet bin/luau auf Hosts mit glibc < 2.38 nicht.
        if (process.platform === 'linux' && !fs.existsSync(path.join(dir, 'bin', 'luau-ast.real'))) {
            const zip = findLuraph152Zip();
            const python = await findLphxPython();
            if (zip && python) {
                try {
                    const code = 'import sys,zipfile\nzipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])';
                    await runProcess(python, ['-c', code, zip, __dirname], { timeout: 120000, maxBuffer: 1 << 20 });
                    console.log('[LuraphV15.2] ZIP neu entpackt (portable glibc-Bundle hinzugefügt).');
                } catch (e) { console.error('[LuraphV15.2] Re-Extract fehlgeschlagen: ' + cleanLog(e.message)); }
            }
        }
        // Linux/macOS: ZIPs verlieren Exec-Bit + noexec mounts → .real nach /tmp kopieren und Wrapper setzen.
        if (process.platform !== 'win32') {
            const binDir = path.join(dir, 'bin');
            const allBins = ['luau', 'luau.real', 'luau.portable', 'luau.stock', 'luau-ast', 'luau-ast.real', 'luau-ast.portable', 'luau-ast.stock', path.join('glibc', 'ld-linux-x86-64.so.2')];
            for (const b of allBins) {
                try { fs.chmodSync(path.join(binDir, b), 0o755); } catch (_) {}
            }
            // Robust wrappers: copy .real (or ELF binary) to /tmp (always exec) and run from there.
            // Fixes: Permission denied on .real, noexec on container volume, missing exec bit after unzip.
            const installTmpRunner = (tool, tmpName) => {
                const real = path.join(binDir, tool + '.real');
                const direct = path.join(binDir, tool);
                let src = null;
                if (fs.existsSync(real) && fs.statSync(real).size > 100000) src = real;
                else if (fs.existsSync(direct) && fs.statSync(direct).size > 100000) src = direct;
                if (!src) return;
                try {
                    const dest = path.join(os.tmpdir(), tmpName);
                    // refresh if missing or size differs
                    let need = true;
                    try { if (fs.existsSync(dest) && fs.statSync(dest).size === fs.statSync(src).size) need = false; } catch (_) {}
                    if (need) {
                        fs.copyFileSync(src, dest);
                        fs.chmodSync(dest, 0o755);
                    }
                    // shell wrapper that always execs the /tmp copy
                    const wrap = '#!/bin/sh\nexec ' + dest + ' "$@"\n';
                    fs.writeFileSync(direct, wrap, { mode: 0o755 });
                    fs.chmodSync(direct, 0o755);
                    // also chmod source
                    try { fs.chmodSync(src, 0o755); } catch (_) {}
                    console.log('[LuraphV15.2] ' + tool + ' -> ' + dest + ' (noexec/permission fix)');
                } catch (e) {
                    console.warn('[LuraphV15.2] tmp-runner ' + tool + ' failed: ' + (e && e.message));
                }
            };
            installTmpRunner('luau', 'luau152');
            installTmpRunner('luau-ast', 'luau-ast152');
        }
        // Die mitgelieferten Binaries sind mit -march=native gebaut (AVX2/FMA/BMI2). Ohne diese CPU-Features: SIGILL -> einmal klar ins Log schreiben.
        if (process.platform === 'linux' && !_luraph152CpuChecked) {
            _luraph152CpuChecked = true;
            try {
                const fl = (fs.readFileSync('/proc/cpuinfo', 'utf8').match(/^flags\s*:\s*(.*)$/m) || [])[1] || '';
                const have = ' ' + fl + ' ';
                const miss = ['avx2', 'bmi2', 'fma'].filter(f => !have.includes(' ' + f + ' '));
                if (miss.length && !fs.existsSync(path.join(dir, 'bin', 'luau.portable'))) {
                    console.warn(`[LuraphV15.2] WARNUNG: Host-CPU hat kein ${miss.join('/')} -> bin/luau stürzt mit SIGILL ab. Lege eine mit "python build_luau.py --portable" gebaute bin/luau.portable (+ bin/luau-ast.portable) ab.`);
                }
            } catch (_) {}
        }
        const rt = await ensureLuraph152Runtime(dir);
        if (!rt.ok) return { ok: false, error: rt.error };
        return { ok: true, dir };
    })().catch((e) => { _luraph152Ready = null; return { ok: false, error: se(e.message) }; });
    const res = await _luraph152Ready;
    if (!res.ok) _luraph152Ready = null; // beim nächsten Klick erneut versuchen (z.B. ZIP nachgelegt)
    return res;
}

// Log-/Fehlertexte lesbar machen: NUL-Marker und Heartbeat-Leerzeichen raus, Länge begrenzen.
function cleanLog(text) {
    return String(text || '')
        .replace(/\x00[0-9a-f]*HB\r?\n {100,}\r?\n?/g, '')
        .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '')
        .replace(/[ \t]{40,}/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}
// Holt den echten Grund aus der stderr von deob.js ("[!] ..."-Zeilen), statt der generischen se()-Meldung.
function luraphReason(err) {
    const raw = cleanLog((err && (err.stderr || err.message)) || '');
    const lines = raw.split('\n');
    const bang = [];
    for (let i = 0; i < lines.length; i++) {
        if (/^\[!\]/.test(lines[i])) {
            bang.push(lines[i]);
            for (let j = i + 1; j < lines.length && !/^\[[*!+]\]/.test(lines[j]) && bang.join('\n').length < 900; j++) if (lines[j].trim()) bang.push(lines[j]);
        }
    }
    let msg = bang.join('\n').trim();
    if (!msg) msg = raw.slice(-600);
    msg = msg.replace(/\/(?:home|app|tmp|usr)[^\s"')]*/g, (m) => m.replace(/^.*\//, ''));
    if (/GLIBC|GLIBCXX|not found \(required by|error while loading shared libraries/i.test(msg)) {
        return 'Luau konnte auf diesem Host nicht starten (glibc/libstdc++ zu alt). Das ist ein Deployment-Problem, nicht deine Datei.\n' + msg.slice(0, 500);
    }
    if (/SIGILL|illegal instruction/i.test(msg)) {
        return 'Luau stürzt auf diesem Host mit "illegal instruction" ab: Die CPU unterstützt AVX2/BMI2/FMA nicht, die mitgelieferten Binaries brauchen sie. Die automatische Reparatur hat nicht gegriffen (siehe Bot-Log, Zeilen mit [LuraphV15.2]). Admin: github.com muss erreichbar sein, oder bin/luau.portable per `python build_luau.py --portable` bauen.';
    }
    if (/timed out|ETIMEDOUT/i.test(msg)) return 'Deobfuscation timed out. The file may be too large or complex.';
    return (msg || 'Luraph 15.2 ist fehlgeschlagen (keine Details von deob.js).').slice(0, 900);
}


async function deobfuscateLuraphV152(content, filename) {
    const prep = await prepareLuraphV152();
    if (!prep.ok) return { success: false, error: prep.error };
    const python = await findLphxPython();
    if (!python) return { success: false, error: 'Python 3 wurde auf diesem Host nicht gefunden. Das ist ein Deployment-Problem, kein Problem mit deiner Datei.' };
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'l152_'));
    const tmpInput = path.join(work, 'input.lua');
    const tmpOutput = path.join(work, 'result', 'output.lua');
    try {
        fs.writeFileSync(tmpInput, content, 'latin1');
        const env = { ...process.env, PYTHON_BIN: python };
        try {
            await runProcess(process.execPath, [path.join(prep.dir, 'deob.js'), tmpInput, '-o', tmpOutput, '--timeout', '120', '--budget', '30'], {
                timeout: 420000, maxBuffer: 50 * 1024 * 1024, cwd: prep.dir, env,
            });
        } catch (e) {
            if (!fs.existsSync(tmpOutput)) throw e;
        }
        let output = '';
        try { output = fs.readFileSync(tmpOutput, 'utf8'); } catch (_) {}
        if (!output.trim()) {
            return { success: false, error: 'Luraph 15.2 hat keine Ausgabe erzeugt. Das Script ist evtl. abgeschnitten, game-locked oder keine Luraph-15.2-Datei.' };
        }
        return {
            success: true,
            output,
            stats: { type: 'Luraph v15.2', inputSize: content.length, outputSize: output.length, decodedStrings: cs(output) },
        };
    } catch (err) {
        const reason = luraphReason(err);
        console.error(`[LuraphV15.2] FEHLER: ${reason}`);
        return { success: false, error: reason };
    } finally {
        try { fs.rmSync(work, { recursive: true, force: true }); } catch (_) {}
    }
}


// Optional engines from Deobfuscators.zip — soft-require adapters
async function deobfuscateSoft(modulePath, exportName, content, filename) {
    let mod = null;
    try { mod = require(modulePath); } catch (e) {
        return { success: false, error: `Engine module missing (${modulePath}). Unpack Deobfuscators.zip into deobfuscators/.` };
    }
    const fn = mod && (mod[exportName] || mod.deobfuscate);
    if (typeof fn !== 'function') {
        return { success: false, error: `Engine export ${exportName} not found. Wire the runner for this folder.` };
    }
    try {
        const result = await Promise.resolve(fn(content, filename));
        if (result && result.success === false) return result;
        if (result && typeof result.output === 'string') return result;
        if (typeof result === 'string') return { success: true, output: result };
        return result || { success: false, error: 'Engine returned nothing.' };
    } catch (e) {
        return { success: false, error: (e && e.message) || String(e) };
    }
}
async function deobfuscateEatfuscator(c, f) { return deobfuscateSoft('./deobfuscators/eatfuscator_deob', 'deobfuscate', c, f); }
async function deobfuscateExfuscator(c, f) { return deobfuscateSoft('./deobfuscators/exfuscator_deob', 'deobfuscate', c, f); }
async function deobfuscateXhider(c, f) { return deobfuscateSoft('./deobfuscators/xhider_deob', 'deobfuscate', c, f); }
async function deobfuscateLuast(c, f) { return deobfuscateSoft('./deobfuscators/luast_deob', 'deobfuscate', c, f); }
async function deobfuscateWearedevs(c, f) { return deobfuscateSoft('./deobfuscators/wearedevs_deob', 'deobfuscate', c, f); }
async function deobfuscateAzt(c, f) { return deobfuscateSoft('./deobfuscators/azt_deob', 'deobfuscate', c, f); }
async function deobfuscateMs25(c, f) { return deobfuscateSoft('./deobfuscators/ms25_deob', 'deobfuscate', c, f); }
async function deobfuscateFulcrum(c, f) { return deobfuscateSoft('./deobfuscators/fulcrum_deob', 'deobfuscate', c, f); }

async function deobfuscate(content, filename, obfType, opts = {}) {
    // Always ensure 14.7 bins + zstandard before any Luraph 14.x deob
    if (/^luraphv14[6789]$/.test(String(obfType || ''))) {
        try { ensureLuraph147Bins(); } catch (_) {}
        try { await ensurePipDeps(); } catch (_) {}
    }
    if (String(obfType || '') === 'luraphv151') {
        try { ensureLuraph151Bins(); } catch (_) {}
    }

    const run = () => {
        switch (obfType) {
            case '77fuscator': return deobfuscate77fuscator(content);
            case 'ironbrew2': return deobfuscateIronBrew2(content);
            case 'prometheus': return deobfuscatePrometheus(content, filename);
            case 'luaobfuscator': return deobfuscateLuaObfuscator(content, filename);
            case 'moonsec': return deobfuscateMoonsec(content);
            case 'hercules': return deobfuscateHercules(content);
            case 'clyde': return deobfuscateClyde(content);
            case 'ironveil': return deobfuscateIronveil(content);
            case 'goofyscator': return deobfuscateGoofyscator(content);
            case 'psu': return deobfuscatePsu(content);
    case 'moonveil': return deobfuscateMoonVeil(content, filename, opts);
    case 'eatfuscator': return deobfuscateEatfuscator(content, filename);
    case 'exfuscator': return deobfuscateExfuscator(content, filename);
    case 'xhider': return deobfuscateXhider(content, filename);
    case 'luast': return deobfuscateLuast(content, filename);
    case 'wearedevs': return deobfuscateWearedevs(content, filename);
    case 'azt': return deobfuscateAzt(content, filename);
    case 'ms25': return deobfuscateMs25(content, filename);
    case 'fulcrum': return deobfuscateFulcrum(content, filename);
    case 'luraphv143': return deobfuscateLuraphV143(content, filename);
    case 'luraphv146':
        try { ensureLuraph147Bins(); } catch (_) {}
        return deobfuscateLuraphV14(content, filename);
    case 'luraphv147':
        try { ensureLuraph147Bins(); } catch (_) {}
        return deobfuscateLuraphV14(content, filename);
    case 'luraphv148':
        try { ensureLuraph147Bins(); } catch (_) {}
        return deobfuscateLuraphV14(content, filename);
    case 'luraphv149':
        try { ensureLuraph147Bins(); } catch (_) {}
        return deobfuscateLuraphV14(content, filename);
    case 'luraphv151': return deobfuscateLuraphV151(content, filename);
    case 'luraphv15': return deobfuscateLuraphV15Lphx(content, filename); // 15.0 via lphx.py
    case 'luraphv152': return deobfuscateLuraphV152(content, filename);
            case 'flowauth':
            case 'voltfuscator':
            case 'luawave':
            case 'monkfuscator':
            case 'luarmor':
                return { success: false, error: (typeof VERSION_SOON_TEXT !== 'undefined' ? VERSION_SOON_TEXT : 'Adding it soon Please wait💜') };
            case 'luraphdumper':
                return deobfuscateLuraphDumperFallback(content, filename);
            default: return { success: false, error: 'Unknown or unsupported obfuscator type.' };
        }
    };
    const applyPost = (result) => {
        if (result && result.success) {
            if ((result.output == null || result.output === '') && typeof result.code === 'string') {
                result.output = result.code;
            }
            if (typeof result.output === 'string' && result.output.trim()) {
                result.output = postProcessLua(result.output, { engine: obfType });
                if (result.stats) result.stats.outputSize = Buffer.byteLength(result.output, 'utf8');
                else result.stats = { outputSize: Buffer.byteLength(result.output, 'utf8'), inputSize: (content && content.length) || 0 };
            }
        }
        return result;
    };
    if (!DEOBFUSCATORS[obfType]) return applyPost(await Promise.resolve(run()));
    try {
        await new Promise((resolve) => setImmediate(resolve));
        return applyPost(await engineQueue.run(run));
    } catch (err) {
        if (err && err.code === 'QUEUE_FULL') {
            return { success: false, error: DEOB_BUSY_TEXT };
        }
        throw err;
    }
}

function cs(output) {
    const decodedStrings = [];
    const strPattern = /"([A-Za-z][A-Za-z0-9_ .,!?]{3,40})"/g;
    let m;
    while ((m = strPattern.exec(output)) !== null) {
        if (!decodedStrings.includes(m[1]) && decodedStrings.length < 20) decodedStrings.push(m[1]);
    }
    return decodedStrings;
}
function slc(output) {
    return output.split('\n').filter(l => !l.trim().startsWith('--')).join('\n').trim();
}

async function deobfuscatePrometheus(content, filename) {

    let thin = null;
    const inProcess = (detect) => {
        const { deobfuscate } = require('./deobfuscators/ProstoneDeobf/src/index');
        const output = deobfuscate(content, { name: filename || 'chunk', detect }).code;
        if (!output || !output.trim()) return null;
        return {
            success: true,
            output: slc(output),
            stats: { type: 'Prometheus', inputSize: content.length, outputSize: output.length, decodedStrings: cs(output) },
        };
    };

    for (const detect of [true, false]) {
        let r = null;
        try { r = inProcess(detect); } catch (_) {  }
        if (r && r.output.length > 20) return r;
        if (r && !thin) thin = r;
    }
    const tmpDir = os.tmpdir();

    const timestamp = Date.now() + '_' + Math.random().toString(36).slice(2, 8);
    const tmpInput = path.join(tmpDir, `prom_${timestamp}_input.lua`);
    const tmpOutput = path.join(tmpDir, `prom_${timestamp}_output.lua`);
    const pdeobfPath = path.join(__dirname, 'deobfuscators', 'ProstoneDeobf', 'bin', 'pdeobf.js');

    try {
        fs.writeFileSync(tmpInput, content, 'utf8');
        const runPdeobf = (extraArgs=[]) => runProcess(process.execPath, [pdeobfPath, tmpInput, '-o', tmpOutput, ...extraArgs], { timeout: 180000, maxBuffer: 50 * 1024 * 1024 });
        try {
            await runPdeobf([]);
        } catch (e) {
            const msg = e.stderr ? e.stderr.toString() : e.message;
            if (msg.includes('not prometheus') || msg.includes('NotPrometheus')) {
                await runPdeobf(['--force']);
            } else throw e;
        }

        let output;
        try { output = fs.readFileSync(tmpOutput, 'utf8'); } catch (_) {
            try { fs.unlinkSync(tmpInput); } catch (_) {}
            return thin || { success: false, error: 'Deobfuscator produced no output file.' };
        }

        const decodedStrings = cs(output);

        try { fs.unlinkSync(tmpInput); } catch (_) {}
        try { fs.unlinkSync(tmpOutput); } catch (_) {}

        if (!output.trim()) {
            return thin || { success: false, error: 'The deobfuscator ran but produced an empty file, so there is nothing to show. The script may be truncated or may not be Prometheus output.' };
        }
        return { success: true, output, stats: { type: 'Prometheus', inputSize: content.length, outputSize: output.length, decodedStrings } };
    } catch (err) {
        try { fs.unlinkSync(tmpInput); } catch (_) {}
        try { fs.unlinkSync(tmpOutput); } catch (_) {}
        if (thin) return thin;
        console.error(`[Prometheus] ${rp(err.stack || err.message)}`);
        if (err.stderr) console.error(err.stderr.toString().slice(0,2000));
        return { success: false, error: err.code === 'MODULE_NOT_FOUND' ? `MODULE_NOT_FOUND: ${rp(err.message.split('\n')[0])}` : se(err.message + (err.stderr ? '\n'+err.stderr.toString().slice(0,500) : '')) };
    }
}

const LUAOBF_REASONS = {
    not_luaobfuscator: 'This does not look like LuaObfuscator.com output, so the LuaObfuscator engine has nothing to undo. Try one of the other engines.',
    unknown_family: 'This resembles LuaObfuscator.com output but not a variant this engine knows.',
    'incomplete_evil:missing_lol_or_wrap': 'This looks like LuaObfuscator "chaotic evil" output with parts missing \u2014 the paste is probably truncated.',
    'incomplete_evil:missing_vm_shape': 'This looks like LuaObfuscator "chaotic evil" output, but its VM is not in a shape this engine recognises.',
    'incomplete_evil:missing_xor_bootstrap': 'This looks like LuaObfuscator "chaotic evil" output but the string-decoder bootstrap is missing \u2014 the paste is probably truncated.',
    'incomplete_good:missing_bootstrap': 'This looks like LuaObfuscator "chaotic good" output but its bootstrap is missing \u2014 the paste is probably truncated.',
    'incomplete_good:missing_xor': 'This looks like LuaObfuscator "chaotic good" output but the XOR string decoder is missing \u2014 the paste is probably truncated.',
    'invalid_good:vm_double_reader': 'This LuaObfuscator "chaotic good" script has two bytecode readers, which this engine cannot untangle.',
};
function luaobfReason(raw) {
    const code = String(raw || '').replace(/^det:/, '');
    if (LUAOBF_REASONS[code]) return LUAOBF_REASONS[code];
    if (code.startsWith('invalid_syntax:')) {
        return 'The script is not syntactically complete Lua (' + code.slice('invalid_syntax:'.length).replace(/_/g, ' ') + '), so it was most likely truncated when it was copied. Upload the whole file instead of pasting it.';
    }
    return null;
}

async function deobfuscateLuaObfuscator(content, filename) {

    let thin = null;
    try {
        const { deobf } = require('./deobfuscators/LuaObf-Deobf/deobf');
        const result = deobf(content, { log: false });
        const output = (result.reconstructed || result.lifted || result.disasm || '').replace(/^\uFEFF/, '');
        if (output && output.trim()) {
            const r = {
                success: true,
                output: slc(output),
                stats: { type: 'LuaObfuscator', inputSize: content.length, outputSize: output.length, decodedStrings: cs(output) },
            };
            if (r.output.length > 20) return r;
            thin = r;
        }
    } catch (e) {

        if (typeof e.message === 'string' && e.message.startsWith('det:')) {
            const reason = luaobfReason(e.message);
            if (reason) return { success: false, error: reason };
        }
    }
    const tmpDir = os.tmpdir();
    const timestamp = Date.now() + '_' + Math.random().toString(36).slice(2, 8);
    const tmpInput = path.join(tmpDir, `luaobf_${timestamp}_input.lua`);
    const tmpOutput = path.join(tmpDir, `luaobf_${timestamp}_output.lua`);
    const deobfPath = path.join(__dirname, 'deobfuscators', 'LuaObf-Deobf', 'index.js');

    try {
        fs.writeFileSync(tmpInput, content, 'utf8');
        await runProcess(process.execPath, [deobfPath, tmpInput, '--out', tmpOutput], { timeout: 60000, maxBuffer: 50 * 1024 * 1024 });

        let output;
        try { output = fs.readFileSync(tmpOutput, 'utf8'); } catch (_) {
            try { fs.unlinkSync(tmpInput); } catch (_) {}
            return thin || { success: false, error: 'Deobfuscator produced no output file.' };
        }

        const decodedStrings = cs(output);

        try { fs.unlinkSync(tmpInput); } catch (_) {}
        try { fs.unlinkSync(tmpOutput); } catch (_) {}

        if (!output.trim()) {
            return thin || { success: false, error: 'The deobfuscator ran but produced an empty file, so there is nothing to show. The script may be truncated or may not be LuaObfuscator output.' };
        }
        return { success: true, output, stats: { type: 'LuaObfuscator', inputSize: content.length, outputSize: output.length, decodedStrings } };
    } catch (err) {
        try { fs.unlinkSync(tmpInput); } catch (_) {}
        try { fs.unlinkSync(tmpOutput); } catch (_) {}
        if (thin) return thin;
        console.error(`[LuaObfuscator] ${rp(err.stack || err.message)}`);
        if (err.stderr) console.error(err.stderr.toString().slice(0,2000));        return { success: false, error: err.code === 'MODULE_NOT_FOUND' ? `MODULE_NOT_FOUND: ${rp(err.message.split('\n')[0])}` : se(err.message + (err.stderr ? '\n'+err.stderr.toString().slice(0,500) : '')) };
    }
}

try {
    const checkFiles = [
        'deobfuscators/ProstoneDeobf/src/index.js',
        'deobfuscators/ProstoneDeobf/src/lua/parser.js',
        'deobfuscators/LuaObf-Deobf/deobf.js',
        'deobfuscators/LuaObf-Deobf/Utils/io.js',
        'deobfuscators/77fuscatorDeobf/deobfuscator.dll',
        'deobfuscators/IronBrew2Deobf/ib2bot-main/ib2deobf/LuaAnalysis.Ironbrew2.dll',
        'deobfuscators/MoonsecDeobf/bin/Release/net8.0/MoonsecDeobfuscator.dll',
        'deobfuscators/MoonsecDeobf/bin/Release/net8.0/runtimes/linux-x64/native/liblua54.so',
        'deobfuscators/HerculesDeobf/hercules/deobfhercules_fixed/deobfhercules.py',
        'deobfuscators/clyde_static_deob.js',
        'deobfuscators/clyde/regskel.js',
        'deobfuscators/ironveil_deob.js',
        'deobfuscators/IronveilV1/deobfuscator/index.js',
    ];
    let missing = 0;
    for (const f of checkFiles) {
        const ok = fs.existsSync(path.join(__dirname, f));
        if (!ok) missing++;
        console.log(`[diag] ${f}: ${ok ? 'OK' : 'MISSING'}`);
    }
    if (missing) {
        console.warn(`[diag] ${missing} engine file(s) missing. On Render this usually means the files are not tracked by git, so \`COPY . .\` never sees them - check .gitignore.`);
    }
    console.log(`[diag] node ${process.version} platform ${process.platform}`);
} catch (e) { console.warn('[diag] failed', e.message); }

try {
    const bl = db();
    if (bl.fileError) {
        console.error(`[security] ${bl.file} did not load: ${bl.fileError}`);
        console.error(`[security] only the ${bl.builtin} built-in hosts are blocked. Fix the file - the address filter still holds, but named hosts will not be refused.`);
    } else {
        console.log(`[security] blocklist: ${bl.fileEntries} entries from ${bl.file} + ${bl.builtin} built-in `
            + `=> ${bl.domains} domains, ${bl.labels} labels, ${bl.tlds} TLDs, ${bl.ips} IPs (${bl.dropped} unusable entries ignored)`);
    }
} catch (e) {
    console.error('[security] blocklist failed to load:', e.message);
}

const DEOBFUSCATORS = {
    '77fuscator':  { label: '77fuscator',    emoji: '77' },
    ironbrew2:     { label: 'IronBrew2',     emoji: 'Ib' },
    prometheus:    { label: 'Prometheus',    emoji: 'Pr' },
    luaobfuscator: { label: 'LuaObfuscator', emoji: 'Lo' },
    moonsec:       { label: 'MoonSec V3',    emoji: 'M' },
    hercules:      { label: 'Hercules',       emoji: 'H' },
    clyde:         { label: 'Clyde',          emoji: 'C' },
    ironveil:      { label: 'Ironveil V1',     emoji: 'Iv' },
    goofyscator:   { label: 'Goofyscator',     emoji: 'G' },
    psu:           { label: 'PSU v4/v4.5',     emoji: 'S' },
    moonveil:      { label: 'MoonVeil 2.x',    emoji: 'MV' },
    eatfuscator:   { label: 'Eatfuscator',     emoji: 'E' },
    exfuscator:    { label: 'ExFuscator',      emoji: 'X' },
    xhider:        { label: 'XHider',          emoji: 'Xh' },
    luast:         { label: 'Luast',           emoji: 'Lu' },
    wearedevs:     { label: 'WeAreDevs',       emoji: 'W' },
    azt:           { label: 'AZT',             emoji: 'A' },
    ms25:          { label: '25ms',            emoji: '25' },
    fulcrum:       { label: 'Fulcrum',         emoji: 'F' },
    // Coming soon / premium tooling buttons
    luraphdumper:  { label: 'Luraph Dumper',  emoji: 'Ld', premium: true, soon: false, fallback: true },
    flowauth:      { label: 'FlowAuth',       emoji: 'Fa', soon: true },
    voltfuscator:  { label: 'Voltfuscator',   emoji: 'Vf', soon: true },
    luawave:       { label: 'Luawave',        emoji: 'Lw', soon: true },
    monkfuscator:  { label: 'Monkfuscator',   emoji: 'Mk', soon: true },
    luarmor:       { label: 'Luarmor',        emoji: 'Lr', soon: true },
    luraphv143:    { label: 'Luraph v14.3',    emoji: 'L3' },
    luraphv146:    { label: 'Luraph v14.6',    emoji: 'L6' },
    luraphv147:    { label: 'Luraph v14.7',    emoji: 'L7' },
    luraphv148:    { label: 'Luraph v14.8',    emoji: 'L8' },
    luraphv149:    { label: 'Luraph v14.9',    emoji: 'L9' },
    luraphv151:    { label: 'Luraph v15.1',   emoji: 'L1' },
    luraphv15:     { label: 'Luraph v15',     emoji: 'L' },
    luraphv152:    { label: 'Luraph v15.2',   emoji: 'L2' },
};

const DEOB_PER_ROW = 5;
const DEOB_MAX_ROWS = 4;
const DEOB_PAGE_SIZE = DEOB_PER_ROW * DEOB_MAX_ROWS;

const DEOB_TYPES = Object.keys(DEOBFUSCATORS);
const DEOB_BUSY_TEXT = 'The deobfuscators are all busy right now. Give it a few seconds and press the button again.';

function isEngineSoon(type) {
    const m = DEOBFUSCATORS[type];
    return !!(m && m.soon);
}
function isEnginePremium(type) {
    const m = DEOBFUSCATORS[type];
    return !!(m && m.premium);
}


// ---------------------------------------------------------------- Version picker
// Main menu: one button per family (e.g. "Luraph"). Versions show after the family is chosen.
// `type` = wired engine. Without `type` = not ready yet -> "Adding it soon".
const VERSION_SOON_TEXT = 'Adding it soon Please wait💜';
const VERSION_FAMILIES = {
    luraph: { label: 'Luraph', versions: [
        { v: '14.0' }, { v: '14.1' }, { v: '14.2' }, { v: '14.3', type: 'luraphv143' }, { v: '14.4' }, { v: '14.5' },
        { v: '14.6', type: 'luraphv146' }, { v: '14.7', type: 'luraphv147' },
        { v: '14.8', type: 'luraphv148' }, { v: '14.9', type: 'luraphv149' },
        { v: '15.0', type: 'luraphv15' }, { v: '15.1', type: 'luraphv151' }, { v: '15.2', type: 'luraphv152' },
    ] },
    ironbrew: { label: 'IronBrew', versions: [
        { v: 'v1' }, { v: 'v2' }, { v: 'v3', type: 'ironbrew2' },
    ] },
    moonsec: { label: 'MoonSec', versions: [
        { v: 'v1' }, { v: 'v2', type: 'moonsec' }, { v: 'v3', type: 'moonsec' },
    ] },
    moonveil: { label: 'MoonVeil', versions: [
        { v: 'v1.4.5' }, { v: 'v2', type: 'moonveil' },
    ] },
};

function familyOfType(type) {
    for (const [key, fam] of Object.entries(VERSION_FAMILIES)) {
        if (fam.versions.some(v => v.type === type)) return key;
    }
    return null;
}
function menuKeyOfType(type) {
    const fam = familyOfType(type);
    return fam ? `fam:${fam}` : type;
}
// Main menu: engines in a family collapse into one button
const DEOB_MENU = (() => {
    const seen = new Set();
    const out = [];
    for (const type of DEOB_TYPES) {
        const fam = familyOfType(type);
        const key = fam ? `fam:${fam}` : type;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ key, type, fam });
    }
    return out;
})();
function menuLabel(entry) {
    return entry.fam ? VERSION_FAMILIES[entry.fam].label : deobLabel(entry.type);
}
function menuCustomId(entry, messageId) {
    return entry.fam ? `deobfam:${entry.fam}:${messageId}` : `deob:${entry.type}:${messageId}`;
}

function deobPageCount() {
    return Math.max(1, Math.ceil(DEOB_MENU.length / DEOB_PAGE_SIZE));
}

function deobLabel(type) {
    const meta = DEOBFUSCATORS[type];
    return (meta && meta.label) || type;
}

function cached0Name(interaction, messageId) {
    const c = fileCache.get(messageId) || fileCache.get(`fetch:${messageId}`);
    if (c && c.filename) return c.filename;
    return 'your script';
}

const CACHE_TTL_MS = 5400000;

function expireLater(cache, id) {
    const timer = setTimeout(() => cache.delete(id), CACHE_TTL_MS);
    if (typeof timer.unref === 'function') timer.unref();
}

const fileCache = cbc({ maxBytes: 64 * 1024 * 1024, maxEntries: 200, ttlMs: CACHE_TTL_MS });
function cleanupCache(id) { expireLater(fileCache, id); }

const outputCache = cbc({ maxBytes: 64 * 1024 * 1024, maxEntries: 200, ttlMs: CACHE_TTL_MS });
function cleanupOutputCache(id) { expireLater(outputCache, id); }

const loaderCache = cbc({ maxBytes: 10 * 1024 * 1024, maxEntries: 400, ttlMs: CACHE_TTL_MS });
function cleanupLoaderCache(id) { expireLater(loaderCache, id); }

const dumpCache = cbc({ maxBytes: 32 * 1024 * 1024, maxEntries: 120, ttlMs: CACHE_TTL_MS });
function cleanupDumpCache(id) { expireLater(dumpCache, id); }
const constDumpCache = cbc({ maxBytes: 32 * 1024 * 1024, maxEntries: 120, ttlMs: CACHE_TTL_MS });
function cleanupConstDumpCache(id) { expireLater(constDumpCache, id); }

async function makePastefyLink(text, title) {
    const body = ss(String(text || ''));
    if (!body.trim()) return null;
    if (body.length > 2 * 1024 * 1024) return null;
    try {
        const res = await fetch('https://pastefy.app/api/v2/paste', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title: title || 'oblivion output', content: body, visibility: 'UNLISTED', encrypted: false }),
            signal: AbortSignal.timeout(15000),
        });
        if (!res.ok) return null;
        const data = await res.json().catch(() => null);
        const paste = data && (data.paste || data.data || data);
        const id = paste && paste.id;
        return id ? `https://pastefy.app/${id}/raw` : null;
    } catch (_) {
        return null;
    }
}

const deobLimiter = crl({ capacity: 6, refillMs: 60000, name: 'deobfuscate' });
const fetchLimiter = crl({ capacity: 8, refillMs: 60000, name: 'fetch' });
const dumpLimiter = crl({ capacity: 3, refillMs: 120000, name: 'dump' });
const condumpLimiter = crl({ capacity: 3, refillMs: 120000, name: 'condump' });
const detectLimiter = crl({ capacity: 12, refillMs: 60000, name: 'detect' });
const engineQueue = cwq({ width: 2, maxWaiting: 8, name: 'engine' });

const MAX_SCRIPT_BYTES = 8 * 1024 * 1024;

function describeBytes(n) {
    const bytes = Number(n) || 0;
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${bytes} bytes`;
}

function flattenWhitespace(text) {
    return String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
}

function safeAttachmentName(name) {
    const base = String(name || 'script.lua').split(/[\\/]/).pop();
    const cleaned = base.replace(/[^\w.\-]+/g, '_').replace(/^\.+/, '').slice(0, 80);
    return cleaned || 'script.lua';
}

function humanWait(ms) {
    const seconds = Math.max(1, Math.ceil(ms / 1000));
    if (seconds < 90) return `${seconds} second${seconds === 1 ? '' : 's'}`;
    const minutes = Math.ceil(seconds / 60);
    return `${minutes} minute${minutes === 1 ? '' : 's'}`;
}

async function limitOk(interaction, limiter, cost = 1) {
    const verdict = limiter.take(interaction.user.id, cost);
    if (verdict.ok) return true;
    const message = `Slow down a moment - try again in ${humanWait(verdict.retryAfterMs)}. `
        + 'This bot is free and shared, so each person gets a limited number of runs per minute.';
    try {
        if (interaction.deferred || interaction.replied) await interaction.editReply({ content: message });
        else await interaction.reply({ content: message, ephemeral: true });
    } catch (_) {}
    return false;
}

const LOADER_MAX_HOPS = 3;

function urlFilename(url) {
    const m = String(url).split(/[?#]/)[0].match(/([^/]+\.(?:lua|luau|txt))$/i);
    if (!m) return null;
    let name = m[1];
    try { name = decodeURIComponent(name); } catch (_) {}
    return name.replace(/[^\w.-]+/g, '_').slice(0, 60);
}

const LUA_KEYWORDS = new Set(['and', 'break', 'do', 'else', 'elseif', 'end', 'false', 'for', 'function',
    'goto', 'if', 'in', 'local', 'nil', 'not', 'or', 'repeat', 'return', 'then', 'true', 'until',
    'while', 'continue', 'self']);

function looksPlain(src) {
    const s = String(src || '');
    if (s.length < 40) return false;

    if (s.split('\n').some(l => l.length > 400)) return false;
    if (/(?:\\\d{1,3}){3,}/.test(s)) return false;
    if ((s.match(/\\\d{2,3}/g) || []).length > 20) return false;
    if (/\\x[0-9a-f]{2}(?:\\x[0-9a-f]{2}){2,}/i.test(s)) return false;

    if (/obfuscat(?:ed|or)\s*(?:by|:)|luaobfuscator\.com|moonsec|ironbrew|prometheus\s*obfuscator/i.test(s)) return false;

    const identifiers = (s.match(/[A-Za-z_][A-Za-z0-9_]*/g) || []).filter(w => !LUA_KEYWORDS.has(w));
    if (identifiers.length < 8) return false;

    const junk = identifiers.filter(w => /^_*[A-Za-z]{1,3}_*\d+_*$/.test(w)).length;
    return junk / identifiers.length < 0.25;
}

function notScriptReason(body) {
    const s = String(body || '');
    const head = s.replace(/^﻿/, '').trimStart();
    if (/^(?:<!DOCTYPE|<html|<head|<\?xml|<!--)/i.test(head)) {
        return 'the link returns a web page, not a script';
    }
    if (s.length < 400) {

        if (/^\s*\{?\s*"?(?:error|message|detail)"?\s*[:=]/i.test(head)) return 'the link returns an error, not a script';
        if (/^\s*\d{3}\b|\b(?:not found|forbidden|unauthorized|bad gateway|rate limit|too many requests|access denied)\b/i.test(head)) {
            return `the link returns "${head.split('\n')[0].slice(0, 60).trim()}" instead of a script`;
        }
        if (!/[=({;]/.test(s)) return 'the link returns text that is not Lua at all';
    }
    return null;
}

async function resolveLoader(content, filename) {
    const hops = [];
    let cur = content;
    let name = filename;

    for (let hop = 0; hop < LOADER_MAX_HOPS; hop++) {
        const info = detectLoader(cur);
        if (!info.isPureLoader || info.fetchable.length === 0) {
            return { content: cur, filename: name, hops, loader: info };
        }
        let body = null;
        for (const url of info.fetchable.slice(0, 3)) {
            let res = null;
            try { res = await fetchUrl(url, MAX_SCRIPT_BYTES); } catch (_) {}
            if (res && res.ok && res.body && res.body.trim().length > 0) {
                const bad = notScriptReason(res.body);
                if (bad) { hops.push({ url, ok: false, reason: bad }); continue; }
                hops.push({ url, ok: true, size: res.body.length });
                body = res.body;
                name = urlFilename(url) || name;
                break;
            }

            hops.push({ url, ok: false, reason: (res && res.reason) || null, blocked: !!(res && res.blocked) });
        }
        if (body === null) return { content: cur, filename: name, hops, loader: info, stuck: true };
        cur = body;
    }

    return { content: cur, filename: name, hops, loader: detectLoader(cur) };
}

function buildErrorContainer(error, title = 'FAILED!', engineType = null) {
    const container = new ContainerBuilder().setAccentColor(THEME.err);
    const head = engineType ? deobFailTitle(engineType) : `### ${E.error}  ${title}`;
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
        `${head}\n**error ›** \`${inlineSafe(flattenWhitespace(error), 900)}\``
    ));
    return { components: [container] };
}

function loaderUrlRow(urls, key, primary, label) {
    const row = new ActionRowBuilder();
    urls.slice(0, 3).forEach((u, i) => {
        const base = label || 'Fetch';
        row.addComponents(
            new ButtonBuilder()
                .setCustomId(`loadurl:${key}:${i}`)
                .setLabel(urls.length > 1 ? `${base} #${i + 1}` : `${base} & Deobfuscate`)
                .setStyle(i === 0 && primary ? ButtonStyle.Primary : ButtonStyle.Secondary),
        );
    });
    return row;
}

function buildLoaderMessage(info, filename, key, opts = {}) {
    const container = new ContainerBuilder().setAccentColor(THEME.err);
    const how = [...info.fetchKinds.slice(0, 2), ...info.execKinds.slice(0, 2)].join(' + ') || 'runtime loading';
    const blockedSet = new Set((info.blocked || []).map(b => b.url));

    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
                `### ✖  Loader Detected${opts.fetchFailed ? ' - Fetch Failed' : ''}\n` +
                `**file ›** \`${inlineSafe(filename, 120)}\`\n**uses ›** \`${how}\``
            ));
    container.addSeparatorComponents(new SeparatorBuilder());

    let body = 'This is a **loader**, not an obfuscated script. It downloads the real script while it runs and executes that, ' +
        'so there is nothing in this file to deobfuscate - the obfuscated code lives at the link.';
    if (info.localLoader) {
        body = 'This is a **loader**, not an obfuscated script. It reads the real script from your executor\'s own files ' +
            '(`readfile`) or from a Roblox asset id, so there is no link to follow. Find the file it reads (or the asset\'s ' +
            'source) and upload **that** instead.';
    } else if (opts.fetchFailed) {
        body += '\n\n' + (opts.fetchReason

            ? `I tried to download it and ${opts.fetchReason}. Open the link yourself, save what it returns, and upload that file.`
            : 'I tried to download it and could not - the link is dead, rate-limited, or key-locked. ' +
              'Open it yourself, save what it returns, and upload that file.');
    }
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(body));

    const shown = info.fetchable.length ? info.fetchable : info.urls.filter(u => !blockedSet.has(u));
    if (shown.length) {
        container.addSeparatorComponents(new SeparatorBuilder());
        container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
            `**Script URL${shown.length > 1 ? 's' : ''}:**\n` + shown.slice(0, 3).map(u => `\`${inlineSafe(u, 300)}\``).join('\n')
        ));
    }

    if (info.blocked && info.blocked.length) {
        container.addSeparatorComponents(new SeparatorBuilder());
        container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
            `**✖ ${info.blocked.length === 1 ? 'One link in this file is blocked' : `${info.blocked.length} links in this file are blocked`}:**\n`
            + info.blocked.slice(0, 3).map(b => `\`${inlineSafe(b.url, 200)}\`\n> ${inlineSafe(b.reason, 200)}`).join('\n')
            + '\n\nI will not download those. A loader that points at an IP grabber or a webhook is not fetching a script - '
            + 'it is collecting whoever runs it. Do not run this file.'
        ));
    }

    if (info.fetchable.length) {
        loaderCache.set(key, { urls: info.fetchable.slice(0, 3), filename });
        cleanupLoaderCache(key);
        container.addActionRowComponents(
            loaderUrlRow(info.fetchable, key, true, opts.fetchFailed ? 'Retry' : 'Fetch'),
        );
    }
    return { components: [container] };
}

function buildDetectionMessage(detection, content, filename, messageId) {
    const container = new ContainerBuilder().setAccentColor(THEME.load);
    const isDetected = detection.type !== 'unknown';

    const reasonLines = [];
    if (isDetected) {
        const det = detection.detection || {};
        const pick = reasonOf(det);
        if (pick) reasonLines.push(pick);
    }

    let headerText;
    if (!isDetected) {
        headerText = '**Detection:** Unknown obfuscator';
    } else {
        const meta = DEOBFUSCATORS[detection.type];
        const when = detection.watermark ? '**Watermark found**' : '';
        const conf = detection.confidence === 'high' ? 'high confidence'
            : detection.confidence === 'medium' ? 'medium confidence' : 'weak match';
        headerText = `**Detected:** ${meta ? meta.label : detection.type} (score ${detection.score})\n**Confidence:** ${conf}${when ? ' - ' + when : ''}`;
        if (detection.alternatives && detection.alternatives.length) {
            const alts = detection.alternatives.map(t => (DEOBFUSCATORS[t] || {}).label || t).join(', ');
            headerText += `\n**Possible alternatives:** ${alts}`;
        }
    }

    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
                `### ${E.check}  Scan Result\n${headerText}\n**file ›** \`${inlineSafe(filename, 120)}\``
            ));

    if (reasonLines.length) {
        container.addSeparatorComponents(new SeparatorBuilder());
        container.addTextDisplayComponents(new TextDisplayBuilder().setContent(reasonLines.join('\n')));
    }
    if (isDetected) {
        container.addSeparatorComponents(new SeparatorBuilder());
        container.addTextDisplayComponents(new TextDisplayBuilder().setContent('Run the recommended deobfuscator:'));
        const row = new ActionRowBuilder();
        row.addComponents(
            new ButtonBuilder().setCustomId(`deob:${detection.type}:${messageId}`).setLabel('Deobfuscate').setStyle(ButtonStyle.Primary),
            new ButtonBuilder().setCustomId(`copy:${messageId}`).setLabel('Copy Script').setStyle(ButtonStyle.Secondary),
        );
        container.addActionRowComponents(row);
    }
    return { components: [container] };
}

function reasonOf(detection) {
    if (!detection || typeof detection !== 'object') return null;
    const arr = detection.reasons || detection.matches || detection.signatures
        || detection.notes || detection.hits;
    if (Array.isArray(arr) && arr.length) {
        return '**Matches seen:**\n' + arr.slice(0, 5).map((m) => {
            if (typeof m === 'string') return `- \`${inlineSafe(m, 120)}\``;
            const label = m.name || m.key || m.pattern || m.reason || JSON.stringify(m);
            return `- \`${inlineSafe(String(label), 120)}\``;
        }).join('\n');
    }
    return null;
}

function buildSelectionMessage(detection, filename, messageId, notes = [], extraRow = null, page = 0, meta = {}) {
    detection = detection && typeof detection === 'object' ? detection : { type: 'unknown', alternatives: [] };
    if (typeof detection.type !== 'string') detection.type = 'unknown';
    const isDetected = detection.type !== 'unknown' && !!DEOBFUSCATORS[detection.type];
    const detectedLabel = deobLabel(detection.type);

    const score = (detection.score != null ? detection.score
        : (detection.detection && detection.detection.score) != null ? detection.detection.score : 0);
    const container = new ContainerBuilder().setAccentColor(THEME.load);

    let headerText;
    if (!isDetected) {
        headerText = '**Detection:** Unknown obfuscator\nPick one below to try.';
    } else if (detection.confidence === 'low') {
        const alts = (detection.alternatives || []).map(t => DEOBFUSCATORS[t] ? DEOBFUSCATORS[t].label : null).filter(Boolean);
        headerText = `**Best guess:** ${detectedLabel} (score ${score} - weak match)\n`
            + (alts.length ? `**Also possible:** ${alts.join(', ')}\n` : '')
            + 'This one barely matched, so it may well be a different obfuscator - or one I do not support yet.';
    } else {
        headerText = `**Detected:** ${detectedLabel} (score ${score}${detection.watermark ? ', watermark found' : ''})\n`
            + `**Recommended:** ${detectedLabel}`
            + (detection.confidence === 'medium' ? '\nThe match is not strong - if it fails, try another engine below.' : '');
    }

    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
                `### ${E.check}  Sample analyzed\n${headerText}\n**file ›** \`${inlineSafe(filename, 120)}\``
            ));
    if (meta && meta.content != null) {
        container.addSeparatorComponents(new SeparatorBuilder());
        container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
            '**Preview (first 5 lines):**\n' + previewBlock(meta.content) + '\n' + footerLine('Analyzed', meta.elapsed)
        ));
    }
    if (notes.length) {
        container.addSeparatorComponents(new SeparatorBuilder());
        container.addTextDisplayComponents(new TextDisplayBuilder().setContent(notes.join('\n')));
    }
    container.addSeparatorComponents(new SeparatorBuilder());

    const pages = deobPageCount();
    page = clampDeobPage(pages, page);
    const pageTypes = DEOB_MENU.slice(page * DEOB_PAGE_SIZE, (page + 1) * DEOB_PAGE_SIZE);
    const detKey = isDetected ? menuKeyOfType(detection.type) : null;

    if (isDetected) {
        const hit = DEOB_MENU.find(e => e.key === detKey);
        if (hit) {
            const rest = pageTypes.filter(e => e.key !== detKey);
            rest.unshift(hit);
            for (let i = pageTypes.length - 1; i >= 0; i--) pageTypes[i] = rest[i];
        }
    }

    const title = pages > 1
        ? `Select a deobfuscator to run (page ${page + 1}/${pages}):`
        : 'Select a deobfuscator to run:';
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(title));

    for (let i = 0; i < pageTypes.length; i += DEOB_PER_ROW) {
        const row = new ActionRowBuilder();
        for (const entry of pageTypes.slice(i, i + DEOB_PER_ROW)) {
            const isRecommended = isDetected && entry.key === detKey;
            row.addComponents(
                new ButtonBuilder()
                    .setCustomId(menuCustomId(entry, messageId))
                    .setLabel(menuLabel(entry))
                    .setStyle(isRecommended ? ButtonStyle.Primary : ButtonStyle.Secondary),
            );
        }
        container.addActionRowComponents(row);
    }
    if (pages > 1) {
        const nav = new ActionRowBuilder();
        if (page > 0) {
            nav.addComponents(new ButtonBuilder()
                .setCustomId(`deobpage:${page - 1}:${messageId}`)
                .setLabel('Back')
                .setStyle(ButtonStyle.Secondary));
        }
        if (page < pages - 1) {
            nav.addComponents(new ButtonBuilder()
                .setCustomId(`deobpage:${page + 1}:${messageId}`)
                .setLabel('Next')
                .setStyle(ButtonStyle.Secondary));
        }
        if (nav.components.length) container.addActionRowComponents(nav);
    }
    if (extraRow) container.addActionRowComponents(extraRow);
    return { components: [container] };
}

function clampDeobPage(pages, page) {
    const raw = Number(page);
    if (!Number.isFinite(raw) || raw < 0) return 0;
    return Math.min(Math.floor(raw), pages - 1);
}

function buildVersionPicker(famKey, messageId) {
    const fam = VERSION_FAMILIES[famKey];
    const container = new ContainerBuilder().setAccentColor(THEME.load);
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
        `### ${fam.label} - pick a version\nSelect the ${fam.label} version of your script.`
    ));
    container.addSeparatorComponents(new SeparatorBuilder());
    for (let i = 0; i < fam.versions.length; i += DEOB_PER_ROW) {
        const row = new ActionRowBuilder();
        fam.versions.slice(i, i + DEOB_PER_ROW).forEach((ver, k) => {
            row.addComponents(
                new ButtonBuilder()
                    .setCustomId(`deobv:${famKey}:${i + k}:${messageId}`)
                    .setLabel(ver.v)
                    .setStyle(ButtonStyle.Secondary),
            );
        });
        container.addActionRowComponents(row);
    }
    return { components: [container] };
}

function buildProcessingMessage(chosenType) {
    const label = deobLabel(chosenType);
    return buildStepsCard('Devirtualizing', `**${label}** is on it - give it a moment.`,
        ['Loading engine', 'Devirtualizing', 'Cleaning output'], 1);
}

function buildResultMessage(result, filename, chosenType, loaderKey, pasteUrl, elapsedMs) {
    const metaLabel = deobLabel(chosenType);
    const outputName = safeAttachmentName(filename).replace(/\.lua[iu]?$/i, '.deobfuscated.lua');
    const output = result.output;
    const stats = result.stats || {};
    const inSize = Number(stats.inputSize) || 0;
    const outSize = Number(stats.outputSize) || Buffer.byteLength(output, 'utf8');
    const container = new ContainerBuilder().setAccentColor(THEME.ok);

    const reduction = inSize > 0 && outSize > 0
        ? `${((1 - outSize / inSize) * 100).toFixed(1)}%`
        : 'N/A';

    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
        deobSuccessTitle(chosenType) + '\n' +
        `**Engine:** ${stats.type || metaLabel}\n` +
        `**Input:** ${(inSize / 1024).toFixed(1)}KB  |  **Output:** ${(outSize / 1024).toFixed(1)}KB  |  **Reduction:** ${reduction}` +
        (result.partial ? '\n-# mode: runtime trace' : '')
    ));
    container.addSeparatorComponents(new SeparatorBuilder());

    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
        '**Preview (first 5 lines):**\n' + previewBlock(output)
    ));
    container.addSeparatorComponents(new SeparatorBuilder());

    const outputBuffer = Buffer.from(output, 'utf8');
    const fitsDiscord = outputBuffer.length <= 8 * 1024 * 1024;
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent((elapsedMs != null ? `-# This file was generated in ${(elapsedMs / 1000).toFixed(4)}s at ${BRAND_INVITE}` : `-# ${BRAND_INVITE}`)));
    if (fitsDiscord) {
        container.addFileComponents(new FileBuilder().setURL(`attachment://${outputName}`));
    } else {
        container.addTextDisplayComponents(new TextDisplayBuilder().setContent(`**Output:** ${(outputBuffer.length / 1024 / 1024).toFixed(1)}MB - exceeds Discord limit.`));
    }

    if (stats.decodedStrings && stats.decodedStrings.length > 0) {
        container.addSeparatorComponents(new SeparatorBuilder());
        const sample = stats.decodedStrings.slice(0, 6).map(s => `\`${inlineSafe(s, 60)}\``).join(', ');
        const more = stats.decodedStrings.length > 6 ? ` +${stats.decodedStrings.length - 6} more` : '';
        container.addTextDisplayComponents(new TextDisplayBuilder().setContent(`**Recovered Strings:** ${sample}${more}`));
    }

    const outLoader = detectLoader(output);
    const outUrls = outLoader.isLoader ? outLoader.fetchable.slice(0, 3) : [];
    if (outUrls.length) {
        container.addSeparatorComponents(new SeparatorBuilder());
        container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
            '**Heads up:** the recovered script is itself a loader - it downloads and runs another script. ' +
            'To go one level deeper, fetch:\n' + outUrls.map(u => `\`${inlineSafe(u, 300)}\``).join('\n')
        ));
    }


    if (outLoader.blocked && outLoader.blocked.length) {
        container.addSeparatorComponents(new SeparatorBuilder());
        container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
            '**✖ The recovered script contacts a blocked host:**\n'
            + outLoader.blocked.slice(0, 3).map(b => `\`${inlineSafe(b.url, 200)}\`\n> ${inlineSafe(b.reason, 200)}`).join('\n')
            + '\n\nThat is what this script was for. Do not run it.'
        ));
    }


    if (outUrls.length && loaderKey) {
        loaderCache.set(loaderKey, { urls: outUrls, filename });
        cleanupLoaderCache(loaderKey);
        container.addActionRowComponents(loaderUrlRow(outUrls, loaderKey, false));
    }

    const outputAttachment = fitsDiscord ? new AttachmentBuilder(outputBuffer, { name: outputName }) : null;
    return { components: [container], files: [...(outputAttachment ? [outputAttachment] : [])] };
}

function buildErrorMessage(error, chosenType, dumpKey, opts = {}) {
    const meta = chosenType ? DEOBFUSCATORS[chosenType] : null;
    const dumpable = dumpKey ? envlogger.isAvailable() : { ok: false, reason: null };
    const container = new ContainerBuilder().setAccentColor(THEME.err);
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
                `### ✖  Unwrap Failed\n` +
                (meta ? `**Engine:** ${meta.label}\n` : '') +
                `**error ›** \`${inlineSafe(flattenWhitespace(rp(error)), 900)}\`\n\n` +
                (opts.needsKey
                    ? 'Some engines need extra input for this file - try a different deobfuscator or the environment dump.'
                    : 'The file may not be obfuscated with this engine, or the format is unsupported. Try a different deobfuscator.')
            ));

    if (dumpable.ok) {
        container.addSeparatorComponents(new SeparatorBuilder());
        container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
            '**Another way in: environment dump.**\n' +
            'Instead of undoing the obfuscation, oblivion can *run* the script in a sandbox and record ' +
            'what it does - the strings it decodes, the globals and remotes it touches, and any payload ' +
            'it hands to `loadstring`. That usually recovers the interesting parts of a script no engine ' +
            'can statically unpack.\n' +
            '**This executes the file.** It runs in an isolated Luau sandbox with no filesystem, no ' +
            'process access and no network, so it cannot reach your machine or ours - but it is a real ' +
            'run, not a static read. Your call.'
        ));
        container.addActionRowComponents(new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId(`envdump:${dumpKey}`)
                .setLabel('Run environment dump')
                .setStyle(ButtonStyle.Primary),
        ));
    }

    const failedFam = chosenType ? familyOfType(chosenType) : null;
    if (failedFam) {
        container.addActionRowComponents(new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId(`deobagain:${failedFam}:retry`)
                .setLabel('Nochmal')
                .setStyle(ButtonStyle.Primary),
        ));
    }

    const pages = deobPageCount();
    const page = 0;
    const pageTypes = DEOB_MENU.slice(page * DEOB_PAGE_SIZE, (page + 1) * DEOB_PAGE_SIZE);
    for (let i = 0; i < pageTypes.length; i += DEOB_PER_ROW) {
        const row = new ActionRowBuilder();
        for (const entry of pageTypes.slice(i, i + DEOB_PER_ROW)) {
            row.addComponents(new ButtonBuilder().setCustomId(menuCustomId(entry, 'retry')).setLabel(menuLabel(entry)).setStyle(ButtonStyle.Secondary));
        }
        container.addActionRowComponents(row);
    }
    if (pages > 1) {
        container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
            `Showing ${DEOB_MENU.length} engines - run **.deob** again to pick any of them, including the ones not on this list.`
        ));
    }
    return { components: [container] };
}

function buildDumpProcessingMessage() {
    const container = new ContainerBuilder().setAccentColor(THEME.load);
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
                `### ${E.loading}  Sandbox Run\n` +
                `Executing the script in the sandbox and recording what it touches.\n` +
                `This takes up to ${envlogger.DEFAULT_TIMEOUT} seconds.`
            ));
    return { components: [container] };
}

function buildConstDumpProcessingMessage() {
    const container = new ContainerBuilder().setAccentColor(THEME.load);
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
                `### ${E.loading}  Pulling Constants\n` +
                `Peeling every constant out of the script - strings, URLs, keys, webhooks.\n` +
                `This takes up to ${condumper.DEFAULT_TIMEOUT} seconds.`
            ));
    return { components: [container] };
}

function buildConstDumpMessage(result, filename, constKey, pasteUrl) {
    const container = new ContainerBuilder().setAccentColor(THEME.ok);
    const meta = result.meta || {};
    const outputName = safeAttachmentName(filename).replace(/\.(lua[iu]?|txt)$/i, '') + '.constants.lua';

    const facts = [`**Ran for:** ${result.elapsed.toFixed(1)}s`];
    if (typeof meta.total === 'number') facts.push(`**Constants:** ${meta.total.toLocaleString()}`);
    if (meta.detection && meta.detection.name && meta.detection.name !== 'unknown') {
        facts.push(`**Detected:** ${inlineSafe(meta.detection.name, 60)}`);
    }

    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
                `### ${E.check}  Constants\n` +
                `**file ›** \`${inlineSafe(filename, 120)}\`\n` + facts.join('  |  ')
            ));
    container.addSeparatorComponents(new SeparatorBuilder());

    if (meta.byKind) {
        const parts = [];
        const order = ['string', 'number', 'url', 'webhook', 'key', 'hash'];
        for (const kind of order) {
            if (meta.byKind[kind]) parts.push(`${meta.byKind[kind]} ${kind}s`);
        }
        if (parts.length) {
            container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
                `**Breakdown:** ${parts.join('  |  ')}`
            ));
            container.addSeparatorComponents(new SeparatorBuilder());
        }
    }

    if (Array.isArray(meta.webhooks) && meta.webhooks.length) {
        container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
            `**✖ WEBHOOKS FOUND:**\n` +
            meta.webhooks.slice(0, 3).map(u => `\`${inlineSafe(u, 300)}\``).join('\n')
        ));
        container.addSeparatorComponents(new SeparatorBuilder());
    }

    if (Array.isArray(meta.urls) && meta.urls.length) {
        container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
            `**URLs:**\n` + meta.urls.slice(0, 5).map(u => `\`${inlineSafe(u, 300)}\``).join('\n')
        ));
        container.addSeparatorComponents(new SeparatorBuilder());
    }

    if (Array.isArray(meta.sample)) {
        const interesting = meta.sample.filter(s =>
            (s.kind === 'string' || s.kind === 'key' || s.kind === 'hash') && s.length >= 4
        ).slice(0, 8);
        if (interesting.length) {
            container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
                `**Highlights:**\n` + interesting.map(s =>
                    `\`${inlineSafe(s.value, 80)}\` - ${s.kind}${s.via ? ` (${s.via})` : ''}`
                ).join('\n')
            ));
            container.addSeparatorComponents(new SeparatorBuilder());
        }
    }

    const dump = result.dump;
    const files = [];
    const dumpBuffer = Buffer.from(dump, 'utf8');
    if (dump.length <= 1800) {
        container.addTextDisplayComponents(new TextDisplayBuilder().setContent(fence(dump, 'lua')));
        if (dumpBuffer.length <= 8 * 1024 * 1024) {
            container.addFileComponents(new FileBuilder().setURL(`attachment://${outputName}`));
            files.push(new AttachmentBuilder(dumpBuffer, { name: outputName }));
        }
    } else {
        if (dumpBuffer.length > 8 * 1024 * 1024) {
            container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
                `**Constants file:** ${(dumpBuffer.length / 1048576).toFixed(1)}MB - too large for Discord. First 1800 characters:\n` +
                fence(dump.slice(0, 1800), 'lua')
            ));
        } else {
            container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
                `**Constants file:** ${dump.split('\n').length} lines, ${(dumpBuffer.length / 1024).toFixed(1)}KB`
            ));
            container.addFileComponents(new FileBuilder().setURL(`attachment://${outputName}`));
            files.push(new AttachmentBuilder(dumpBuffer, { name: outputName }));
        }
    }


    const row = new ActionRowBuilder();
    row.addComponents(new ButtonBuilder().setCustomId(`condumpcopy:${constKey}`).setLabel('Copy').setStyle(ButtonStyle.Secondary));
    row.addComponents(new ButtonBuilder().setCustomId(`condumpdownload:${constKey}`).setLabel('Download').setStyle(ButtonStyle.Secondary));
    container.addActionRowComponents(row);

    return { components: [container], files };
}

function buildDumpMessage(result, filename, dumpKey, pasteUrl) {
    const container = new ContainerBuilder().setAccentColor(THEME.ok);
    const meta = result.meta || {};
    const scriptErrored = meta.ok === false;
    const outputName = safeAttachmentName(filename).replace(/\.(lua[iu]?|txt)$/i, '') + '.dump.lua';

    const facts = [`**Ran for:** ${result.elapsed.toFixed(1)}s`];
    if (typeof meta.operations === 'number') facts.push(`**Operations:** ${meta.operations.toLocaleString()}`);
    if (meta.stages) facts.push(`**Recovered stages:** ${meta.stages}`);
    if (meta.detection && meta.detection.name && meta.detection.name !== 'unknown') {
        facts.push(`**Detected:** ${inlineSafe(meta.detection.name, 60)}`);
    }

    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
                `### ${E.check}  Sandbox Report\n` +
                `**file ›** \`${inlineSafe(filename, 120)}\`\n` + facts.join('  |  ')
            ));
    container.addSeparatorComponents(new SeparatorBuilder());

    const art = (meta && meta.artifacts) || {};
    const pickStrings = (arr, n) => (Array.isArray(arr) ? arr.filter(x => typeof x === 'string' && x.length > 0).slice(0, n) : []);
    const highlightLines = [];
    const webhooks = pickStrings(art.webhooks, 3);
    if (webhooks.length) {
        highlightLines.push('**Webhooks it talked to:**\n' + webhooks.map(u => `\`${inlineSafe(u, 300)}\``).join('\n'));
    }
    const remotes = pickStrings(art.remotes, 5);
    if (remotes.length) {
        highlightLines.push('**Remote calls:**\n' + remotes.map(r => `\`${inlineSafe(r, 200)}\``).join('\n'));
    }
    const urls = pickStrings(art.urls, 3).filter(u => !webhooks.includes(u));
    if (urls.length) {
        highlightLines.push('**URLs touched:**\n' + urls.map(u => `\`${inlineSafe(u, 300)}\``).join('\n'));
    }
    const keys = pickStrings(art.keys, 5);
    if (keys.length) {
        highlightLines.push('**Key-like strings:** ' + keys.map(k => `\`${inlineSafe(k, 80)}\``).join(', '));
    }
    const filesTouched = pickStrings(art.files, 5);
    if (filesTouched.length) {
        highlightLines.push('**Files touched:** ' + filesTouched.map(f => `\`${inlineSafe(f, 120)}\``).join(', '));
    }
    const clip = pickStrings(art.clipboard, 3);
    if (clip.length) {
        highlightLines.push('**Clipboard:** ' + clip.map(c => `\`${inlineSafe(c, 120)}\``).join(', '));
    }
    if (highlightLines.length) {
        container.addTextDisplayComponents(new TextDisplayBuilder().setContent(highlightLines.join('\n\n')));
        container.addSeparatorComponents(new SeparatorBuilder());
    }

    if (scriptErrored && meta.error) {
        container.addTextDisplayComponents(new TextDisplayBuilder().setContent(

            `**The script errored while running:** \`${inlineSafe(flattenWhitespace(meta.error), 300)}\`\n` +
            `Everything it managed to do before that point is still in the dump below.`
        ));
        container.addSeparatorComponents(new SeparatorBuilder());
    }

    const dump = result.dump;
    const files = [];
    const dumpBuffer = Buffer.from(dump, 'utf8');
    const dumpFits = dumpBuffer.length <= 8 * 1024 * 1024;
    if (dump.length <= 1800) {

        container.addTextDisplayComponents(new TextDisplayBuilder().setContent(fence(dump, 'lua')));
        if (dumpFits) {
            container.addFileComponents(new FileBuilder().setURL(`attachment://${outputName}`));
            files.push(new AttachmentBuilder(dumpBuffer, { name: outputName }));
        }
    } else {
        const buffer = dumpBuffer;
        if (buffer.length > 8 * 1024 * 1024) {
            container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
                `**Dump:** ${(buffer.length / 1048576).toFixed(1)}MB - too large for Discord. Showing the first 1800 characters.\n` +
                fence(dump.slice(0, 1800), 'lua')
            ));
        } else {
            container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
                `**Dump:** ${dump.split('\n').length} lines, ${(buffer.length / 1024).toFixed(1)}KB`
            ));
            container.addFileComponents(new FileBuilder().setURL(`attachment://${outputName}`));
            files.push(new AttachmentBuilder(buffer, { name: outputName }));
        }
    }

    for (const stage of result.stageFiles.slice(0, 4)) {
        files.push(new AttachmentBuilder(stage.data, { name: safeAttachmentName(stage.name) }));
    }
    if (result.stageFiles.length) {
        container.addSeparatorComponents(new SeparatorBuilder());
        container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
            `**Recovered payloads attached:** ` +
            result.stageFiles.slice(0, 4).map(s => `\`${inlineSafe(safeAttachmentName(s.name), 80)}\` (${(s.data.length / 1024).toFixed(1)}KB)`).join(', ')
        ));
    }


    const row = new ActionRowBuilder();
    row.addComponents(new ButtonBuilder().setCustomId(`dumpcopy:${dumpKey}`).setLabel('Copy').setStyle(ButtonStyle.Secondary));
    row.addComponents(new ButtonBuilder().setCustomId(`dumpdownload:${dumpKey}`).setLabel('Download').setStyle(ButtonStyle.Secondary));
    container.addActionRowComponents(row);

    return { components: [container], files };
}

function getToken() {
    return process.env.DISCORD_TOKEN || process.env.TOKEN || process.env.BOT_TOKEN || process.env.DISCORD_BOT_TOKEN
        || process.env.Discord_Token || process.env.discord_token || '';
}

async function registerCommands() {
    // oblivion runs on "." prefix commands. Wipe any old slash commands so /deob & co. disappear.
    const token = getToken();
    const clientId = process.env.CLIENT_ID || (client.user && client.user.id);
    if (!clientId) return;
    const rest = new REST({ version: '10' }).setToken(token);
    const guildIds = String(process.env.GUILD_ID || '').split(',').map(x => x.trim()).filter(Boolean);
    try {
        for (const gid of guildIds) await rest.put(Routes.applicationGuildCommands(clientId, gid), { body: [] });
        await rest.put(Routes.applicationCommands(clientId), { body: [] });
        console.log('Prefix mode: old slash commands cleared. Commands start with "' + PREFIX + '"');
    } catch (err) {
        console.error('Could not clear old slash commands:', err && err.message);
    }
}

function blockedNote(info) {
    const blocked = (info && info.blocked) || [];
    if (!blocked.length) return null;
    const lines = blocked.slice(0, 3)
        .map(b => `→ \`${inlineSafe(b.url, 200)}\` - ${inlineSafe(b.reason, 200)}`)
        .join('\n');
    const more = blocked.length > 3 ? `\n→ +${blocked.length - 3} more` : '';
    return `**✖ ${blocked.length === 1 ? 'This file contacts a blocked host' : 'This file contacts blocked hosts'}:**\n`
        + lines + more
        + '\nI will not download from those, and you should not run this file. '
        + 'A script that talks to an IP grabber or a webhook is reporting on whoever runs it.';
}

async function presentScript(content, filename, cacheKey, onStep, t0) {
    const info = detectLoader(content);
    const notes = [];
    let extraRow = null;

    if (info.isPureLoader || info.localLoader) {

        if (info.localLoader || info.fetchable.length === 0) {
            return { loaderOnly: true, payload: buildLoaderMessage(info, filename, cacheKey) };
        }
        const resolved = await resolveLoader(content, filename);
        const got = resolved.hops.filter(h => h.ok);
        if (!got.length) {
            const reason = (resolved.hops.find(h => h.reason) || {}).reason || null;
            return { loaderOnly: true, payload: buildLoaderMessage(info, filename, cacheKey, { fetchFailed: true, fetchReason: reason }) };
        }
        content = resolved.content;
        filename = resolved.filename;
        notes.push('**Loader followed:** the file you gave only downloads a script at runtime, so I fetched what it loads.');
        notes.push(got.map(h => `→ \`${inlineSafe(h.url, 200)}\` (${(h.size / 1024).toFixed(1)}KB)`).join('\n'));
        if (resolved.loader.isLoader && resolved.loader.fetchable.length) {
            notes.push('That script is **also** a loader - use the fetch button after deobfuscating to go deeper.');
        }
        const deeper = blockedNote(resolved.loader);
        if (deeper) notes.push(deeper);
    } else if (info.isLoader && info.fetchable.length) {

        notes.push('**Note:** this file has its own code *and* downloads a remote script. ' +
            'I am working on the file you gave - use the button below to follow the link instead.');
        loaderCache.set(cacheKey, { urls: info.fetchable.slice(0, 3), filename });
        cleanupLoaderCache(cacheKey);
        extraRow = loaderUrlRow(info.fetchable, cacheKey, false);
    }

    const warning = blockedNote(info);
    if (warning) notes.push(warning);

    if (onStep) await onStep(1);
    const detection = detectObfuscator(content);
    if (onStep) await onStep(2);
    if (detection.type === 'unknown' && looksPlain(content)) {
        notes.push('This looks like **plain, unobfuscated Lua** already - there may be nothing to undo.');
    }

    fileCache.set(cacheKey, { content, filename });
    cleanupCache(cacheKey);
    return { loaderOnly: false, payload: buildSelectionMessage(detection, filename, cacheKey, notes, extraRow, 0, { content, elapsed: t0 ? Date.now() - t0 : null }) };
}

async function resolveScriptInput(interaction) {
    const file = interaction.options.getAttachment('file');
    const url = interaction.options.getString('url');
    const code = interaction.options.getString('code');

    if (!file && !url && !code) {
        return { errorPayload: buildErrorContainer('Attach a file, send a link or paste code after the command.', 'No Input') };
    }

    if (!await safeDefer(interaction)) {
        return { errorPayload: buildErrorContainer('That took too long to answer - please run it again.', 'Too Slow') };
    }

    let content = null;
    let filename = 'script.lua';

    if (file) {
        if (!file.name.endsWith('.lua') && !file.name.endsWith('.luau') && !file.name.endsWith('.txt')) {
            return { errorPayload: buildErrorContainer('Only `.lua`, `.luau`, and `.txt` files are supported.', 'Invalid File Type') };
        }
        filename = file.name;

        if (Number(file.size) > MAX_SCRIPT_BYTES) {
            return { errorPayload: buildErrorContainer(
                `That file is ${describeBytes(file.size)}; the limit is ${describeBytes(MAX_SCRIPT_BYTES)}. Upload the obfuscated part on its own.`,
                'File Too Large') };
        }

        const got = await gg(file.url, {
            allowHosts: ATTACHMENT_HOSTS,
            maxBytes: MAX_SCRIPT_BYTES,
            timeoutMs: 20000,
        });
        if (!got.ok || got.status < 200 || got.status >= 300) {
            const why = got.blocked
                ? got.error
                : (got.error || (got.status ? `Discord answered ${got.status}` : 'the download did not finish'));
            return { errorPayload: buildErrorContainer(
                `Failed to download the file - ${inlineSafe(why, 300)}.`, 'Download Failed') };
        }
        if (got.truncated) {
            return { errorPayload: buildErrorContainer(
                `That file is larger than ${describeBytes(MAX_SCRIPT_BYTES)}. Upload the obfuscated part on its own.`,
                'File Too Large') };
        }
        content = got.body;
    } else if (url) {
        try {
            const result = await fetchUrl(url, MAX_SCRIPT_BYTES);
            if (!result.ok) {
                noteError('fetchErr', 'Fetch failed', { interaction, source: hostOf(url), error: result.reason || 'the link could not be fetched' });
                return { errorPayload: result.blocked
                    ? buildErrorContainer(
                        `I will not fetch that - ${inlineSafe(result.reason, 300)}.`, 'Blocked Link')
                    : buildErrorContainer(
                        `Could not fetch the script from that URL - ${inlineSafe(result.reason || 'the link could not be fetched', 300)}.`,
                        'Fetch Failed') };
            }

            const bad = notScriptReason(result.body);
            if (bad) {
                noteError('fetchErr', 'Fetch failed', { interaction, source: hostOf(url), error: `not a script - ${bad}` });
                return { errorPayload: buildErrorContainer(
                    `That URL did not give me a script - ${bad}. If it is a paste or GitHub link, use its **raw** URL.`, 'Not A Script') };
            }
            bump('fetchOk');
            content = result.body;
        } catch (err) {
            noteError('fetchErr', 'Fetch crashed', { interaction, source: hostOf(url), error: err && err.message });
            return { errorPayload: buildErrorContainer('Failed to fetch from that URL.', 'Fetch Error') };
        }
    } else if (code) {
        content = extractFromCodeBlock(code);
    }

    if (!content || content.trim().length === 0) {
        const msg = file ? 'The file appears to be empty.' : 'No valid script content found.';
        return { errorPayload: buildErrorContainer(msg, file ? 'Empty File' : 'Empty Content') };
    }

    return { content, filename };
}

async function handleDeob(interaction) {
    if (!await limitOk(interaction, deobLimiter)) return;
    const t0 = Date.now();
    await safeRespond(interaction, v2Payload(buildAnalyzingMessage(0, 0)));
    const input = await resolveScriptInput(interaction);
    if (input.errorPayload) {
        return safeRespond(interaction, v2Payload(input.errorPayload));
    }
    const onStep = async (i) => {
        try { await safeRespond(interaction, v2Payload(buildAnalyzingMessage(i, Date.now() - t0))); } catch (_) {}
    };
    const shown = await presentScript(input.content, input.filename, interaction.id, onStep, t0);
    return safeRespond(interaction, v2Payload(shown.payload));
}

async function handleDetect(interaction) {
    if (!await limitOk(interaction, detectLimiter)) return;
    const input = await resolveScriptInput(interaction);
    if (input.errorPayload) {
        return safeRespond(interaction, v2Payload(input.errorPayload));
    }

    const detection = detectObfuscator(input.content);

    fileCache.set(interaction.id, { content: input.content, filename: input.filename });
    cleanupCache(interaction.id);

    const payload = buildDetectionMessage(detection, input.content, input.filename, interaction.id);
    return safeRespond(interaction, v2Payload(payload));
}

async function handleConstDump(interaction) {
    if (!await limitOk(interaction, condumpLimiter)) return;
    const input = await resolveScriptInput(interaction);
    if (input.errorPayload) {
        return safeRespond(interaction, v2Payload(input.errorPayload));
    }

    const available = condumper.isAvailable();
    if (!available.ok) {
        return safeRespond(interaction, v2Payload(buildErrorContainer(
            `The constants engine is unavailable: ${available.reason}. This is a deployment problem, not a problem with your file.`,
            'Constants Engine Unavailable',
        )));
    }

    await safeRespond(interaction, v2Payload(buildConstDumpProcessingMessage()));

    const result = await condumper.runConstDump(input.content, {});
    const show = (payload) => safeRespond(interaction, v2Payload(payload));

    if (!result.success) {
        noteError('dumpErr', 'Constants dump failed', { interaction, file: input.filename, error: result.error });
        return show(buildErrorContainer(result.error, 'Constants Dump Failed'));
    }
    bump('dumpOk');

    const constKey = `condump:${interaction.id}`;
    constDumpCache.set(constKey, result.dump);
    cleanupConstDumpCache(constKey);
    result.dump = ss(result.dump);
    const pasteUrl = null;
    return show(buildConstDumpMessage(result, input.filename, constKey, pasteUrl));
}


// .dump → Oblivion executor dumper script (tools/dumper). .l → env logger.
async function handleDumperTool(interaction) {
    if (!await limitOk(interaction, dumpLimiter)) return;
    if (!await safeDefer(interaction)) return;

    let body = null;
    try {
        if (fs.existsSync(OBLIVION_DUMPER_PATH)) {
            body = fs.readFileSync(OBLIVION_DUMPER_PATH, 'utf8');
        }
    } catch (_) {}

    if (!body || body.length < 40) {
        // fallback minimal pointer
        body = `-- ${BRAND_LINES.dump}\n-- Place tools/dumper/oblivion_dumper.lua on the host (from tools.zip).\n`
            + `-- Execute this in your executor AFTER unpacking the real dumper.\n`
            + `print("${BRAND_LINES.dump}")\n`;
    }
    if (!body.includes('gg/obliviondbf')) {
        body = `-- ${BRAND_LINES.dump}\n` + body;
    }

    const fileName = 'oblivion_dumper.lua';
    const att = new AttachmentBuilder(Buffer.from(body, 'utf8'), { name: fileName });
    const container = new ContainerBuilder().setAccentColor(THEME.ok);
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
        `### ${E.check}  Oblivion Dumper\n`
        + `Executor dumper script.\n`
        + `**${BRAND_LINES.dump}**\n`
        + `1) Execute this file in your executor\n`
        + `2) Execute your target script\n`
        + `3) Press **DUMP** in the GUI\n\n`
        + `Env-Logger (script → log) is \`.l\` — not this command.\n`
        + footerLine('ready')
    ));
    return safeRespond(interaction, v2Payload({ components: [container], files: [att] }));
}

async function handleEnvLog(interaction) {
    if (!await limitOk(interaction, dumpLimiter)) return;
    const input = await resolveScriptInput(interaction);
    if (input.errorPayload) {
        return safeRespond(interaction, v2Payload(input.errorPayload));
    }

    const available = envlogger.isAvailable();
    if (!available.ok) {
        return safeRespond(interaction, v2Payload(buildErrorContainer(
            `The dump engine is unavailable: ${available.reason}. This is a deployment problem, not a problem with your file.`,
            'Env Logger Unavailable',
        )));
    }

    await safeRespond(interaction, v2Payload(buildDumpProcessingMessage()));
    await runDumpAndReply(interaction, input.content, input.filename, `dump:${interaction.id}`);
}

async function runDumpAndReply(interaction, content, filename, dumpKey, editMessage) {

    const wantNotes = (() => {
        try { return interaction.options.getBoolean('notes') === true; } catch (_) { return false; }
    })();
    const result = await envlogger.runDump(content, wantNotes ? { notes: true } : {});
    const show = (payload) => (editMessage
        ? editMessage.edit(v2Payload(payload))
        : interaction.editReply(v2Payload(payload)));

    if (!result.success) {
        noteError('envErr', 'Env log (.l) failed', { interaction, file: filename, error: result.error });
        return show(buildErrorContainer(result.error, 'Env Log Failed'));
    }
    bump('envOk');
    dumpCache.set(dumpKey, result.dump);
    cleanupDumpCache(dumpKey);
    result.dump = ss(result.dump);
    const pasteUrl = null;
    return show(buildDumpMessage(result, filename, dumpKey, pasteUrl));
}

async function handleGet(interaction) {
    if (!await limitOk(interaction, fetchLimiter)) return;
    const url = interaction.options.getString('url');
    if (!await safeDefer(interaction)) return;

    const host = inlineSafe(hostOf(url), 80);
    const t0 = Date.now();
    await safeRespond(interaction, v2Payload(buildStepsCard(
        'Fetching script', `Downloading from ${host}.`, ['Connecting', 'Downloading', 'Preparing preview'], 1)));

    try {
        const result = await fetchUrl(url, MAX_SCRIPT_BYTES);
        if (!result.ok) {
            noteError('fetchErr', 'Fetch failed', { interaction, source: host, error: result.reason || 'the link could not be fetched' });
            return safeRespond(interaction, v2Payload(result.blocked
                ? buildErrorContainer(`I will not fetch that - ${inlineSafe(result.reason, 300)}.`, 'Blocked Link')
                : buildErrorContainer(
                    `Could not fetch the script from that URL - ${inlineSafe(result.reason || 'the link could not be fetched', 300)}.`,
                    'Fetch Failed')));
        }

        const body = result.body;
        if (!body || body.trim().length === 0) {
            noteError('fetchErr', 'Fetch failed', { interaction, source: host, error: 'The fetched content is empty.' });
            return safeRespond(interaction, v2Payload(buildErrorContainer('The fetched content is empty.', 'Empty Response')));
        }
        bump('fetchOk');
        const elapsedMs = Date.now() - t0;

        const det = detectObfuscator(body);
        let verdict;
        if (det.type !== 'unknown' && DEOBFUSCATORS[det.type]) {
            verdict = `**${deobLabel(det.type)}** detected (score ${det.score}, ${det.confidence} confidence). Press **Deobfuscate** to run it.`;
        } else if (looksPlain(body)) {
            verdict = `${BRAND} does not see strong obfuscation; this looks like **plain Lua / open-source code**.`;
        } else {
            verdict = 'No known obfuscator matched. Press **Deobfuscate** to pick an engine yourself.';
        }

        const bodyBuffer = Buffer.from(body, 'utf8');
        const fits = bodyBuffer.length <= 8 * 1024 * 1024;
        const container = new ContainerBuilder().setAccentColor(THEME.ok);
        container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
            `### ${E.check}  Script fetched\nDownloaded from ${host}.`));
        container.addSeparatorComponents(new SeparatorBuilder());
        container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
            '**Preview (first 5 lines):**\n' + previewBlock(body)));
        container.addSeparatorComponents(new SeparatorBuilder());
        container.addTextDisplayComponents(new TextDisplayBuilder().setContent(footerLine('Fetched', elapsedMs)));
        const files = [];
        if (fits) {
            container.addFileComponents(new FileBuilder().setURL('attachment://fetched.lua'));
            files.push(new AttachmentBuilder(bodyBuffer, { name: 'fetched.lua' }));
        }
        container.addSeparatorComponents(new SeparatorBuilder());
        container.addTextDisplayComponents(new TextDisplayBuilder().setContent(`**Detection complete**\n${verdict}`));

        fileCache.set(`fetch:${interaction.id}`, { content: body, filename: 'fetched_script.lua' });
        cleanupCache(`fetch:${interaction.id}`);
        outputCache.set(`get:${interaction.id}`, body);
        cleanupOutputCache(`get:${interaction.id}`);
        const row = new ActionRowBuilder();
        row.addComponents(
            new ButtonBuilder().setCustomId(`getcopy:${interaction.id}`).setLabel('Copy').setStyle(ButtonStyle.Secondary),
            new ButtonBuilder().setCustomId(`getdownload:${interaction.id}`).setLabel('Download').setStyle(ButtonStyle.Secondary),
            new ButtonBuilder().setCustomId(`getdeob:${interaction.id}`).setLabel('Deobfuscate').setStyle(ButtonStyle.Primary),
        );
        container.addActionRowComponents(row);

        return safeRespond(interaction, v2Payload({ components: [container], files }));
    } catch (err) {
        noteError('fetchErr', 'Fetch crashed', { interaction, source: host, error: err && err.message });
        return safeRespond(interaction, v2Payload(buildErrorContainer('Failed to fetch from that URL.', 'Fetch Error')));
    }
}

function handleHelp(interaction) {
    const container = new ContainerBuilder().setAccentColor(THEME.info);
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
        deobSuccessTitle(chosenType) + '\n' +
        `**Engine:** ${stats.type || metaLabel}\n` +
        `**Input:** ${(inSize / 1024).toFixed(1)}KB  |  **Output:** ${(outSize / 1024).toFixed(1)}KB  |  **Reduction:** ${reduction}` +
        (result.partial ? '\n-# mode: runtime trace' : '')
    ));
    container.addSeparatorComponents(new SeparatorBuilder());

    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
        '**Preview (first 5 lines):**\n' + previewBlock(output)
    ));
    container.addSeparatorComponents(new SeparatorBuilder());

    const outputBuffer = Buffer.from(output, 'utf8');
    const fitsDiscord = outputBuffer.length <= 8 * 1024 * 1024;
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent((elapsedMs != null ? `-# This file was generated in ${(elapsedMs / 1000).toFixed(4)}s at ${BRAND_INVITE}` : `-# ${BRAND_INVITE}`)));
    if (fitsDiscord) {
        container.addFileComponents(new FileBuilder().setURL(`attachment://${outputName}`));
    } else {
        container.addTextDisplayComponents(new TextDisplayBuilder().setContent(`**Output:** ${(outputBuffer.length / 1024 / 1024).toFixed(1)}MB - exceeds Discord limit.`));
    }

    if (stats.decodedStrings && stats.decodedStrings.length > 0) {
        container.addSeparatorComponents(new SeparatorBuilder());
        const sample = stats.decodedStrings.slice(0, 6).map(s => `\`${inlineSafe(s, 60)}\``).join(', ');
        const more = stats.decodedStrings.length > 6 ? ` +${stats.decodedStrings.length - 6} more` : '';
        container.addTextDisplayComponents(new TextDisplayBuilder().setContent(`**Recovered Strings:** ${sample}${more}`));
    }

    const outLoader = detectLoader(output);
    const outUrls = outLoader.isLoader ? outLoader.fetchable.slice(0, 3) : [];
    if (outUrls.length) {
        container.addSeparatorComponents(new SeparatorBuilder());
        container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
            '**Heads up:** the recovered script is itself a loader - it downloads and runs another script. ' +
            'To go one level deeper, fetch:\n' + outUrls.map(u => `\`${inlineSafe(u, 300)}\``).join('\n')
        ));
    }


    if (outLoader.blocked && outLoader.blocked.length) {
        container.addSeparatorComponents(new SeparatorBuilder());
        container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
            '**✖ The recovered script contacts a blocked host:**\n'
            + outLoader.blocked.slice(0, 3).map(b => `\`${inlineSafe(b.url, 200)}\`\n> ${inlineSafe(b.reason, 200)}`).join('\n')
            + '\n\nThat is what this script was for. Do not run it.'
        ));
    }


    if (outUrls.length && loaderKey) {
        loaderCache.set(loaderKey, { urls: outUrls, filename });
        cleanupLoaderCache(loaderKey);
        container.addActionRowComponents(loaderUrlRow(outUrls, loaderKey, false));
    }

    const outputAttachment = fitsDiscord ? new AttachmentBuilder(outputBuffer, { name: outputName }) : null;
    return { components: [container], files: [...(outputAttachment ? [outputAttachment] : [])] };
}

function buildErrorMessage(error, chosenType, dumpKey, opts = {}) {
    const meta = chosenType ? DEOBFUSCATORS[chosenType] : null;
    const dumpable = dumpKey ? envlogger.isAvailable() : { ok: false, reason: null };
    const container = new ContainerBuilder().setAccentColor(THEME.err);
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
                `### ✖  Unwrap Failed\n` +
                (meta ? `**Engine:** ${meta.label}\n` : '') +
                `**error ›** \`${inlineSafe(flattenWhitespace(rp(error)), 900)}\`\n\n` +
                (opts.needsKey
                    ? 'Some engines need extra input for this file - try a different deobfuscator or the environment dump.'
                    : 'The file may not be obfuscated with this engine, or the format is unsupported. Try a different deobfuscator.')
            ));

    if (dumpable.ok) {
        container.addSeparatorComponents(new SeparatorBuilder());
        container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
            '**Another way in: environment dump.**\n' +
            'Instead of undoing the obfuscation, oblivion can *run* the script in a sandbox and record ' +
            'what it does - the strings it decodes, the globals and remotes it touches, and any payload ' +
            'it hands to `loadstring`. That usually recovers the interesting parts of a script no engine ' +
            'can statically unpack.\n' +
            '**This executes the file.** It runs in an isolated Luau sandbox with no filesystem, no ' +
            'process access and no network, so it cannot reach your machine or ours - but it is a real ' +
            'run, not a static read. Your call.'
        ));
        container.addActionRowComponents(new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId(`envdump:${dumpKey}`)
                .setLabel('Run environment dump')
                .setStyle(ButtonStyle.Primary),
        ));
    }

    const failedFam = chosenType ? familyOfType(chosenType) : null;
    if (failedFam) {
        container.addActionRowComponents(new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId(`deobagain:${failedFam}:retry`)
                .setLabel('Nochmal')
                .setStyle(ButtonStyle.Primary),
        ));
    }

    const pages = deobPageCount();
    const page = 0;
    const pageTypes = DEOB_MENU.slice(page * DEOB_PAGE_SIZE, (page + 1) * DEOB_PAGE_SIZE);
    for (let i = 0; i < pageTypes.length; i += DEOB_PER_ROW) {
        const row = new ActionRowBuilder();
        for (const entry of pageTypes.slice(i, i + DEOB_PER_ROW)) {
            row.addComponents(new ButtonBuilder().setCustomId(menuCustomId(entry, 'retry')).setLabel(menuLabel(entry)).setStyle(ButtonStyle.Secondary));
        }
        container.addActionRowComponents(row);
    }
    if (pages > 1) {
        container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
            `Showing ${DEOB_MENU.length} engines - run **.deob** again to pick any of them, including the ones not on this list.`
        ));
    }
    return { components: [container] };
}

function buildDumpProcessingMessage() {
    const container = new ContainerBuilder().setAccentColor(THEME.load);
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
                `### ${E.loading}  Sandbox Run\n` +
                `Executing the script in the sandbox and recording what it touches.\n` +
                `This takes up to ${envlogger.DEFAULT_TIMEOUT} seconds.`
            ));
    return { components: [container] };
}

function buildConstDumpProcessingMessage() {
    const container = new ContainerBuilder().setAccentColor(THEME.load);
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
                `### ${E.loading}  Pulling Constants\n` +
                `Peeling every constant out of the script - strings, URLs, keys, webhooks.\n` +
                `This takes up to ${condumper.DEFAULT_TIMEOUT} seconds.`
            ));
    return { components: [container] };
}

function buildConstDumpMessage(result, filename, constKey, pasteUrl) {
    const container = new ContainerBuilder().setAccentColor(THEME.ok);
    const meta = result.meta || {};
    const outputName = safeAttachmentName(filename).replace(/\.(lua[iu]?|txt)$/i, '') + '.constants.lua';

    const facts = [`**Ran for:** ${result.elapsed.toFixed(1)}s`];
    if (typeof meta.total === 'number') facts.push(`**Constants:** ${meta.total.toLocaleString()}`);
    if (meta.detection && meta.detection.name && meta.detection.name !== 'unknown') {
        facts.push(`**Detected:** ${inlineSafe(meta.detection.name, 60)}`);
    }

    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
                `### ${E.check}  Constants\n` +
                `**file ›** \`${inlineSafe(filename, 120)}\`\n` + facts.join('  |  ')
            ));
    container.addSeparatorComponents(new SeparatorBuilder());

    if (meta.byKind) {
        const parts = [];
        const order = ['string', 'number', 'url', 'webhook', 'key', 'hash'];
        for (const kind of order) {
            if (meta.byKind[kind]) parts.push(`${meta.byKind[kind]} ${kind}s`);
        }
        if (parts.length) {
            container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
                `**Breakdown:** ${parts.join('  |  ')}`
            ));
            container.addSeparatorComponents(new SeparatorBuilder());
        }
    }

    if (Array.isArray(meta.webhooks) && meta.webhooks.length) {
        container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
            `**✖ WEBHOOKS FOUND:**\n` +
            meta.webhooks.slice(0, 3).map(u => `\`${inlineSafe(u, 300)}\``).join('\n')
        ));
        container.addSeparatorComponents(new SeparatorBuilder());
    }

    if (Array.isArray(meta.urls) && meta.urls.length) {
        container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
            `**URLs:**\n` + meta.urls.slice(0, 5).map(u => `\`${inlineSafe(u, 300)}\``).join('\n')
        ));
        container.addSeparatorComponents(new SeparatorBuilder());
    }

    if (Array.isArray(meta.sample)) {
        const interesting = meta.sample.filter(s =>
            (s.kind === 'string' || s.kind === 'key' || s.kind === 'hash') && s.length >= 4
        ).slice(0, 8);
        if (interesting.length) {
            container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
                `**Highlights:**\n` + interesting.map(s =>
                    `\`${inlineSafe(s.value, 80)}\` - ${s.kind}${s.via ? ` (${s.via})` : ''}`
                ).join('\n')
            ));
            container.addSeparatorComponents(new SeparatorBuilder());
        }
    }

    const dump = result.dump;
    const files = [];
    const dumpBuffer = Buffer.from(dump, 'utf8');
    if (dump.length <= 1800) {
        container.addTextDisplayComponents(new TextDisplayBuilder().setContent(fence(dump, 'lua')));
        if (dumpBuffer.length <= 8 * 1024 * 1024) {
            container.addFileComponents(new FileBuilder().setURL(`attachment://${outputName}`));
            files.push(new AttachmentBuilder(dumpBuffer, { name: outputName }));
        }
    } else {
        if (dumpBuffer.length > 8 * 1024 * 1024) {
            container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
                `**Constants file:** ${(dumpBuffer.length / 1048576).toFixed(1)}MB - too large for Discord. First 1800 characters:\n` +
                fence(dump.slice(0, 1800), 'lua')
            ));
        } else {
            container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
                `**Constants file:** ${dump.split('\n').length} lines, ${(dumpBuffer.length / 1024).toFixed(1)}KB`
            ));
            container.addFileComponents(new FileBuilder().setURL(`attachment://${outputName}`));
            files.push(new AttachmentBuilder(dumpBuffer, { name: outputName }));
        }
    }


    const row = new ActionRowBuilder();
    row.addComponents(new ButtonBuilder().setCustomId(`condumpcopy:${constKey}`).setLabel('Copy').setStyle(ButtonStyle.Secondary));
    row.addComponents(new ButtonBuilder().setCustomId(`condumpdownload:${constKey}`).setLabel('Download').setStyle(ButtonStyle.Secondary));
    container.addActionRowComponents(row);

    return { components: [container], files };
}

function buildDumpMessage(result, filename, dumpKey, pasteUrl) {
    const container = new ContainerBuilder().setAccentColor(THEME.ok);
    const meta = result.meta || {};
    const scriptErrored = meta.ok === false;
    const outputName = safeAttachmentName(filename).replace(/\.(lua[iu]?|txt)$/i, '') + '.dump.lua';

    const facts = [`**Ran for:** ${result.elapsed.toFixed(1)}s`];
    if (typeof meta.operations === 'number') facts.push(`**Operations:** ${meta.operations.toLocaleString()}`);
    if (meta.stages) facts.push(`**Recovered stages:** ${meta.stages}`);
    if (meta.detection && meta.detection.name && meta.detection.name !== 'unknown') {
        facts.push(`**Detected:** ${inlineSafe(meta.detection.name, 60)}`);
    }

    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
                `### ${E.check}  Sandbox Report\n` +
                `**file ›** \`${inlineSafe(filename, 120)}\`\n` + facts.join('  |  ')
            ));
    container.addSeparatorComponents(new SeparatorBuilder());

    const art = (meta && meta.artifacts) || {};
    const pickStrings = (arr, n) => (Array.isArray(arr) ? arr.filter(x => typeof x === 'string' && x.length > 0).slice(0, n) : []);
    const highlightLines = [];
    const webhooks = pickStrings(art.webhooks, 3);
    if (webhooks.length) {
        highlightLines.push('**Webhooks it talked to:**\n' + webhooks.map(u => `\`${inlineSafe(u, 300)}\``).join('\n'));
    }
    const remotes = pickStrings(art.remotes, 5);
    if (remotes.length) {
        highlightLines.push('**Remote calls:**\n' + remotes.map(r => `\`${inlineSafe(r, 200)}\``).join('\n'));
    }
    const urls = pickStrings(art.urls, 3).filter(u => !webhooks.includes(u));
    if (urls.length) {
        highlightLines.push('**URLs touched:**\n' + urls.map(u => `\`${inlineSafe(u, 300)}\``).join('\n'));
    }
    const keys = pickStrings(art.keys, 5);
    if (keys.length) {
        highlightLines.push('**Key-like strings:** ' + keys.map(k => `\`${inlineSafe(k, 80)}\``).join(', '));
    }
    const filesTouched = pickStrings(art.files, 5);
    if (filesTouched.length) {
        highlightLines.push('**Files touched:** ' + filesTouched.map(f => `\`${inlineSafe(f, 120)}\``).join(', '));
    }
    const clip = pickStrings(art.clipboard, 3);
    if (clip.length) {
        highlightLines.push('**Clipboard:** ' + clip.map(c => `\`${inlineSafe(c, 120)}\``).join(', '));
    }
    if (highlightLines.length) {
        container.addTextDisplayComponents(new TextDisplayBuilder().setContent(highlightLines.join('\n\n')));
        container.addSeparatorComponents(new SeparatorBuilder());
    }

    if (scriptErrored && meta.error) {
        container.addTextDisplayComponents(new TextDisplayBuilder().setContent(

            `**The script errored while running:** \`${inlineSafe(flattenWhitespace(meta.error), 300)}\`\n` +
            `Everything it managed to do before that point is still in the dump below.`
        ));
        container.addSeparatorComponents(new SeparatorBuilder());
    }

    const dump = result.dump;
    const files = [];
    const dumpBuffer = Buffer.from(dump, 'utf8');
    const dumpFits = dumpBuffer.length <= 8 * 1024 * 1024;
    if (dump.length <= 1800) {

        container.addTextDisplayComponents(new TextDisplayBuilder().setContent(fence(dump, 'lua')));
        if (dumpFits) {
            container.addFileComponents(new FileBuilder().setURL(`attachment://${outputName}`));
            files.push(new AttachmentBuilder(dumpBuffer, { name: outputName }));
        }
    } else {
        const buffer = dumpBuffer;
        if (buffer.length > 8 * 1024 * 1024) {
            container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
                `**Dump:** ${(buffer.length / 1048576).toFixed(1)}MB - too large for Discord. Showing the first 1800 characters.\n` +
                fence(dump.slice(0, 1800), 'lua')
            ));
        } else {
            container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
                `**Dump:** ${dump.split('\n').length} lines, ${(buffer.length / 1024).toFixed(1)}KB`
            ));
            container.addFileComponents(new FileBuilder().setURL(`attachment://${outputName}`));
            files.push(new AttachmentBuilder(buffer, { name: outputName }));
        }
    }

    for (const stage of result.stageFiles.slice(0, 4)) {
        files.push(new AttachmentBuilder(stage.data, { name: safeAttachmentName(stage.name) }));
    }
    if (result.stageFiles.length) {
        container.addSeparatorComponents(new SeparatorBuilder());
        container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
            `**Recovered payloads attached:** ` +
            result.stageFiles.slice(0, 4).map(s => `\`${inlineSafe(safeAttachmentName(s.name), 80)}\` (${(s.data.length / 1024).toFixed(1)}KB)`).join(', ')
        ));
    }


    const row = new ActionRowBuilder();
    row.addComponents(new ButtonBuilder().setCustomId(`dumpcopy:${dumpKey}`).setLabel('Copy').setStyle(ButtonStyle.Secondary));
    row.addComponents(new ButtonBuilder().setCustomId(`dumpdownload:${dumpKey}`).setLabel('Download').setStyle(ButtonStyle.Secondary));
    container.addActionRowComponents(row);

    return { components: [container], files };
}

function getToken() {
    return process.env.DISCORD_TOKEN || process.env.TOKEN || process.env.BOT_TOKEN || process.env.DISCORD_BOT_TOKEN
        || process.env.Discord_Token || process.env.discord_token || '';
}

async function registerCommands() {
    // oblivion runs on "." prefix commands. Wipe any old slash commands so /deob & co. disappear.
    const token = getToken();
    const clientId = process.env.CLIENT_ID || (client.user && client.user.id);
    if (!clientId) return;
    const rest = new REST({ version: '10' }).setToken(token);
    const guildIds = String(process.env.GUILD_ID || '').split(',').map(x => x.trim()).filter(Boolean);
    try {
        for (const gid of guildIds) await rest.put(Routes.applicationGuildCommands(clientId, gid), { body: [] });
        await rest.put(Routes.applicationCommands(clientId), { body: [] });
        console.log('Prefix mode: old slash commands cleared. Commands start with "' + PREFIX + '"');
    } catch (err) {
        console.error('Could not clear old slash commands:', err && err.message);
    }
}

function blockedNote(info) {
    const blocked = (info && info.blocked) || [];
    if (!blocked.length) return null;
    const lines = blocked.slice(0, 3)
        .map(b => `→ \`${inlineSafe(b.url, 200)}\` - ${inlineSafe(b.reason, 200)}`)
        .join('\n');
    const more = blocked.length > 3 ? `\n→ +${blocked.length - 3} more` : '';
    return `**✖ ${blocked.length === 1 ? 'This file contacts a blocked host' : 'This file contacts blocked hosts'}:**\n`
        + lines + more
        + '\nI will not download from those, and you should not run this file. '
        + 'A script that talks to an IP grabber or a webhook is reporting on whoever runs it.';
}

async function presentScript(content, filename, cacheKey, onStep, t0) {
    const info = detectLoader(content);
    const notes = [];
    let extraRow = null;

    if (info.isPureLoader || info.localLoader) {

        if (info.localLoader || info.fetchable.length === 0) {
            return { loaderOnly: true, payload: buildLoaderMessage(info, filename, cacheKey) };
        }
        const resolved = await resolveLoader(content, filename);
        const got = resolved.hops.filter(h => h.ok);
        if (!got.length) {
            const reason = (resolved.hops.find(h => h.reason) || {}).reason || null;
            return { loaderOnly: true, payload: buildLoaderMessage(info, filename, cacheKey, { fetchFailed: true, fetchReason: reason }) };
        }
        content = resolved.content;
        filename = resolved.filename;
        notes.push('**Loader followed:** the file you gave only downloads a script at runtime, so I fetched what it loads.');
        notes.push(got.map(h => `→ \`${inlineSafe(h.url, 200)}\` (${(h.size / 1024).toFixed(1)}KB)`).join('\n'));
        if (resolved.loader.isLoader && resolved.loader.fetchable.length) {
            notes.push('That script is **also** a loader - use the fetch button after deobfuscating to go deeper.');
        }
        const deeper = blockedNote(resolved.loader);
        if (deeper) notes.push(deeper);
    } else if (info.isLoader && info.fetchable.length) {

        notes.push('**Note:** this file has its own code *and* downloads a remote script. ' +
            'I am working on the file you gave - use the button below to follow the link instead.');
        loaderCache.set(cacheKey, { urls: info.fetchable.slice(0, 3), filename });
        cleanupLoaderCache(cacheKey);
        extraRow = loaderUrlRow(info.fetchable, cacheKey, false);
    }

    const warning = blockedNote(info);
    if (warning) notes.push(warning);

    if (onStep) await onStep(1);
    const detection = detectObfuscator(content);
    if (onStep) await onStep(2);
    if (detection.type === 'unknown' && looksPlain(content)) {
        notes.push('This looks like **plain, unobfuscated Lua** already - there may be nothing to undo.');
    }

    fileCache.set(cacheKey, { content, filename });
    cleanupCache(cacheKey);
    return { loaderOnly: false, payload: buildSelectionMessage(detection, filename, cacheKey, notes, extraRow, 0, { content, elapsed: t0 ? Date.now() - t0 : null }) };
}

async function resolveScriptInput(interaction) {
    const file = interaction.options.getAttachment('file');
    const url = interaction.options.getString('url');
    const code = interaction.options.getString('code');

    if (!file && !url && !code) {
        return { errorPayload: buildErrorContainer('Attach a file, send a link or paste code after the command.', 'No Input') };
    }

    if (!await safeDefer(interaction)) {
        return { errorPayload: buildErrorContainer('That took too long to answer - please run it again.', 'Too Slow') };
    }

    let content = null;
    let filename = 'script.lua';

    if (file) {
        if (!file.name.endsWith('.lua') && !file.name.endsWith('.luau') && !file.name.endsWith('.txt')) {
            return { errorPayload: buildErrorContainer('Only `.lua`, `.luau`, and `.txt` files are supported.', 'Invalid File Type') };
        }
        filename = file.name;

        if (Number(file.size) > MAX_SCRIPT_BYTES) {
            return { errorPayload: buildErrorContainer(
                `That file is ${describeBytes(file.size)}; the limit is ${describeBytes(MAX_SCRIPT_BYTES)}. Upload the obfuscated part on its own.`,
                'File Too Large') };
        }

        const got = await gg(file.url, {
            allowHosts: ATTACHMENT_HOSTS,
            maxBytes: MAX_SCRIPT_BYTES,
            timeoutMs: 20000,
        });
        if (!got.ok || got.status < 200 || got.status >= 300) {
            const why = got.blocked
                ? got.error
                : (got.error || (got.status ? `Discord answered ${got.status}` : 'the download did not finish'));
            return { errorPayload: buildErrorContainer(
                `Failed to download the file - ${inlineSafe(why, 300)}.`, 'Download Failed') };
        }
        if (got.truncated) {
            return { errorPayload: buildErrorContainer(
                `That file is larger than ${describeBytes(MAX_SCRIPT_BYTES)}. Upload the obfuscated part on its own.`,
                'File Too Large') };
        }
        content = got.body;
    } else if (url) {
        try {
            const result = await fetchUrl(url, MAX_SCRIPT_BYTES);
            if (!result.ok) {
                noteError('fetchErr', 'Fetch failed', { interaction, source: hostOf(url), error: result.reason || 'the link could not be fetched' });
                return { errorPayload: result.blocked
                    ? buildErrorContainer(
                        `I will not fetch that - ${inlineSafe(result.reason, 300)}.`, 'Blocked Link')
                    : buildErrorContainer(
                        `Could not fetch the script from that URL - ${inlineSafe(result.reason || 'the link could not be fetched', 300)}.`,
                        'Fetch Failed') };
            }

            const bad = notScriptReason(result.body);
            if (bad) {
                noteError('fetchErr', 'Fetch failed', { interaction, source: hostOf(url), error: `not a script - ${bad}` });
                return { errorPayload: buildErrorContainer(
                    `That URL did not give me a script - ${bad}. If it is a paste or GitHub link, use its **raw** URL.`, 'Not A Script') };
            }
            bump('fetchOk');
            content = result.body;
        } catch (err) {
            noteError('fetchErr', 'Fetch crashed', { interaction, source: hostOf(url), error: err && err.message });
            return { errorPayload: buildErrorContainer('Failed to fetch from that URL.', 'Fetch Error') };
        }
    } else if (code) {
        content = extractFromCodeBlock(code);
    }

    if (!content || content.trim().length === 0) {
        const msg = file ? 'The file appears to be empty.' : 'No valid script content found.';
        return { errorPayload: buildErrorContainer(msg, file ? 'Empty File' : 'Empty Content') };
    }

    return { content, filename };
}

async function handleDeob(interaction) {
    if (!await limitOk(interaction, deobLimiter)) return;
    const t0 = Date.now();
    await safeRespond(interaction, v2Payload(buildAnalyzingMessage(0, 0)));
    const input = await resolveScriptInput(interaction);
    if (input.errorPayload) {
        return safeRespond(interaction, v2Payload(input.errorPayload));
    }
    const onStep = async (i) => {
        try { await safeRespond(interaction, v2Payload(buildAnalyzingMessage(i, Date.now() - t0))); } catch (_) {}
    };
    const shown = await presentScript(input.content, input.filename, interaction.id, onStep, t0);
    return safeRespond(interaction, v2Payload(shown.payload));
}

async function handleDetect(interaction) {
    if (!await limitOk(interaction, detectLimiter)) return;
    const input = await resolveScriptInput(interaction);
    if (input.errorPayload) {
        return safeRespond(interaction, v2Payload(input.errorPayload));
    }

    const detection = detectObfuscator(input.content);

    fileCache.set(interaction.id, { content: input.content, filename: input.filename });
    cleanupCache(interaction.id);

    const payload = buildDetectionMessage(detection, input.content, input.filename, interaction.id);
    return safeRespond(interaction, v2Payload(payload));
}

async function handleConstDump(interaction) {
    if (!await limitOk(interaction, condumpLimiter)) return;
    const input = await resolveScriptInput(interaction);
    if (input.errorPayload) {
        return safeRespond(interaction, v2Payload(input.errorPayload));
    }

    const available = condumper.isAvailable();
    if (!available.ok) {
        return safeRespond(interaction, v2Payload(buildErrorContainer(
            `The constants engine is unavailable: ${available.reason}. This is a deployment problem, not a problem with your file.`,
            'Constants Engine Unavailable',
        )));
    }

    await safeRespond(interaction, v2Payload(buildConstDumpProcessingMessage()));

    const result = await condumper.runConstDump(input.content, {});
    const show = (payload) => safeRespond(interaction, v2Payload(payload));

    if (!result.success) {
        noteError('dumpErr', 'Constants dump failed', { interaction, file: input.filename, error: result.error });
        return show(buildErrorContainer(result.error, 'Constants Dump Failed'));
    }
    bump('dumpOk');

    const constKey = `condump:${interaction.id}`;
    constDumpCache.set(constKey, result.dump);
    cleanupConstDumpCache(constKey);
    result.dump = ss(result.dump);
    const pasteUrl = null;
    return show(buildConstDumpMessage(result, input.filename, constKey, pasteUrl));
}


// .dump → Oblivion executor dumper script (tools/dumper). .l → env logger.
async function handleDumperTool(interaction) {
    if (!await limitOk(interaction, dumpLimiter)) return;
    if (!await safeDefer(interaction)) return;

    let body = null;
    try {
        if (fs.existsSync(OBLIVION_DUMPER_PATH)) {
            body = fs.readFileSync(OBLIVION_DUMPER_PATH, 'utf8');
        }
    } catch (_) {}

    if (!body || body.length < 40) {
        // fallback minimal pointer
        body = `-- ${BRAND_LINES.dump}\n-- Place tools/dumper/oblivion_dumper.lua on the host (from tools.zip).\n`
            + `-- Execute this in your executor AFTER unpacking the real dumper.\n`
            + `print("${BRAND_LINES.dump}")\n`;
    }
    if (!body.includes('gg/obliviondbf')) {
        body = `-- ${BRAND_LINES.dump}\n` + body;
    }

    const fileName = 'oblivion_dumper.lua';
    const att = new AttachmentBuilder(Buffer.from(body, 'utf8'), { name: fileName });
    const container = new ContainerBuilder().setAccentColor(THEME.ok);
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
        `### ${E.check}  Oblivion Dumper\n`
        + `Executor dumper script.\n`
        + `**${BRAND_LINES.dump}**\n`
        + `1) Execute this file in your executor\n`
        + `2) Execute your target script\n`
        + `3) Press **DUMP** in the GUI\n\n`
        + `Env-Logger (script → log) is \`.l\` — not this command.\n`
        + footerLine('ready')
    ));
    return safeRespond(interaction, v2Payload({ components: [container], files: [att] }));
}

async function handleEnvLog(interaction) {
    if (!await limitOk(interaction, dumpLimiter)) return;
    const input = await resolveScriptInput(interaction);
    if (input.errorPayload) {
        return safeRespond(interaction, v2Payload(input.errorPayload));
    }

    const available = envlogger.isAvailable();
    if (!available.ok) {
        return safeRespond(interaction, v2Payload(buildErrorContainer(
            `The dump engine is unavailable: ${available.reason}. This is a deployment problem, not a problem with your file.`,
            'Env Logger Unavailable',
        )));
    }

    await safeRespond(interaction, v2Payload(buildDumpProcessingMessage()));
    await runDumpAndReply(interaction, input.content, input.filename, `dump:${interaction.id}`);
}

async function runDumpAndReply(interaction, content, filename, dumpKey, editMessage) {

    const wantNotes = (() => {
        try { return interaction.options.getBoolean('notes') === true; } catch (_) { return false; }
    })();
    const result = await envlogger.runDump(content, wantNotes ? { notes: true } : {});
    const show = (payload) => (editMessage
        ? editMessage.edit(v2Payload(payload))
        : interaction.editReply(v2Payload(payload)));

    if (!result.success) {
        noteError('envErr', 'Env log (.l) failed', { interaction, file: filename, error: result.error });
        return show(buildErrorContainer(result.error, 'Env Log Failed'));
    }
    bump('envOk');
    dumpCache.set(dumpKey, result.dump);
    cleanupDumpCache(dumpKey);
    result.dump = ss(result.dump);
    const pasteUrl = null;
    return show(buildDumpMessage(result, filename, dumpKey, pasteUrl));
}

async function handleGet(interaction) {
    if (!await limitOk(interaction, fetchLimiter)) return;
    const url = interaction.options.getString('url');
    if (!await safeDefer(interaction)) return;

    const host = inlineSafe(hostOf(url), 80);
    const t0 = Date.now();
    await safeRespond(interaction, v2Payload(buildStepsCard(
        'Fetching script', `Downloading from ${host}.`, ['Connecting', 'Downloading', 'Preparing preview'], 1)));

    try {
        const result = await fetchUrl(url, MAX_SCRIPT_BYTES);
        if (!result.ok) {
            noteError('fetchErr', 'Fetch failed', { interaction, source: host, error: result.reason || 'the link could not be fetched' });
            return safeRespond(interaction, v2Payload(result.blocked
                ? buildErrorContainer(`I will not fetch that - ${inlineSafe(result.reason, 300)}.`, 'Blocked Link')
                : buildErrorContainer(
                    `Could not fetch the script from that URL - ${inlineSafe(result.reason || 'the link could not be fetched', 300)}.`,
                    'Fetch Failed')));
        }

        const body = result.body;
        if (!body || body.trim().length === 0) {
            noteError('fetchErr', 'Fetch failed', { interaction, source: host, error: 'The fetched content is empty.' });
            return safeRespond(interaction, v2Payload(buildErrorContainer('The fetched content is empty.', 'Empty Response')));
        }
        bump('fetchOk');
        const elapsedMs = Date.now() - t0;

        const det = detectObfuscator(body);
        let verdict;
        if (det.type !== 'unknown' && DEOBFUSCATORS[det.type]) {
            verdict = `**${deobLabel(det.type)}** detected (score ${det.score}, ${det.confidence} confidence). Press **Deobfuscate** to run it.`;
        } else if (looksPlain(body)) {
            verdict = `${BRAND} does not see strong obfuscation; this looks like **plain Lua / open-source code**.`;
        } else {
            verdict = 'No known obfuscator matched. Press **Deobfuscate** to pick an engine yourself.';
        }

        const bodyBuffer = Buffer.from(body, 'utf8');
        const fits = bodyBuffer.length <= 8 * 1024 * 1024;
        const container = new ContainerBuilder().setAccentColor(THEME.ok);
        container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
            `### ${E.check}  Script fetched\nDownloaded from ${host}.`));
        container.addSeparatorComponents(new SeparatorBuilder());
        container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
            '**Preview (first 5 lines):**\n' + previewBlock(body)));
        container.addSeparatorComponents(new SeparatorBuilder());
        container.addTextDisplayComponents(new TextDisplayBuilder().setContent(footerLine('Fetched', elapsedMs)));
        const files = [];
        if (fits) {
            container.addFileComponents(new FileBuilder().setURL('attachment://fetched.lua'));
            files.push(new AttachmentBuilder(bodyBuffer, { name: 'fetched.lua' }));
        }
        container.addSeparatorComponents(new SeparatorBuilder());
        container.addTextDisplayComponents(new TextDisplayBuilder().setContent(`**Detection complete**\n${verdict}`));

        fileCache.set(`fetch:${interaction.id}`, { content: body, filename: 'fetched_script.lua' });
        cleanupCache(`fetch:${interaction.id}`);
        outputCache.set(`get:${interaction.id}`, body);
        cleanupOutputCache(`get:${interaction.id}`);
        const row = new ActionRowBuilder();
        row.addComponents(
            new ButtonBuilder().setCustomId(`getcopy:${interaction.id}`).setLabel('Copy').setStyle(ButtonStyle.Secondary),
            new ButtonBuilder().setCustomId(`getdownload:${interaction.id}`).setLabel('Download').setStyle(ButtonStyle.Secondary),
            new ButtonBuilder().setCustomId(`getdeob:${interaction.id}`).setLabel('Deobfuscate').setStyle(ButtonStyle.Primary),
        );
        container.addActionRowComponents(row);

        return safeRespond(interaction, v2Payload({ components: [container], files }));
    } catch (err) {
        noteError('fetchErr', 'Fetch crashed', { interaction, source: host, error: err && err.message });
        return safeRespond(interaction, v2Payload(buildErrorContainer('Failed to fetch from that URL.', 'Fetch Error')));
    }
}

function handleHelp(interaction) {
    const container = new ContainerBuilder().setAccentColor(THEME.info);
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
        '# oblivion\n' +
        'Lua / Luau deobfuscation bot with sandbox tools.\n' +
        `-# prefix \`.\`  |  invite: ${BRAND_INVITE}\n` +
        '-# attach a file, send a link, or paste code after the command\n\n' +
        '**commands**\n' +
        '`.deob` — deobfuscate a script (pick engine or use detection)\n' +
        '`.detect` — identify the obfuscator\n' +
        '`.get <link>` — fetch a script from a URL\n' +
        '`.dump` — **executor dumper** script (`tools/dumper`, Dumpt by gg/obliviondbf)\n' +
        '`.l` — **env logger** sandbox run on a script (env loggt by gg/obliviondbf; add `notes` for full analysis)\n' +
        '`.condumper` — extract constants (strings, URLs, keys, webhooks)\n' +
        '`.rename` — rename obfuscated locals (free; needs `tools/renamer`)\n' +
        '`.ai` — AI chat (pick a model, then ask your question)\n' +
        '`.stats` — bot stats\n' +
        '`.help` — this page\n\n' +
        '**engines**\n' +
        '77fuscator, IronBrew2, Prometheus, LuaObfuscator, MoonSec, Hercules, Clyde, Ironveil, PSU, MoonVeil, Goofyscator,\n' +
        'Eatfuscator, ExFuscator, XHider, Luast, WeAreDevs, AZT, 25ms, Fulcrum\n' +
        '**premium fallback:** Luraph Dumper (unpack when primary Luraph engines fail)\n' +
        '**coming soon:** FlowAuth, Voltfuscator, Luawave, Monkfuscator, Luarmor\n' +
        '**premium (Luraph access):** Luraph v14.3 / v14.6–v14.9 / v15.0 / v15.1 / v15.2\n\n' +
        '**flow**\n' +
        '1. `.deob` with a file, link, or code\n' +
        '2. confirm detection or press the engine button\n' +
        '3. download or copy the result\n\n' +
        '**dump vs env log**\n' +
        '`.dump` = Roblox executor dumper GUI script.\n' +
        '`.l` = offline/sandbox env log of an uploaded script.\n' +
        `-# ${BRAND_INVITE}`
    ));
    return safeRespond(interaction, v2Payload({ components: [container] }));
}



function messageOwnerId(message) {
    if (!message) return null;
    if (replyOwner.has(message.id)) return replyOwner.get(message.id);
    const meta = message.interactionMetadata;
    if (meta && meta.user && meta.user.id) return meta.user.id;
    if (meta && meta.userId) return meta.userId;
    const legacy = message.interaction;
    if (legacy && legacy.user && legacy.user.id) return legacy.user.id;
    return null;
}

async function invokerOk(interaction) {
    const owner = messageOwnerId(interaction.message);
    if (!owner || owner === interaction.user.id) return true;
    try {
        await interaction.reply({
            content: 'That is someone else\'s script. Run the command yourself with `.deob` or `.get` and the buttons on your own reply will work.',
            ephemeral: true,
        });
    } catch (_) {}
    return false;
}

async function reportInteractionError(interaction, err) {
    const expired = !!err && (err.code === 'INTERACTION_EXPIRED' || tokenIsDead(err));
    if (!expired) {
        try {
            console.error(`Error handling ${interaction.commandName ? PREFIX + interaction.commandName : 'interaction'}:`, err);
        } catch (_) {}
    }
    if (expired) {

        return;
    }
    try {
        const payload = v2Payload(buildErrorContainer(
            'Something went wrong on my side. Please try again - if it keeps happening, report it.',
            'Internal Error',
        ));
        if (interaction.deferred || interaction.replied) {
            await interaction.editReply(payload).catch(() => {});
        } else if (typeof interaction.isRepliable === 'function' ? interaction.isRepliable() : interaction.isChatInputCommand()) {
            await interaction.reply({ ...payload, ephemeral: true }).catch(() => {});
        }
    } catch (_) {}
}

const TOKEN_DEAD = new Set([10062, 'InteractionNotReplied']);

function tokenIsDead(err) {
    return !!err && (TOKEN_DEAD.has(err.code) || TOKEN_DEAD.has(err.name));
}

async function safeDefer(interaction) {
    try {
        if (interaction.deferred || interaction.replied) return true;
        await interaction.deferReply();
        return true;
    } catch (err) {

        if (!tokenIsDead(err)) console.warn('defer failed:', err && (err.code || err.message));
        return false;
    }
}

async function safeDeferUpdate(interaction) {
    try {
        await interaction.deferUpdate();
        return true;
    } catch (err) {

        if (!tokenIsDead(err)) console.warn('deferUpdate failed:', err && (err.code || err.message));
        return false;
    }
}

async function safeRespond(interaction, payload) {
    try {
        if (interaction.deferred || interaction.replied) return await interaction.editReply(payload);
        return await interaction.reply(payload);
    } catch (err) {
        if (tokenIsDead(err)) {

            return null;
        }
        console.warn('primary respond failed:', err && (err.code || err.message));
    }
    try {
        return await interaction.followUp(payload);
    } catch (err2) {
        if (!tokenIsDead(err2)) console.warn('followUp failed:', err2 && (err2.code || err2.message));
        return null;
    }
}

async function handleInteraction(interaction) {
    try {

    if (!interaction.guildId && !(await hasDmPremium(interaction.user.id))) {
        try {
            const msg = 'Using the bot in DMs is premium only. Get the premium role in the server first.';
            if (interaction.deferred || interaction.replied) await interaction.editReply({ content: msg });
            else if (typeof interaction.isRepliable === 'function' ? interaction.isRepliable() : interaction.isChatInputCommand()) {
                await interaction.reply({ content: msg, ephemeral: true });
            }
        } catch (_) {}
        return;
    }

    if (interaction.isChatInputCommand()) {

        if (!await safeDefer(interaction)) {
            await reportInteractionError(interaction, Object.assign(
                new Error('interaction token expired before the command could start'),
                { code: 'INTERACTION_EXPIRED' }));
            return;
        }
        try {
            switch (interaction.commandName) {
                case 'deob': return await handleDeob(interaction);
                case 'get': return await handleGet(interaction);
                case 'dump': return await handleDumperTool(interaction);
                case 'l': return await handleEnvLog(interaction);
                case 'condumper': return await handleConstDump(interaction);
                case 'detect': return await handleDetect(interaction);
                case 'help': return handleHelp(interaction);
            }
        } catch (err) {
            await reportInteractionError(interaction, err);
        }
        return;
    }

    if (interaction.isStringSelectMenu() && interaction.customId === 'ai_model') {
        try { await handleAiModelSelect(interaction); } catch (err) { console.error('ai model select failed:', err && err.message); }
        return;
    }

        // Config / Apply hub
    try {
        if (await configHub.handleConfigInteraction(interaction)) return;
    } catch (e) { console.error('[configHub]', e && e.message); }

if (interaction.isButton()) {
        // Luraph .obf version pick (must defer quickly)
        if (String(interaction.customId || '').startsWith('obfver:')) {
            try { await handleObfVersionSelect(interaction); } catch (err) { console.error('obfver', err); }
            return;
        }
        const parts = interaction.customId.split(':');
        const action = parts[0];

        if (action === 'maint') {
            if (!isOwner(interaction.user.id)) return interaction.reply({ content: 'Owner only.', flags: 64 }).catch(() => {});
            STATE.maintenance = parts[1] === 'on';
            saveState(); applyPresence();
            return interaction.update(v2Payload({ components: [buildMaintenanceCard()] })).catch(() => {});
        }
        if (STATE.maintenance && !isOwner(interaction.user.id) && action !== 'ticketopen' && action !== 'ticketclose') {
            return interaction.reply({ content: MAINT_TEXT, flags: 64 }).catch(() => {});
        }

        if (action === 'gw') return handleGiveawayButton(interaction);

        if (action === 'ticketopen') {
            const cfg = STATE.tickets[interaction.guildId];
            if (!cfg) return interaction.reply({ content: 'The ticket system is not set up.', flags: 64 }).catch(() => {});
            await interaction.deferReply({ flags: 64 }).catch(() => {});
            const guild = interaction.guild;
            const existing = guild.channels.cache.find(c => c.parentId === cfg.categoryId && c.topic === `ticket:${interaction.user.id}`);
            if (existing) return interaction.editReply({ content: `You already have an open ticket: <#${existing.id}>` }).catch(() => {});
            try {
                const allow = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles];
                const overwrites = [
                    { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
                    { id: interaction.user.id, allow },
                    { id: client.user.id, allow: [...allow, PermissionFlagsBits.ManageChannels] },
                ];
                for (const rid of [STATE.modRoles[guild.id], STATE.adminRoles[guild.id]]) {
                    if (rid && guild.roles.cache.has(rid)) overwrites.push({ id: rid, allow });
                }
                const safeName = String(interaction.user.username || 'user').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20) || 'user';
                const ch = await guild.channels.create({
                    name: `ticket-${safeName}`,
                    type: ChannelType.GuildText,
                    parent: cfg.categoryId,
                    topic: `ticket:${interaction.user.id}`,
                    permissionOverwrites: overwrites,
                });
                const c = new ContainerBuilder().setAccentColor(THEME.ok);
                c.addTextDisplayComponents(new TextDisplayBuilder().setContent(
                    `### ${E.check}  Ticket opened\n<@${interaction.user.id}> describe your problem - staff will be with you soon.`));
                c.addActionRowComponents(new ActionRowBuilder().addComponents(
                    new ButtonBuilder().setCustomId('ticketclose').setLabel('Close Ticket').setStyle(ButtonStyle.Danger)));
                await ch.send(v2Payload({ components: [c] }));
                return interaction.editReply({ content: `Your ticket: <#${ch.id}>` }).catch(() => {});
            } catch (e) {
                return interaction.editReply({ content: `Could not create the ticket: ${inlineSafe(e && e.message, 120)}` }).catch(() => {});
            }
        }

        if (action === 'ticketclose') {
            const ch = interaction.channel;
            const isTicketOwner = ch && ch.topic === `ticket:${interaction.user.id}`;
            if (!isTicketOwner && !isMod(interaction.user.id, interaction.member, interaction.guildId)) {
                return interaction.reply({ content: 'Only the ticket owner or staff can close this.', flags: 64 }).catch(() => {});
            }
            await interaction.reply({ content: 'Closing this ticket in 5 seconds...' }).catch(() => {});
            setTimeout(() => { ch.delete(`${BRAND} ticket closed`).catch(() => {}); }, 5000);
            return;
        }

        if (action === 'copy') {
            const type = parts[1];
            const output = outputCache.get(interaction.message.id);
            if (!output) {
                return interaction.reply({ content: 'That result is no longer cached, but the output file is attached to the message above - grab it there, no need to re-run.', ephemeral: true });
            }
            const clipped = output.length > 4000;
            const modal = new ModalBuilder()
                .setCustomId(`copyModal:${type}`)
                .setTitle('Deobfuscated Code');
            const textInput = new TextInputBuilder()
                .setCustomId('code')
                .setLabel(clipped ? 'First 4000 chars - full text in file:' : 'Copy the code below:')
                .setStyle(TextInputStyle.Paragraph)
                .setValue(output.slice(0, 4000))
                .setMaxLength(4000);
            modal.addComponents(new ActionRowBuilder().addComponents(textInput));
            await interaction.showModal(modal);
            return;
        }

        if (action === 'rerun') {
            if (!await invokerOk(interaction)) return;
            if (!await limitOk(interaction, deobLimiter)) return;

            const cached = fileCache.get(interaction.message.id)
                || fileCache.get(interaction.message.interactionMetadata?.id)
                || fileCache.get(interaction.message.interaction?.id)
                || fileCache.get(replyOrigin.get(interaction.message.id));
            if (!cached) {
                return interaction.reply({ content: 'File data expired. Please upload the file again.', ephemeral: true });
            }
            const detection = detectObfuscator(cached.content);
            fileCache.set(interaction.message.id, cached);
            cleanupCache(interaction.message.id);
            const msgPayload = buildSelectionMessage(detection, cached.filename, interaction.message.id, [], null, 0, { content: cached.content });
            try {
                await interaction.update(v2Payload(msgPayload));
            } catch (err) {

                await interaction.followUp(v2Payload(msgPayload)).catch(() => {});
            }
            return;
        }

        if (action === 'download') {
            const output = outputCache.get(interaction.message.id);
            if (!output) {
                return interaction.reply({ content: 'That result is no longer cached, but the output file is attached to the message above - grab it there, no need to re-run.', ephemeral: true });
            }
            const attachment = new AttachmentBuilder(Buffer.from(output, 'utf8'), { name: 'deobfuscated.lua' });
            await interaction.reply({ files: [attachment], ephemeral: true });
            return;
        }

        if (action === 'getcopy') {
            const id = parts[1];
            const output = outputCache.get(`get:${id}`);
            if (!output) {
                return interaction.reply({ content: 'Script data expired. Please fetch again.', ephemeral: true });
            }
            const modal = new ModalBuilder()
                .setCustomId('getcopyModal')
                .setTitle('Fetched Script');
            const textInput = new TextInputBuilder()
                .setCustomId('code')
                .setLabel('Select all and copy (Ctrl+A, Ctrl+C):')
                .setStyle(TextInputStyle.Paragraph)
                .setValue(output)
                .setMaxLength(4000);
            modal.addComponents(new ActionRowBuilder().addComponents(textInput));
            await interaction.showModal(modal);
            return;
        }

        if (action === 'getdownload') {
            const id = parts[1];
            const output = outputCache.get(`get:${id}`);
            if (!output) {
                return interaction.reply({ content: 'Script data expired. Please fetch again.', ephemeral: true });
            }
            const attachment = new AttachmentBuilder(Buffer.from(output, 'utf8'), { name: 'fetched_script.lua' });
            await interaction.reply({ files: [attachment], ephemeral: true });
            return;
        }

        if (action === 'getdeob') {
            if (!await invokerOk(interaction)) return;
            if (!await limitOk(interaction, deobLimiter)) return;
            const id = parts[1];
            const cached = fileCache.get(`fetch:${id}`);
            if (!cached) {
                return interaction.reply({ content: 'Script data expired. Please fetch again.', ephemeral: true });
            }

            if (!await safeDefer(interaction)) return;
            const shown = await presentScript(cached.content, cached.filename, `fetch:${id}`);
            return safeRespond(interaction, v2Payload(shown.payload));
        }

        if (action === 'loadurl') {
            if (!await invokerOk(interaction)) return;
            if (!await limitOk(interaction, fetchLimiter)) return;
            const key = parts.slice(1, -1).join(':');
            const idx = Number(parts[parts.length - 1]);
            const entry = loaderCache.get(key);
            if (!entry || !entry.urls[idx]) {
                return interaction.reply({ content: 'That link expired. Please run .deob again.', ephemeral: true });
            }
            if (!await safeDefer(interaction)) return;
            const url = entry.urls[idx];
            const shownUrl = inlineSafe(url, 300);
            let res = null;
            try { res = await fetchUrl(url, MAX_SCRIPT_BYTES); } catch (_) {}
            if (!res || !res.ok || !res.body || !res.body.trim()) {
                noteError('fetchErr', 'Fetch failed', { interaction, source: hostOf(url), error: (res && res.reason) || 'the link may be dead, rate-limited, or key-locked' });

                if (res && res.blocked) {
                    return safeRespond(interaction, v2Payload(buildErrorContainer(
                        `I will not download \`${shownUrl}\` - ${inlineSafe(res.reason, 300)}.`,
                        'Blocked Link',
                    )));
                }
                const why = res && res.reason ? inlineSafe(res.reason, 300) : 'the link may be dead, rate-limited, or key-locked';
                return safeRespond(interaction, v2Payload(buildErrorContainer(
                    `Could not download \`${shownUrl}\` - ${why}.`,
                    'Fetch Failed',
                )));
            }
            const bad = notScriptReason(res.body);
            if (bad) {
                noteError('fetchErr', 'Fetch failed', { interaction, source: hostOf(url), error: `not a script - ${bad}` });
                return safeRespond(interaction, v2Payload(buildErrorContainer(
                    `\`${shownUrl}\` did not give me a script - ${bad}. If it is a paste or GitHub link, use its **raw** URL.`,
                    'Not A Script',
                )));
            }
            bump('fetchOk');
            const name = urlFilename(url) || entry.filename || 'script.lua';
            const shown = await presentScript(res.body, name, `fetch:${interaction.id}`);
            return safeRespond(interaction, v2Payload(shown.payload));
        }

        if (action === 'envdump') {

            if (!await invokerOk(interaction)) return;
            if (!await limitOk(interaction, dumpLimiter)) return;
            const cacheKey = parts.slice(1).join(':');
            const cached = fileCache.get(cacheKey)
                || fileCache.get(`fetch:${cacheKey}`)
                || fileCache.get(interaction.message.id);
            if (!cached) {
                return interaction.reply({ content: 'File data expired. Please upload the file again.', ephemeral: true });
            }
            const available = envlogger.isAvailable();
            if (!available.ok) {
                return interaction.reply({
                    content: `The dump engine is unavailable: ${available.reason}`,
                    flags: 64,
                });
            }
            if (!await safeDeferUpdate(interaction)) return;
            const dumpKey = `dump:${interaction.message.id}`;
            await interaction.message.edit(v2Payload(buildDumpProcessingMessage()));
            await runDumpAndReply(interaction, cached.content, cached.filename, dumpKey, interaction.message);
            return;
        }

        if (action === 'dumpcopy') {
            const dump = dumpCache.get(parts.slice(1).join(':'));
            if (!dump) {
                return interaction.reply({ content: 'That dump is no longer cached, but the dump file is attached to the message above - grab it there, no need to re-run.', ephemeral: true });
            }
            const modal = new ModalBuilder().setCustomId('dumpcopyModal').setTitle('Environment Dump');
            modal.addComponents(new ActionRowBuilder().addComponents(
                new TextInputBuilder()
                    .setCustomId('code')
                    .setLabel('Select all and copy (Ctrl+A, Ctrl+C):')
                    .setStyle(TextInputStyle.Paragraph)
                    .setValue(dump.slice(0, 4000))
                    .setMaxLength(4000),
            ));
            await interaction.showModal(modal);
            return;
        }

        if (action === 'dumpdownload') {
            const dump = dumpCache.get(parts.slice(1).join(':'));
            if (!dump) {
                return interaction.reply({ content: 'That dump is no longer cached, but the dump file is attached to the message above - grab it there, no need to re-run.', ephemeral: true });
            }
            const attachment = new AttachmentBuilder(Buffer.from(dump, 'utf8'), { name: 'environment_dump.lua' });
            await interaction.reply({ files: [attachment], ephemeral: true });
            return;
        }

        if (action === 'condumpcopy') {
            const dump = constDumpCache.get(parts.slice(1).join(':'));
            if (!dump) {
                return interaction.reply({ content: 'That constants dump is no longer cached, but the file is attached to the message above - grab it there, no need to re-run.', ephemeral: true });
            }
            const modal = new ModalBuilder().setCustomId('condumpcopyModal').setTitle('Constants Dump');
            modal.addComponents(new ActionRowBuilder().addComponents(
                new TextInputBuilder()
                    .setCustomId('code')
                    .setLabel('Select all and copy (Ctrl+A, Ctrl+C):')
                    .setStyle(TextInputStyle.Paragraph)
                    .setValue(dump.slice(0, 4000))
                    .setMaxLength(4000),
            ));
            await interaction.showModal(modal);
            return;
        }

        if (action === 'condumpdownload') {
            const dump = constDumpCache.get(parts.slice(1).join(':'));
            if (!dump) {
                return interaction.reply({ content: 'That constants dump is no longer cached, but the file is attached to the message above - grab it there, no need to re-run.', ephemeral: true });
            }
            const attachment = new AttachmentBuilder(Buffer.from(dump, 'utf8'), { name: 'constants_dump.lua' });
            await interaction.reply({ files: [attachment], ephemeral: true });
            return;
        }

        if (action === 'deobpage') {
            const page = Number(parts[1]);
            const messageId = parts.slice(2).join(':');
            const cached = fileCache.get(messageId) || fileCache.get(`fetch:${messageId}`);
            if (!cached) {
                return interaction.reply({ content: 'File data expired. Please upload the file again.', ephemeral: true });
            }
            const detection = detectObfuscator(cached.content);
            const notes = [];
            if (detection.type === 'unknown' && looksPlain(cached.content)) {
                notes.push('This looks like **plain, unobfuscated Lua** already - there may be nothing to undo.');
            }
            const blocked = blockedNote(detectLoader(cached.content));
            if (blocked) notes.push(blocked);
            await interaction.update(v2Payload(buildSelectionMessage(detection, cached.filename, messageId, notes, null, page, { content: cached.content }))).catch(async (err) => {
                console.warn('deobpage update failed:', err && err.code);
                await interaction.followUp(v2Payload(buildSelectionMessage(detection, cached.filename, messageId, notes, null, page, { content: cached.content }))).catch(() => {});
            });
            return;
        }

        // ---- welche Engine soll laufen? (deob = direkt, deobfam = Familien-Button, deobagain = "Nochmal", deobv = Version)
        let deobType = null;
        let deobMsgId = null;
        if (action === 'deob') {
            deobType = parts[1];
            const rest = parts.slice(2).join(':');
            deobMsgId = rest === 'retry' ? interaction.message.id : rest;
        } else if (action === 'deobfam' || action === 'deobagain') {
            const famKey = parts[1];
            if (!VERSION_FAMILIES[famKey]) return;
            const rest = parts.slice(2).join(':');
            const mid = rest === 'retry' ? interaction.message.id : rest;
            if (!await invokerOk(interaction)) return;
            const cachedFam = fileCache.get(mid) || fileCache.get(`fetch:${mid}`);
            if (!cachedFam) {
                return interaction.reply({ content: 'File data expired. Please upload the file again.', flags: 64 }).catch(() => {});
            }
            if (action === 'deobfam') {
                // Version erkannt -> direkt laufen lassen. Sonst Versions-Buttons zeigen.
                const det = detectObfuscator(cachedFam.content);
                if (familyOfType(det.type) === famKey) { deobType = det.type; deobMsgId = mid; }
            }
            if (!deobType) {
                fileCache.set(interaction.message.id, cachedFam);
                cleanupCache(interaction.message.id);
                return interaction.update(v2Payload(buildVersionPicker(famKey, interaction.message.id))).catch((err) => {
                    console.warn('version picker update failed:', err && err.code);
                });
            }
        } else if (action === 'deobv') {
            const fam = VERSION_FAMILIES[parts[1]];
            const ver = fam && fam.versions[Number(parts[2])];
            if (!ver) return;
            if (!await invokerOk(interaction)) return;
            if (!ver.type) {
                return interaction.reply({ content: VERSION_SOON_TEXT, flags: 64 }).catch(() => {});
            }
            deobType = ver.type;
            deobMsgId = parts.slice(3).join(':');
        }

        if (deobType) {
            const type = deobType;
            const messageId = deobMsgId;
            const meta = DEOBFUSCATORS[type];
            if (!meta) return;

            if (!await invokerOk(interaction)) return;
            if (isEngineSoon(type) || meta.soon) {
                return interaction.reply({
                    content: (typeof VERSION_SOON_TEXT !== 'undefined' ? VERSION_SOON_TEXT : 'Adding it soon Please wait💜'),
                    flags: 64,
                }).catch(() => {});
            }
            if (isPremiumEngine(type) && !hasLuraph(interaction.user.id, interaction.member)) {
                return interaction.reply({
                    content: `**${meta.label}** needs Luraph access. Ask the owner to give it to you.`,
                    flags: 64,
                }).catch(() => {});
            }
            if (!await limitOk(interaction, deobLimiter)) return;

            let acked = false;
            try { await interaction.deferUpdate(); acked = true; } catch (_) {}
            if (!acked) {
                await interaction.reply({
                    content: `Running **${meta.label}** on \`${inlineSafe(cached0Name(interaction, messageId), 80)}\` - this can take a minute.`,
                    flags: 64,
                }).catch(() => {});
            }

            let cached = fileCache.get(messageId);
            if (!cached) cached = fileCache.get(`fetch:${messageId}`);
            if (!cached) {
                return interaction.followUp({
                    content: 'File data expired. Please fetch or upload the file again.',
                    flags: 64,
                }).catch(() => {});
            }

            fileCache.set(interaction.message.id, cached);
            cleanupCache(interaction.message.id);

            const t0 = Date.now();
            const processingPayload = buildProcessingMessage(type);
            await interaction.message.edit(v2Payload(processingPayload)).catch(() => {});

            try {
                const result = await deobfuscate(cached.content, cached.filename, type, {
                    userId: interaction.user.id,
                });
                const elapsedMs = Date.now() - t0;
                if (!(result.error === DEOB_BUSY_TEXT && !result.success)) bump('engines', meta.label);
                if (!result.success) {
                    if (result.error !== DEOB_BUSY_TEXT) noteError('deobErr', 'Deobfuscation failed', { interaction, engine: meta.label, file: cached.filename, error: result.error });
                    const errPayload = v2Payload(buildErrorMessage(result.error, type, interaction.message.id, { needsKey: Boolean(result.needsKey) }));
                    const failed = await interaction.message.edit(errPayload).then(() => true, () => false);
                    if (!failed) await interaction.followUp(errPayload).catch(() => {});
                    return;
                }

                // Bridge compatibility: some engines return `code` instead of `output`
                if ((result.output == null || result.output === '') && typeof result.code === 'string' && result.code.trim()) {
                    result.output = result.code;
                }
                if (typeof result.output !== 'string' || !result.output.trim()) {
                    const why = 'The engine claimed success but returned an empty body. Re-upload LURAPH_14,7 + luraph_v14_deob.js (output field).';
                    noteError('deobErr', 'Empty deobfuscation result', { interaction, engine: meta.label, file: cached.filename, error: why });
                    const emptyPayload = v2Payload(buildErrorMessage(why, type, interaction.message.id));
                    const shownEmpty = await interaction.message.edit(emptyPayload).then(() => true, () => false);
                    if (!shownEmpty) await interaction.followUp(emptyPayload).catch(() => {});
                    return;
                }

                if (typeof result.output === 'string') {
                    result.output = stripComments(result.output);
                    if (!result.output.trim()) {
                        // nothing left but the header = not a result, it is an error
                        const why = 'The engine ran, but nothing usable came out (the file would only contain the header). The script may use another obfuscator or an unsupported version - try a different engine.';
                        noteError('deobErr', 'Empty deobfuscation result', { interaction, engine: meta.label, file: cached.filename, error: why });
                        const emptyPayload = v2Payload(buildErrorMessage(why, type, interaction.message.id));
                        const shownEmpty = await interaction.message.edit(emptyPayload).then(() => true, () => false);
                        if (!shownEmpty) await interaction.followUp(emptyPayload).catch(() => {});
                        return;
                    }
                    if (result.stats) {
                    }
                    result.output = `-- ${BRAND_LINES.deob(meta && meta.label)}\n` + result.output;
                    if (result.stats) {
                        result.stats.outputSize = Buffer.byteLength(result.output, 'utf8');
                    }
                }
                bump('deobOk');
                outputCache.set(interaction.message.id, result.output);
                cleanupOutputCache(interaction.message.id);
                result.output = ss(result.output);
                const pasteUrl = null;
                const resultPayload = buildResultMessage(result, cached.filename, type, interaction.message.id, pasteUrl, elapsedMs);

                const edited = await interaction.message.edit(v2Payload(resultPayload)).then(() => true, () => false);
                if (!edited) {
                    await interaction.followUp(v2Payload(resultPayload)).catch(() => {});
                }
            } catch (err) {
                console.error('Deob interaction error:', err);
                noteError('deobErr', 'Deobfuscation crashed', { interaction, engine: meta.label, file: cached && cached.filename, error: err && err.message });
                const errPayload = buildErrorMessage(rp(err.message), type, interaction.message.id);
                const edited = await interaction.message.edit(v2Payload(errPayload)).then(() => true, () => false);
                if (!edited) {
                    await interaction.followUp(v2Payload(errPayload)).catch(() => {});
                }
            }
        }
    }

    if (interaction.isModalSubmit()) {

        if (String(interaction.customId || '').startsWith('ai_ask:')) {
            try { await handleAiQuestion(interaction); } catch (err) { console.error('ai question failed:', err && err.message); }
            return;
        }

        if (interaction.customId.startsWith('copyModal:') || interaction.customId === 'getcopyModal'
            || interaction.customId === 'dumpcopyModal' || interaction.customId === 'condumpcopyModal'
            ) {
            await interaction.reply({ content: 'Select all (Ctrl+A) and copy (Ctrl+C).', ephemeral: true });
        }
    }
    } catch (err) {
        await reportInteractionError(interaction, err);
    }
}

// ---------------------------------------------------------------- "." prefix commands
// Commands arrive as normal messages. PrefixContext wraps one so every handler below keeps
// working unchanged (options, defer, reply, edit, follow-up) - the buttons still use real interactions.
const PREFIX = '.';
const ADMIN_COMMANDS = new Set(['setdeobf', 'sethome', 'config', 'teamlist', 'test', 'setowner', 'setprem', 'givepremium', 'removepremium', 'givemod', 'removemod', 'setmoderole', 'giveadmin', 'removeadmin', 'setadminrole', 'setwarnrole', 'timeout', 'warn', 'ban', 'stats', 'luraph', 'giveluraph', 'removeluraph', 'setticket', 'lock', 'unlock', 'setvoice', 'setlog', 'ownerstats', 'welcomer', 'maintenance', 'maintaince', 'maintainance', 'giveaway', 'sendsamples', 'sendadmin', 'sendmod', 'sendowner', 'seeserver', 'githubclone', 'apikey', 'giverole']);
const DM_COMMANDS = new Set(['deob', 'obf', 'get', 'dump', 'l', 'condumper', 'detect', 'help', 'rename', 'ai']); // what premium users may run in DMs
const PREFIX_COMMANDS = new Set(['deob', 'obf', 'get', 'dump', 'l', 'condumper', 'detect', 'help', 'rename', 'ai', ...ADMIN_COMMANDS]);
const replyOwner = new Map();   // bot reply message id -> user who ran the command
const replyOrigin = new Map();  // bot reply message id -> id of the command message (cache key)

function rememberReply(sent, ctx) {
    if (!sent || !sent.id) return;
    replyOwner.set(sent.id, ctx.user.id);
    replyOrigin.set(sent.id, ctx.id);
    for (const map of [replyOwner, replyOrigin]) {
        while (map.size > 5000) map.delete(map.keys().next().value);
    }
}

class PrefixContext {
    constructor(message, commandName, input) {
        this.source = message;
        this.id = message.id;
        this.user = message.author;
        this.guildId = message.guildId;
        this.channel = message.channel;
        this.commandName = commandName;
        this.deferred = false;
        this.replied = false;
        this.sent = null;
        this.options = {
            getAttachment: (n) => (n === 'file' ? input.file : null),
            getString: (n) => (n === 'url' ? input.url : (n === 'code' ? input.code : null)),
            getBoolean: (n) => (n === 'notes' ? input.notes : null),
        };
    }
    isChatInputCommand() { return true; }
    isButton() { return false; }
    isModalSubmit() { return false; }
    isRepliable() { return true; }
    _clean(payload) {
        const out = { ...payload };
        delete out.ephemeral;                       // no such thing for plain messages
        if (typeof out.flags === 'number') {
            out.flags &= ~64;
            if (!out.flags) delete out.flags;
        }
        return out;
    }
    async deferReply() {
        this.deferred = true;
        try { await this.source.channel.sendTyping(); } catch (_) {}
    }
    async reply(payload) {
        const body = this._clean(payload);
        let sent;
        try { sent = await this.source.reply(body); }
        catch (_) { sent = await this.source.channel.send(body); }
        this.replied = true;
        this.sent = sent;
        rememberReply(sent, this);
        return sent;
    }
    async editReply(payload) {
        if (!this.sent) return this.reply(payload);
        const sent = await this.sent.edit(this._clean(payload));
        this.sent = sent;
        rememberReply(sent, this);
        return sent;
    }
    async followUp(payload) {
        const sent = await this.source.channel.send(this._clean(payload));
        rememberReply(sent, this);
        return sent;
    }
}

const PREFIX_URL_ONLY = /^<?(https?:\/\/[^\s<>]+)>?$/i;
const PREFIX_URL_ANY = /https?:\/\/[^\s<>]+/i;

async function buildPrefixInput(message, name, rest) {
    let text = String(rest || '').trim();
    let notes = false;
    if (name === 'dump') {
        const m = /^(?:--?notes|notes)(?=\s|$)\s*/i.exec(text);
        if (m) { notes = true; text = text.slice(m[0].length).trim(); }
    }
    const pick = (msg) => {
        if (!msg || !msg.attachments || !msg.attachments.size) return null;
        const all = [...msg.attachments.values()];
        return all.find(a => /\.(lua|luau|txt)$/i.test(a.name || '')) || all[0];
    };
    let file = pick(message);
    // typed as a reply to a message that holds the file / link / code
    if (!file && !text && message.reference && message.reference.messageId) {
        let ref = null;
        try { ref = await message.fetchReference(); } catch (_) {}
        if (ref) {
            file = pick(ref);
            if (!file && ref.content) text = ref.content.trim();
        }
    }
    let url = null;
    let code = null;
    if (name === 'get') {
        const m = PREFIX_URL_ANY.exec(text);
        if (m) url = m[0].replace(/^<|>$/g, '');
        file = null;
    } else if (!file && text) {
        const m = PREFIX_URL_ONLY.exec(text);
        if (m) url = m[1]; else code = text;
    }
    return { file, url, code, notes };
}


// ---- Home server (YOUR server): membership gate + boost premium ----
function getHomeGuildId() {
    return process.env.HOME_GUILD_ID || (STATE && STATE.homeGuildId) || null;
}

function homeInviteMessage() {
    return (
        `You must be in the **Oblivion home server** to use this bot.\n` +
        `Join here: **${BRAND_INVITE}**\n${HOME_INVITE_URL}`
    );
}

async function isMemberOfHomeServer(userId) {
    const hid = getHomeGuildId();
    if (!hid) return true; // not configured yet — do not lock the whole network
    try {
        const g = client.guilds.cache.get(hid) || await client.guilds.fetch(hid).catch(() => null);
        if (!g) return true; // bot not in home guild — fail open
        const m = await g.members.fetch(userId).catch(() => null);
        return !!m;
    } catch (_) {
        return true;
    }
}

async function requireHomeMembership(ctxOrMessage, sendFn) {
    const uid = ctxOrMessage.user?.id || ctxOrMessage.author?.id;
    if (!uid) return true;
    if (isOwner(uid)) return true;
    const ok = await isMemberOfHomeServer(uid);
    if (ok) return true;
    const msg = homeInviteMessage();
    try {
        if (sendFn) await sendFn(msg);
        else if (ctxOrMessage.reply) await ctxOrMessage.reply({ content: msg }).catch(() => {});
        else if (ctxOrMessage.editReply) await ctxOrMessage.editReply({ content: msg }).catch(() => {});
    } catch (_) {}
    return false;
}

function getPremiumRoleIdForGuild(guildId) {
    // Owner's premium role mapping (existing STATE.premiumRoles[guildId] or first premiumRoleIds)
    if (STATE.premiumRoles && STATE.premiumRoles[guildId]) return STATE.premiumRoles[guildId];
    if (Array.isArray(STATE.premiumRoleIds) && STATE.premiumRoleIds.length) return STATE.premiumRoleIds[0];
    return null;
}

/** Discord only exposes member.premiumSince (boosting yes/no), not exact boost count. Active boost = 1+ boosts. */
function memberIsBoosting(member) {
    return !!(member && member.premiumSince);
}

async function syncHomeBoostPremium(member) {
    const hid = getHomeGuildId();
    if (!hid || !member || member.guild?.id !== hid) return;
    if (member.user?.bot) return;
    const roleId = getPremiumRoleIdForGuild(hid);
    if (!roleId) return;
    const uid = member.id;
    const boosting = memberIsBoosting(member);
    // Required: 2 boosts — API cannot count; treat continuous active boost as eligible (documented).
    const eligible = boosting; // meets HOME_BOOSTS_REQUIRED intent while Discord only reports active boost
    try {
        if (eligible) {
            if (!member.roles.cache.has(roleId)) {
                await member.roles.add(roleId, 'Oblivion: home-server boost premium (active boosts)');
            }
            STATE.boostPremium[uid] = true;
            saveState();
        } else if (STATE.boostPremium[uid]) {
            if (member.roles.cache.has(roleId)) {
                await member.roles.remove(roleId, 'Oblivion: home-server boost ended — premium removed');
            }
            delete STATE.boostPremium[uid];
            saveState();
        }
    } catch (err) {
        try { console.warn('[boost-premium]', err && err.message ? err.message : err); } catch (_) {}
    }
}



// ---- Luraph multi-version obfuscator ----
const LURAPH_OBF_VERSIONS = [
    { id: '14.7', label: 'Luraph 14,7', description: 'Base canonical' },
    { id: '14.8', label: 'Luraph 14,8', description: '14.8 anti-tamper' },
    { id: '14.9', label: 'Luraph 14,9 (coming soon!)', description: 'Not available yet', disabled: true },
    { id: '15.0', label: 'Luraph 15,0', description: 'Env suite AT' },
    { id: '15.1', label: 'Luraph 15,1', description: 'Path2D / signal AT' },
    { id: '15.2', label: 'Luraph 15,2', description: 'Multi-profile Path2D' },
];
const pendingObfJobs = new Map();
function takePendingObf(userId) {
    const job = pendingObfJobs.get(userId);
    if (!job) return null;
    pendingObfJobs.delete(userId);
    return job;
}
function putPendingObf(userId, content, filename) {
    pendingObfJobs.set(userId, { content, filename, created: Date.now() });
    const cut = Date.now() - 10 * 60 * 1000;
    for (const [k, v] of pendingObfJobs) {
        if (v.created < cut) pendingObfJobs.delete(k);
    }
}

// ---- .obf weekly limits: members 5/week, premium unlimited ----
const OBF_WEEKLY_FREE = 5;
function obfWeekKey(d = new Date()) {
    // ISO week key YYYY-Www
    const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const dayNum = date.getUTCDay() || 7;
    date.setUTCDate(date.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
    const weekNo = Math.ceil((((date - yearStart) / 86400000) + 1) / 7);
    return `${date.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}
function getObfUsage(userId) {
    if (!STATE.obfWeekly) STATE.obfWeekly = {};
    const wk = obfWeekKey();
    const u = STATE.obfWeekly[userId];
    if (!u || u.week !== wk) return { week: wk, count: 0 };
    return { week: wk, count: Number(u.count) || 0 };
}
function bumpObfUsage(userId) {
    if (!STATE.obfWeekly) STATE.obfWeekly = {};
    const wk = obfWeekKey();
    const cur = getObfUsage(userId);
    STATE.obfWeekly[userId] = { week: wk, count: cur.count + 1 };
    try { saveState(); } catch (_) {}
    return STATE.obfWeekly[userId].count;
}
function obfLeftThisWeek(userId, member, guildId) {
    if (typeof isOwner === 'function' && isOwner(userId)) return Infinity;
    if (typeof isPremium === 'function' && isPremium(userId, member, guildId)) return Infinity;
    if (typeof hasLuraph === 'function' && hasLuraph(userId, member)) return Infinity;
    const used = getObfUsage(userId).count;
    return Math.max(0, OBF_WEEKLY_FREE - used);
}


async function handleObf(interaction) {
    const input = await resolveScriptInput(interaction);
    if (input.errorPayload) return safeRespond(interaction, v2Payload(input.errorPayload));

    const uid = interaction.user?.id || interaction.author?.id;
    const member = interaction.member || null;
    const gid = interaction.guildId || (interaction.guild && interaction.guild.id) || null;
    const left = obfLeftThisWeek(uid, member, gid);
    if (left !== Infinity && left <= 0) {
        return safeRespond(interaction, v2Payload(buildErrorContainer(
            'You used all **5** free Luraph obfuscations this week.\nPremium / Luraph access = **unlimited**.\nAsk staff or wait for next week.',
            'Weekly limit')));
    }

    putPendingObf(uid, String(input.content || ''), input.filename || 'script.lua');

    const leftText = left === Infinity ? 'Unlimited (premium)' : (left + ' left this week');
    const container = new ContainerBuilder().setAccentColor(THEME.load || 0x5865F2);
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
        '### ' + engineEmoji('luraph') + '  Luraph Obfuscator\n' +
        'Select a version to run · **' + leftText + '**\n' +
        'Each run counts toward the weekly limit'
    ));

    // Button menu like deobfuscator (3 per row)
    const versions = LURAPH_OBF_VERSIONS;
    for (let i = 0; i < versions.length; i += 3) {
        const row = new ActionRowBuilder();
        for (const v of versions.slice(i, i + 3)) {
            const btn = new ButtonBuilder()
                .setCustomId('obfver:' + v.id)
                .setLabel(v.label)
                .setStyle(v.disabled ? ButtonStyle.Secondary : ButtonStyle.Primary);
            if (v.disabled) btn.setDisabled(true);
            row.addComponents(btn);
        }
        container.addActionRowComponents(row);
    }

    try {
        return await safeRespond(interaction, v2Payload({ components: [container] }));
    } catch (err) {
        return safeRespond(interaction, v2Payload(buildErrorContainer(String(err && err.message || err), 'Obfuscator')));
    }
}

async function handleObfVersionSelect(interaction) {
    // MUST acknowledge within 3s
    try {
        if (!(interaction.deferred || interaction.replied)) {
            await interaction.deferUpdate();
        }
    } catch (e) {
        console.warn('obfver deferUpdate', e && e.message);
        try { await interaction.deferUpdate(); } catch (_) {}
    }

    const uid = interaction.user && interaction.user.id;
    let version = null;
    if (interaction.customId && String(interaction.customId).startsWith('obfver:')) {
        version = String(interaction.customId).slice('obfver:'.length).replace(',', '.');
    }
    if (!version) {
        try { await interaction.followUp({ content: 'No version selected.', ephemeral: true }); } catch (_) {}
        return;
    }
    if (version === '14.9') {
        try { await interaction.followUp({ content: 'Luraph 14,9 is coming soon!', ephemeral: true }); } catch (_) {}
        return;
    }

    const verLabel = String(version).replace('.', ',');
    const loadCard = new ContainerBuilder().setAccentColor(THEME.load || 0x5865F2);
    loadCard.addTextDisplayComponents(new TextDisplayBuilder().setContent(
        '### ' + E.loading + '  Obfuscating with Luraph ' + verLabel + '...'
    ));
    try {
        await interaction.message.edit(v2Payload({ components: [loadCard] }));
    } catch (_) {}

    const job = takePendingObf(uid);
    if (!job || !job.content) {
        const errC = new ContainerBuilder().setAccentColor(THEME.err || 0xED4245);
        errC.addTextDisplayComponents(new TextDisplayBuilder().setContent(
            '### ' + E.error + '  Session expired\nRun `.obf` again with your script.'
        ));
        try { await interaction.message.edit(v2Payload({ components: [errC] })); } catch (_) {}
        return;
    }

    const member = interaction.member || null;
    const gid = interaction.guildId || null;
    const left = obfLeftThisWeek(uid, member, gid);
    if (left !== Infinity && left <= 0) {
        const errC = new ContainerBuilder().setAccentColor(THEME.err || 0xED4245);
        errC.addTextDisplayComponents(new TextDisplayBuilder().setContent(
            '### ' + E.error + '  Weekly limit reached\nFree: 5/week · Premium = unlimited'
        ));
        try { await interaction.message.edit(v2Payload({ components: [errC] })); } catch (_) {}
        return;
    }

    const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oblivion-obf-'));
    const inputPath = path.join(workDir, 'input.lua');
    const outputPath = path.join(workDir, 'protected.lua');
    try {
        fs.writeFileSync(inputPath, job.content, 'utf8');
        const packRoots = [
            path.join(__dirname, 'LURAPH_OBFUSCATORS'),
            path.join(__dirname, 'oblivion-obf-package', 'LURAPH_OBFUSCATORS'),
            path.join(__dirname, '..', 'LURAPH_OBFUSCATORS'),
        ];
        const packRoot = packRoots.find(r => fs.existsSync(path.join(r, 'run_version_obf.js')));
        let result;
        if (packRoot) {
            const { protectFile } = require(path.join(packRoot, 'run_version_obf.js'));
            result = protectFile(inputPath, outputPath, version);
        } else {
            const obfRootCandidates = [__dirname, path.join(__dirname, 'oblivion-obf-package')];
            const obfRoot = obfRootCandidates.find(root =>
                fs.existsSync(path.join(root, 'run_luraph_obf.js'))
            );
            if (!obfRoot) throw new Error('Obfuscator package not found (LURAPH_OBFUSCATORS missing)');
            try {
                const setup = require(path.join(obfRoot, 'obf-setup.js'));
                if (setup.ensureObfTools) await setup.ensureObfTools();
            } catch (_) {}
            const { protectFile } = require(path.join(obfRoot, 'run_luraph_obf.js'));
            result = protectFile(inputPath, outputPath);
            if (result && result.ok) result.version = version;
        }
        if (!result || !result.ok) {
            throw new Error((result && result.error) || 'Obfuscation failed');
        }
        if (left !== Infinity) bumpObfUsage(uid);

        let outText = fs.readFileSync(outputPath, 'utf8');
        // Hard guarantee: watermark matches selected version
        outText = outText.replace(
            /-- This file was protected using Luraph Obfuscator v[\d.]+ \[https:\/\/lura\.ph\/\]/g,
            '-- This file was protected using Luraph Obfuscator v' + String(version).replace(',', '.') + ' [https://lura.ph/]'
        );
        fs.writeFileSync(outputPath, outText, 'utf8');
        const outBuf = Buffer.from(outText, 'utf8');
        const safeBase = String(job.filename || 'script').replace(/\.[^.]+$/, '').slice(0, 40) || 'script';
        const outName = safeBase + '.luraph-' + String(version).replace('.', '_') + '.lua';
        const preview = outBuf.toString('utf8').slice(0, 400).split('```').join("'''");
        const leftAfter = obfLeftThisWeek(uid, member, gid);
        const leftLine = leftAfter === Infinity ? 'Unlimited' : String(leftAfter);
        const content =
            '### ' + E.check + '  ' + engineEmoji('luraph') + ' File Obfuscated With Luraph ' + verLabel + '!\n' +
            'Left Luraph Obfuscations: **' + leftLine + '**\n' +
            'Preview:\n```lua\n' + preview + '\n```';
        const file = new AttachmentBuilder(outBuf, { name: outName });
        const okC = new ContainerBuilder().setAccentColor(THEME.ok || 0x57F287);
        okC.addTextDisplayComponents(new TextDisplayBuilder().setContent(content));
        try {
            okC.addFileComponents(new FileBuilder().setURL('attachment://' + outName));
        } catch (_) {}
        const payload = v2Payload({ components: [okC], files: [file] });
        const edited = await interaction.message.edit(payload).then(() => true, () => false);
        if (!edited) {
            await interaction.followUp({ content: content, files: [file] }).catch(() => {});
        }
    } catch (err) {
        const msg = String(err && err.message || err).slice(0, 500);
        const errC = new ContainerBuilder().setAccentColor(THEME.err || 0xED4245);
        errC.addTextDisplayComponents(new TextDisplayBuilder().setContent(
            '### ' + E.error + '  ' + engineEmoji('luraph') + ' Luraph ' + verLabel + ' FAILED!\n```\n' + msg + '\n```'
        ));
        try {
            await interaction.message.edit(v2Payload({ components: [errC] }));
        } catch (_) {
            try { await interaction.followUp({ content: msg, ephemeral: true }); } catch (__) {}
        }
    } finally {
        try { fs.rmSync(workDir, { recursive: true, force: true }); } catch (_) {}
    }
}



// ---------------------------------------------------------------- .ai chat (free models)
// Asks the Oblivion website AI API. Keys stay on the website server, and the Kilo models
// (Nemotron, Kilo Auto, Solar Mini) work there without a key.
const AI_API_URL = process.env.AI_API_URL || 'https://oblivion-deobfuscator.vercel.app/api/ai';
const AI_MODELS = [
    { id: 'nvidia/nemotron-3.5-lightning:free', name: 'Nemotron 3.5 Lightning', desc: 'Fast chat, no daily limit' },
    { id: 'kilo-auto/free', name: 'Kilo Auto', desc: 'Picks a fast free model' },
    { id: 'upstage/solar-mini-4-5-free', name: 'Solar Mini 4.5', desc: 'Very fast small model' },
];

function aiModelById(id) {
    return AI_MODELS.find(m => m.id === id) || null;
}

function aiClip(text, max) {
    const s = String(text == null ? '' : text).trim();
    if (s.length <= max) return s;
    return s.slice(0, max - 20).replace(/\s+\S*$/, '') + '\n… (shortened)';
}

async function askOblivionAi(modelId, question) {
    const res = await fetch(AI_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ model: modelId, messages: [{ role: 'user', content: question }] }),
        signal: AbortSignal.timeout(120000),
    });
    let data = null;
    try { data = JSON.parse(String(await res.text()).trim()); } catch (_) { data = null; }
    if (!data) {
        return { ok: false, error: res.ok ? 'The AI service sent an empty answer.' : `The AI service did not answer (HTTP ${res.status}).` };
    }
    if (data.ok && data.reply) {
        return { ok: true, reply: String(data.reply).trim() };
    }
    return { ok: false, error: String(data.error || 'The AI service did not answer.') };
}

function buildAiPicker() {
    const select = new StringSelectMenuBuilder()
        .setCustomId('ai_model')
        .setPlaceholder('Choose a model')
        .addOptions(AI_MODELS.map(m => new StringSelectMenuOptionBuilder()
            .setLabel(m.name)
            .setDescription(m.desc)
            .setValue(m.id)));
    const row = new ActionRowBuilder().addComponents(select);
    return { content: '### AI chat\nPick a model. Then type your question in the box.', components: [row] };
}

async function handleAi(ctx) {
    return safeRespond(ctx, buildAiPicker());
}

async function handleAiModelSelect(interaction) {
    const model = aiModelById(String((interaction.values && interaction.values[0]) || ''));
    if (!model) {
        return interaction.reply({ content: 'Unknown model. Run `.ai` again.', ephemeral: true }).catch(() => {});
    }
    const modal = new ModalBuilder()
        .setCustomId('ai_ask:' + model.id)
        .setTitle(('Ask ' + model.name).slice(0, 45));
    const input = new TextInputBuilder()
        .setCustomId('question')
        .setLabel('Your question')
        .setStyle(TextInputStyle.Paragraph)
        .setPlaceholder('Type your question here...')
        .setMaxLength(2000)
        .setRequired(true);
    modal.addComponents(new ActionRowBuilder().addComponents(input));
    await interaction.showModal(modal);
    // Replace the picker with a short note so the menu cannot be started twice by accident.
    try {
        await interaction.message.edit({
            content: `Model selected: **${model.name}**. Type your question in the box.`,
            components: [],
        });
    } catch (_) {}
}

async function handleAiQuestion(interaction) {
    const modelId = String(interaction.customId || '').slice('ai_ask:'.length);
    const model = aiModelById(modelId);
    const userId = interaction.user.id;
    const ping = `<@${userId}>`;
    if (!model) {
        return interaction.reply({ content: 'Unknown model. Run `.ai` again.', ephemeral: true }).catch(() => {});
    }
    let question = '';
    try { question = String(interaction.fields.getTextInputValue('question') || '').trim(); } catch (_) { question = ''; }
    if (!question) {
        return interaction.reply({ content: 'Please type a question.', ephemeral: true }).catch(() => {});
    }
    await interaction.reply({ content: `${E.loading} **${model.name}** IS THINKING...`, allowedMentions: { parse: [] } });
    let result;
    try {
        result = await askOblivionAi(model.id, question);
    } catch (err) {
        const name = String((err && err.name) || '');
        result = {
            ok: false,
            error: name === 'TimeoutError' || name === 'AbortError'
                ? 'The AI service did not answer in time.'
                : 'The AI service did not answer. Try again in a moment.',
        };
        console.error('ai chat failed:', err && err.message);
    }
    let payload;
    if (result.ok) {
        const reply = aiClip(result.reply, 1700);
        payload = {
            content: `### ${E.check} ${model.name}\n${reply}\n\n${ping}`,
            allowedMentions: { parse: [], users: [userId] },
        };
    } else {
        payload = {
            content: `${E.error} **${model.name}** could not answer. ${result.error}\n\n${ping}`,
            allowedMentions: { parse: [], users: [userId] },
        };
    }
    try {
        await interaction.editReply(payload);
    } catch (err) {
        try { await interaction.followUp(payload); } catch (_) {}
    }
}

async function handlePrefixCommand(message) {
    if (!message || message.author.bot || message.webhookId) return;
    const raw = message.content || '';
    if (!raw.startsWith(PREFIX)) return;
    const m = /^\.([a-z]+)(?:[ \t\r\n]+([\s\S]*))?$/i.exec(raw);
    if (!m) return;
    const name = m[1].toLowerCase();
    if (!PREFIX_COMMANDS.has(name)) return;

    // Must be in Oblivion home server to use the bot (except owner / sethome / help)
    if (!['sethome', 'help'].includes(name)) {
        const okHome = await requireHomeMembership(message, async (msg) => {
            try { await message.reply({ content: msg }); } catch (_) {}
        });
        if (!okHome) return;
    }

    if (!message.guildId) {
        let why = null;
        if (!DM_COMMANDS.has(name)) why = 'This command only works in a server.';
        else if (!await hasDmPremium(message.author.id)) why = 'Using the bot in DMs is **premium only**. Get the premium role in the server, then try again.';
        if (why) { try { await message.reply({ content: why }); } catch (_) {} return; }
    }
    if (message.guild && message.member && !configHub.canSpeakHere(message) && !isOwner(message.author.id)) {
        // staff role restricted to configured channels
        try { await message.delete(); } catch (_) {}
        return;
    }
    if (STATE.maintenance && !isOwner(message.author.id)) {
        try { await message.reply(v2Payload({ components: [buildMaintenanceNotice()] })); } catch (_) {}
        return;
    }
    touchUsage();
    bump('commands', '.' + (/^maint/.test(name) ? 'maintenance' : name));
    if (ADMIN_COMMANDS.has(name)) {
        try { await handleAdminCommand(message, name, m[2]); } catch (err) { console.error('admin command failed:', err && err.message); }
        return;
    }
    const input = await buildPrefixInput(message, name, m[2]);
    const ctx = new PrefixContext(message, name, input);
    if (!await safeDefer(ctx)) return;
    try {
        if (name === 'get' && !input.url) {
            return await safeRespond(ctx, v2Payload(buildErrorContainer(
                `Send a link after the command, like \`${PREFIX}${name} <link>\`.`, 'Missing Link')));
        }
        switch (name) {
            case 'obf': return await handleObf(ctx);
            case 'deob': {
                if (message.guild) {
                    const deobCh = STATE.deobChannels && STATE.deobChannels[message.guildId];
                    const isGuildOwner = message.guild.ownerId === message.author.id;
                    if (deobCh && message.channelId !== deobCh && !isOwner(message.author.id) && !isGuildOwner) {
                        return await safeRespond(ctx, v2Payload(buildErrorContainer(
                            `Deobfuscator commands only work in <#${deobCh}> on this server (server owner exempt).`,
                            'Wrong channel')));
                    }
                    if (!deobCh && !configHub.canUseDeobHere(message)) {
                        return await safeRespond(ctx, v2Payload(buildErrorContainer(
                            'Deobfuscator commands only work in the configured deob channel (Admins/Owners exempt). Ask staff or use `.config` / `.setdeobf`.',
                            'Wrong channel')));
                    }
                }
                return await handleDeob(ctx);
            }
            case 'get': return await handleGet(ctx);
            case 'dump': return await handleDumperTool(ctx);
            case 'l': return await handleEnvLog(ctx);
            case 'condumper': return await handleConstDump(ctx);
            case 'rename': {
                if (typeof handleRename === 'function') {
                    return await handleRename(ctx, { AttachmentBuilder });
                }
                return await safeRespond(ctx, v2Payload(buildErrorContainer(
                    'Rename module missing. Place rename_cmd.js and tools/renamer on the host.',
                    'Rename Unavailable')));
            }
            case 'detect': return await handleDetect(ctx);
            case 'ai': return await handleAi(ctx);
            case 'help': return await handleHelp(ctx);
        }
    } catch (err) {
        await reportInteractionError(ctx, err);
    }
}

client.on('messageCreate', (message) => {
    handlePrefixCommand(message).catch((err) => console.error('prefix command failed:', err && err.message));
});


client.on('guildMemberAdd', async (member) => {
    bump('newMembers');
    postWelcomer(member, true).catch(() => {});
    try { await syncHomeBoostPremium(member); } catch (_) {}
});

client.on('guildMemberUpdate', async (oldM, newM) => {
    try {
        const hid = getHomeGuildId();
        if (!hid || newM.guild?.id !== hid) return;
        const was = !!(oldM && oldM.premiumSince);
        const now = !!(newM && newM.premiumSince);
        if (was !== now) await syncHomeBoostPremium(newM);
    } catch (_) {}
});


client.on('guildMemberRemove', (member) => {
    postWelcomer(member, false).catch(() => {});
});
client.on('guildCreate', () => { bump('newServers'); });

client.on('interactionCreate', (interaction) => {
    handleInteraction(interaction).catch((err) => {

        reportInteractionError(interaction, err).catch(() => {});
    });
});

async function primeRuntimes() {
    try {
        // Always prefer ./binaries/dotnet (installed by ensure_dotnet.js)
        try {
            const ed = require('./ensure_dotnet');
            if (ed.applyDotnetEnv) ed.applyDotnetEnv();
        } catch (_) {}
        const { primeDotnet } = require('./deobfuscators/dotnet');
        let primePython = async () => null;
        try { ({ primePython } = require('./deobfuscators/hercules_deob')); } catch (_) {}
        const [dotnet, python] = await Promise.all([
            primeDotnet().catch(() => null),
            (typeof primePython === 'function' ? primePython() : Promise.resolve(null)).catch(() => null),
        ]);

        if (dotnet) {
            let version = '';
            let runtimes = '';
            try {
                const { stdout } = await runProcess(dotnet, ['--list-runtimes'], { timeout: 8000, maxBuffer: 65536 });
                runtimes = String(stdout || '').trim();
                const has8 = /Microsoft\.NETCore\.App 8\./.test(runtimes);
                const has9 = /Microsoft\.NETCore\.App 9\./.test(runtimes);
                version = [has8 && 'net8', has9 && 'net9'].filter(Boolean).join('+') || 'ok';
            } catch (_) {
                try {
                    const { stdout } = await runProcess(dotnet, ['--version'], { timeout: 5000, maxBuffer: 65536 });
                    version = String(stdout || '').trim();
                } catch (__) {}
            }
            console.log(`dotnet available: ${dotnet}${version ? ` (${version})` : ''}`);
            if (runtimes) {
                const lines = runtimes.split(/\n/).filter(l => /NETCore\.App/.test(l)).slice(0, 6);
                for (const l of lines) console.log('  ' + l);
            }
        } else {
            console.warn('dotnet NOT found - IronBrew 2 (.NET 9), 77fuscator (.NET 8) and MoonSec (.NET 8) will all fail.');
            console.warn('Expected path: ' + require('path').join(__dirname, 'binaries', 'dotnet', 'dotnet'));
        }

        if (python) console.log(`python available: ${python}`);
        else console.warn('python3 NOT found - the Hercules engine will fail. On Render use the included Dockerfile.');
    } catch (e) {
        console.warn('runtime probe failed:', e && e.message);
    }
}


// ---- LURAPH_15,1 engine: chmod bins on every start so Pterodactyl/panel uploads stay executable

function ensureLuraph147Bins() {
    const roots = [
        path.join(__dirname, 'deobfuscators', 'LURAPH_14,7'),
        path.join(__dirname, 'LURAPH_14,7'),
        path.join(__dirname, 'LURAPH_14.7'),
        path.join(process.cwd(), 'deobfuscators', 'LURAPH_14,7'),
        path.join(process.cwd(), 'LURAPH_14,7'),
        path.join(process.cwd(), 'deobfuscators', 'LURAPH_14.7'),
    ];
    const rels = [
        'engine/bin/luau', 'engine/bin/luau-ast',
        'engine/bin/luau.exe', 'engine/bin/luau-ast.exe',
        'complete_147.py', 'beautify_rename.py', 'run_deob.js', 'envelope_147.py', 'lift_147.py',
    ];
    let hit = 0;
    for (const root of roots) {
        if (!fs.existsSync(path.join(root, 'complete_147.py')) && !fs.existsSync(path.join(root, 'engine', 'deob.js'))) continue;
        for (const rel of rels) {
            const p = path.join(root, rel);
            if (!fs.existsSync(p)) continue;
            try { fs.chmodSync(p, 0o755); hit++; } catch (_) {}
        }
        const binDir = path.join(root, 'engine', 'bin');
        try {
            if (fs.existsSync(binDir)) {
                for (const name of fs.readdirSync(binDir)) {
                    try { fs.chmodSync(path.join(binDir, name), 0o755); hit++; } catch (_) {}
                }
            }
        } catch (_) {}

        // Copy linux bins to /tmp as fallback (helps noexec / fuse mounts) + set env for engine
        try {
            const luauSrc = path.join(binDir, 'luau');
            const astSrc = path.join(binDir, 'luau-ast');
            if (fs.existsSync(luauSrc)) {
                try {
                    fs.copyFileSync(luauSrc, '/tmp/luau147');
                    fs.chmodSync('/tmp/luau147', 0o755);
                    process.env.LURAPH_LUAU = '/tmp/luau147';
                    hit++;
                } catch (e) {
                    // if copy fails, still point env at local if executable
                    process.env.LURAPH_LUAU = process.env.LURAPH_LUAU || luauSrc;
                }
            }
            if (fs.existsSync(astSrc)) {
                try {
                    fs.copyFileSync(astSrc, '/tmp/luau-ast147');
                    fs.chmodSync('/tmp/luau-ast147', 0o755);
                    process.env.LURAPH_LUAU_AST = '/tmp/luau-ast147';
                    hit++;
                } catch (e) {
                    process.env.LURAPH_LUAU_AST = process.env.LURAPH_LUAU_AST || astSrc;
                }
            }
            // Prefer local if it is actually executable
            try {
                fs.accessSync(luauSrc, fs.constants.X_OK);
                process.env.LURAPH_LUAU = luauSrc;
            } catch (_) {}
            try {
                fs.accessSync(astSrc, fs.constants.X_OK);
                process.env.LURAPH_LUAU_AST = astSrc;
            } catch (_) {}
        } catch (_) {}

        if (hit) console.log(`[setup] LURAPH_14,7 bins ok (${hit}) @ ${root} luau=${process.env.LURAPH_LUAU || '?'} ast=${process.env.LURAPH_LUAU_AST || '?'}`);
        break;
    }
}

function ensureLuraph151Bins() {
    const roots = [
        path.join(__dirname, 'LURAPH_15,1'),
        path.join(__dirname, 'LURAPH_15.1'),
        path.join(__dirname, 'LURAPH_15_1'),
        path.join(process.cwd(), 'LURAPH_15,1'),
    ];
    const rels = [
        'bin/luraph-deob',
        'bin/luraph-deob.exe',
        'src/native/target/release/luraph-deob',
        'src/native/target/release/luraph-deob.exe',
        'src/bin/linux-x86_64/luau',
        'src/bin/linux-x86_64/luau-ast',
        'src/bin/windows-x86_64/luau.exe',
        'src/bin/windows-x86_64/luau-ast.exe',
        'bin/linux-x86_64/luau',
        'bin/linux-x86_64/luau-ast',
        'run_deob.js',
    ];
    let hit = 0;
    for (const root of roots) {
        if (!fs.existsSync(path.join(root, 'src', 'runtime', 'envlog.luau')) && !fs.existsSync(path.join(root, 'bin', 'luraph-deob'))) continue;
        for (const rel of rels) {
            const p = path.join(root, rel);
            if (!fs.existsSync(p)) continue;
            try { fs.chmodSync(p, 0o755); hit++; } catch (_) {}
        }
        if (hit) console.log(`[setup] LURAPH_15,1 chmod ok (${hit} files) @ ${root}`);
        break;
    }
    if (!hit) console.warn('[setup] LURAPH_15,1 not found next to bot.js (optional until 15.1 deob is used)');
}


// ---------------------------------------------------------------- stability: survive silent kills
if (!global.__OBLIVION_PROCESS_GUARDS__) {
    global.__OBLIVION_PROCESS_GUARDS__ = true;
    process.on('unhandledRejection', (reason, promise) => {
        const msg = reason && reason.stack ? reason.stack : String(reason);
        console.error('[✖] unhandledRejection (kept alive):', msg.slice(0, 2000));
    });
    process.on('uncaughtException', (err) => {
        const msg = err && err.stack ? err.stack : String(err);
        console.error('[✖] uncaughtException (kept alive):', msg.slice(0, 2000));
        // do NOT process.exit — host will restart if truly dead
    });
    process.on('warning', (w) => {
        try { console.warn('[warn]', w && w.name, w && w.message); } catch (_) {}
    });
    // heartbeat every 5 min so logs show the process is alive + memory pressure
    setInterval(() => {
        try {
            const m = process.memoryUsage();
            const mb = (n) => (n / 1024 / 1024).toFixed(1);
            const guilds = (typeof client !== 'undefined' && client.guilds) ? client.guilds.cache.size : '?';
            const ws = (typeof client !== 'undefined' && client.ws) ? client.ws.status : '?';
            console.log(`[♥] alive guilds=${guilds} ws=${ws} rss=${mb(m.rss)}MB heap=${mb(m.heapUsed)}/${mb(m.heapTotal)}MB`);
        } catch (e) {
            console.log('[♥] alive (stats failed)');
        }
    }, 5 * 60 * 1000).unref?.();
}

client.once('clientReady', async () => {
    console.log(`[✔] Logged in as ${client.user.tag}`);
    console.log(`Serving ${client.guilds.cache.size} guilds`);
    try { ensureLuraph147Bins(); } catch (e) { console.warn('[setup] LURAPH_14,7 chmod:', e && e.message); }
    try { ensureLuraph151Bins(); } catch (e) { console.warn('[setup] LURAPH_15,1 chmod:', e && e.message); }
    applyPresence();
    primeRuntimes();
    joinSavedVoice()
        .then((r) => {
            if (r && r.ok) {
                const nm = r.channel && r.channel.name ? r.channel.name : (r.guildId || 'voice');
                console.log(`[voice] joined #${nm}`);
            } else if (STATE.voice || (STATE.voices && Object.keys(STATE.voices).length)) {
                console.warn('[voice]', (r && r.error) || 'join failed');
            }
        })
        .catch((e) => console.error('[voice] join failed:', e && e.message));
    if (STATE.ownerstats) { refreshOwnerStats(); startStatsTimer(); }
    warmWelcomerMembers();
    resumeGiveaways();
    await registerCommands();
});

client.on('error', (error) => {
    console.error('[✖] Discord client error:', error && error.stack ? error.stack : error);
});
client.on('warn', (info) => {
    console.warn('[discord warn]', info);
});
client.on('shardError', (error, shardId) => {
    console.error('[✖] shardError', shardId, error && error.message ? error.message : error);
});
client.on('shardDisconnect', (event, shardId) => {
    console.warn('[discord] shardDisconnect', shardId, event && event.code, event && event.reason);
});
client.on('shardReconnecting', (shardId) => {
    console.log('[discord] shardReconnecting', shardId);
});
client.on('shardResume', (shardId, replayed) => {
    console.log('[discord] shardResume', shardId, 'replayed', replayed);
});
client.on('invalidated', () => {
    console.error('[✖] Discord session invalidated — token/session dead. Waiting for host restart.');
});


function getApiKeys() {
    const fromState = Array.isArray(STATE.apiKeys) ? STATE.apiKeys : [];
    return new Set([...API_KEYS_DEFAULT, ...fromState].map(String).filter(Boolean));
}
function apiKeyValid(key) {
    return !!(key && getApiKeys().has(String(key).trim()));
}
function apiKeyFingerprint(key) {
    return require('crypto').createHash('sha256').update(String(key || '')).digest('hex');
}
function apiKeyIsDisabled(key) {
    if (!key) return false;
    const fp = apiKeyFingerprint(key);
    return !!(STATE.apiKeyStatus && STATE.apiKeyStatus[fp] && STATE.apiKeyStatus[fp].enabled === false);
}
function apiKeyLabel(key) {
    const v = String(key || '');
    return v.length > 12 ? v.slice(0, 6) + '…' + v.slice(-4) : 'key-' + apiKeyFingerprint(v).slice(0, 8);
}
function recordApiRequest(req, { key = '', session = null, endpoint = '', engine = '', status = 200, error = '' } = {}) {
    req.__apiLogged = true;
    const headers = req.headers || {};
    const origin = String(headers.origin || headers.referer || '');
    const botId = String(headers['x-client-discord-id'] || headers['x-discord-bot-id'] || headers['x-bot-id'] || '').replace(/[^0-9]/g, '').slice(0, 24);
    const kind = session ? 'website-session' : (origin ? 'website' : (botId ? 'discord-bot' : 'api-client'));
    const identity = session ? String(session.userId) : (kind === 'website' ? origin : (botId || 'unknown'));
    const fp = key ? apiKeyFingerprint(key) : (session ? ('website-session:' + session.userId) : 'no-key');
    const label = key ? apiKeyLabel(key) : 'Discord session';
    const now = new Date().toISOString();
    if (!STATE.apiKeyUsage) STATE.apiKeyUsage = {};
    if (!STATE.apiAudit) STATE.apiAudit = [];
    if (!STATE.apiAlerts) STATE.apiAlerts = [];
    const usage = STATE.apiKeyUsage[fp] || (STATE.apiKeyUsage[fp] = {
        label, total: 0, endpoints: {}, engines: {}, identities: [], lastUsed: null, enabled: true
    });
    usage.total++;
    usage.endpoints[endpoint] = (usage.endpoints[endpoint] || 0) + 1;
    if (engine) usage.engines[engine] = (usage.engines[engine] || 0) + 1;
    usage.lastUsed = now;
    usage.label = label;
    const identityKey = kind + ':' + identity;
    const prior = (usage.identities || []).find(x => x.key === identityKey);
    if (!prior) {
        usage.identities = usage.identities || [];
        usage.identities.push({ key: identityKey, kind, identity, firstSeen: now, lastSeen: now, count: 1 });
        if (usage.identities.length > 1) {
            const alert = {
                id: newToken(), at: now, key: label, fingerprint: fp,
                message: `API key ${label} used by multiple clients`,
                identities: usage.identities.slice(-6).map(x => ({ kind: x.kind, identity: x.identity }))
            };
            STATE.apiAlerts.unshift(alert);
            STATE.apiAlerts = STATE.apiAlerts.slice(0, 250);
        }
    } else { prior.lastSeen = now; prior.count++; }
    const auditEntry = {
        at: now, key: label, fingerprint: fp, endpoint, engine: engine || null,
        source: kind, identity, origin: origin || null, botId: botId || null,
        status: Number(status) || 0, error: String(error || '').slice(0, 180)
    };
    STATE.apiAudit.unshift(auditEntry);
    STATE.apiAudit = STATE.apiAudit.slice(0, 5000); // dashboard cache; full history is appended below
    try {
        const auditFile = process.env.API_AUDIT_FILE || path.join(__dirname, 'data', 'api_audit.jsonl');
        fs.mkdirSync(path.dirname(auditFile), { recursive: true });
        fs.appendFileSync(auditFile, JSON.stringify(auditEntry) + '\\n', 'utf8');
        saveState();
    } catch (e) { console.warn('[api] audit write failed:', e && e.message); }
}

function isWebsiteKey(key) {
    return String(key || '').trim() === String(WEBSITE_API_KEY).trim();
}
function engineDisabledForKey(engineId, key) {
    // Website sessions are authorized independently of API keys and retain full engine access.
    if (!key || isWebsiteKey(key)) return false;
    const list = Array.isArray(STATE.apiDisabledEngines) ? STATE.apiDisabledEngines : [];
    return list.map(String).includes(String(engineId));
}
function bumpWebStat(field, engine) {
    if (!STATE.webStats) STATE.webStats = { visits: 0, logins: 0, deobOk: 0, deobErr: 0, engines: {}, lastVisit: null };
    if (field === 'engines' && engine) STATE.webStats.engines[engine] = (STATE.webStats.engines[engine] || 0) + 1;
    else if (field) STATE.webStats[field] = (STATE.webStats[field] || 0) + 1;
    if (field === 'visits') STATE.webStats.lastVisit = new Date().toISOString();
    try { saveState(); } catch (_) {}
}
function readJsonBody(req, limit) {
    return new Promise((resolve, reject) => {
        const chunks = []; let size = 0;
        req.on('data', (c) => {
            size += c.length;
            if (size > limit) { reject(Object.assign(new Error('Body too large'), { code: 413 })); req.destroy(); return; }
            chunks.push(c);
        });
        req.on('end', () => {
            const raw = Buffer.concat(chunks).toString('utf8');
            if (!raw) return resolve({});
            try { resolve(JSON.parse(raw)); }
            catch (e) { reject(Object.assign(new Error('Invalid JSON body'), { code: 400 })); }
        });
        req.on('error', reject);
    });
}
function apiJson(res, status, obj) {
    const body = JSON.stringify(obj);
    res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': Buffer.byteLength(body),
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type, X-API-Key, Authorization, X-Session-Token, X-Client-Discord-ID, X-Discord-Bot-ID',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
    });
    res.end(body);
}
function extractApiKey(req, body) {
    const h = req.headers || {};
    if (h['x-api-key']) return String(h['x-api-key']).trim();
    if (h.authorization && /^Bearer\s+/i.test(h.authorization)) return String(h.authorization).replace(/^Bearer\s+/i, '').trim();
    if (body && (body.api_key || body.apiKey)) return String(body.api_key || body.apiKey).trim();
    try { const u = new URL(req.url || '/', 'http://localhost'); if (u.searchParams.get('api_key')) return u.searchParams.get('api_key').trim(); } catch (_) {}
    return '';
}

const WEB_SESSIONS = new Map();
const WEB_SESSIONS_FILE = process.env.WEB_SESSIONS_FILE || path.join(path.dirname(STATE_FILE), 'web_sessions.json');
function loadWebSessions() {
    try {
        const raw = JSON.parse(fs.readFileSync(WEB_SESSIONS_FILE, 'utf8'));
        const now = Date.now();
        let restored = 0;
        for (const [tok, s] of Object.entries(raw || {})) {
            if (!tok || !s || typeof s !== 'object' || !s.userId) continue;
            if (s.exp && now > s.exp) continue;
            WEB_SESSIONS.set(tok, s); restored++;
        }
        if (restored) console.log(`[web] restored ${restored} login session(s)`);
    } catch (_) {}
}
function saveWebSessions() {
    try {
        fs.mkdirSync(path.dirname(WEB_SESSIONS_FILE), { recursive: true });
        const tmp = WEB_SESSIONS_FILE + '.tmp';
        fs.writeFileSync(tmp, JSON.stringify(Object.fromEntries(WEB_SESSIONS)));
        fs.renameSync(tmp, WEB_SESSIONS_FILE);
    } catch (e) { console.warn('[web] session save failed:', e && e.message); }
}
loadWebSessions();
const OAUTH_PENDING = new Map();
function newToken() { return require('crypto').randomBytes(24).toString('hex'); }

async function resolveDiscordMemberFlags(userId) {
    const owner = isOwner(userId);
    let premium = isPremium(userId, null, STATE.homeGuildId) || !!(STATE.luraph && STATE.luraph[userId]);
    let admin = isAdmin(userId, null, STATE.homeGuildId);
    const homeId = STATE.homeGuildId;
    if (homeId && typeof client !== 'undefined' && client.guilds) {
        try {
            const g = client.guilds.cache.get(homeId) || await client.guilds.fetch(homeId).catch(() => null);
            if (g) {
                const m = await g.members.fetch(userId).catch(() => null);
                if (m) {
                    premium = premium || isPremium(userId, m, homeId);
                    admin = admin || isAdmin(userId, m, homeId);
                }
            }
        } catch (_) {}
    }
    return { owner, premium: !!(owner || premium), admin: !!(owner || admin) };
}

function getSession(req, body) {
    const h = req.headers || {};
    let tok = '';
    if (h.authorization && /^Bearer\s+/i.test(h.authorization)) tok = h.authorization.replace(/^Bearer\s+/i, '').trim();
    if (!tok && h['x-session-token']) tok = String(h['x-session-token']).trim();
    if (!tok && body && body.session) tok = String(body.session).trim();
    try { const u = new URL(req.url || '/', 'http://localhost'); if (!tok) tok = u.searchParams.get('session') || ''; } catch (_) {}
    if (!tok) return null;
    const s = WEB_SESSIONS.get(tok);
    if (!s) return null;
    if (s.exp && Date.now() > s.exp) { WEB_SESSIONS.delete(tok); saveWebSessions(); return null; }
    return { token: tok, ...s };
}

async function apiHandleDeobfuscate(script, engine, key) {
    const content = String(script || '');
    if (!content.trim()) return { ok: false, error: 'Empty script' };
    if (Buffer.byteLength(content, 'utf8') > API_MAX_BODY) return { ok: false, error: `Script too large (max ${API_MAX_BODY} bytes)` };
    let obfType = String(engine || 'auto').toLowerCase().trim();
    let detection = null;
    if (!obfType || obfType === 'auto' || obfType === 'detect') {
        detection = detectObfuscator(content);
        obfType = (detection && (detection.type || detection.id || detection.name)) || null;
        if (!obfType) return { ok: false, error: 'Could not detect obfuscator', detection };
    }
    const aliases = {
        luraph: 'luraphv147', 'luraph14.7': 'luraphv147', 'luraph14,7': 'luraphv147',
        'luraph14.8': 'luraphv148', 'luraph14,8': 'luraphv148',
        'luraph15.0': 'luraphv15', 'luraph15': 'luraphv15',
        'luraph15.1': 'luraphv151', 'luraph15.2': 'luraphv152',
        ib2: 'ironbrew2', ironbrew: 'ironbrew2',
    };
    if (aliases[obfType]) obfType = aliases[obfType];
    if (engineDisabledForKey(obfType, key)) {
        return { ok: false, error: `Engine "${obfType}" is temporarily disabled for API keys.`, engine: obfType };
    }
    const result = await deobfuscate(content, 'api.lua', obfType, {});
    if (!result || !result.success) {
        bumpWebStat('deobErr');
        return { ok: false, error: (result && result.error) || 'Deobfuscation failed', engine: obfType, detection };
    }
    bumpWebStat('deobOk');
    bumpWebStat('engines', obfType);
    return { ok: true, engine: obfType, detection: detection || { type: obfType }, output: result.output, stats: result.stats || null, brand: 'Deobfuscated by gg/obliviondbf' };
}

async function apiHandleRename(script) {
    const content = String(script || '');
    if (!content.trim()) return { ok: false, error: 'Missing script' };
    try {
        let out = content;
        if (typeof semanticRenameL === 'function') out = semanticRenameL(out);
        if (typeof cleanDevirtGarbage === 'function') out = cleanDevirtGarbage(out);
        if (typeof polishLua === 'function') out = polishLua(out);
        if (typeof beautifyLua === 'function') out = beautifyLua(out);
        // ensure brand header
        if (out && !/^--\s*.*obliviondbf/i.test(out.split('\n')[0] || '')) {
            const brand = (typeof BRAND_LINES !== 'undefined' && BRAND_LINES.rename) ? BRAND_LINES.rename : 'Renamed by gg/obliviondbf';
            out = `-- ${brand}\n\n` + out.replace(/^--\s*.*obliviondbf[^\n]*\n+/i, '');
        }
        return { ok: true, output: out, brand: 'Renamed by gg/obliviondbf' };
    } catch (e) {
        return { ok: false, error: String(e && e.message || e) };
    }
}

async function apiHandleEnvlog(script, opts = {}) {
    const content = String(script || '');
    if (!content.trim()) return { ok: false, error: 'Missing script' };
    try {
        const available = envlogger.isAvailable();
        if (!available.ok) {
            return { ok: false, error: `Env logger unavailable: ${available.reason || 'not installed'}` };
        }
        const result = await envlogger.runDump(content, opts.notes ? { notes: true } : {});
        if (!result || !result.success) {
            return { ok: false, error: (result && result.error) || 'Env log failed' };
        }
        const dump = result.dump != null ? String(result.dump) : (result.output || '');
        return {
            ok: true,
            output: dump,
            dump: dump,
            stats: result.stats || null,
            brand: 'env loggt by gg/obliviondbf',
        };
    } catch (e) {
        return { ok: false, error: String(e && e.message || e) };
    }
}

async function apiHandleObfuscate(script, version, userId) {
    const content = String(script || '');
    if (!content.trim()) return { ok: false, error: 'Missing script' };
    let ver = String(version || '14.7').replace(',', '.');
    if (ver === '14.9') return { ok: false, error: 'Luraph 14.9 is coming soon' };
    const allowed = new Set(['14.7', '14.8', '15.0', '15.1', '15.2']);
    if (!allowed.has(ver)) {
        return { ok: false, error: `Unsupported version "${ver}". Use: 14.7, 14.8, 15.0, 15.1, 15.2` };
    }
    // Free Luraph gate for website (STATE.freeLuraph) — API keys always allowed; optional user limit
    if (userId && typeof obfLeftThisWeek === 'function') {
        const left = obfLeftThisWeek(userId, null, STATE.homeGuildId);
        if (left !== Infinity && left <= 0) {
            return { ok: false, error: 'Weekly free obfuscation limit reached (5/week). Premium = unlimited.' };
        }
    }
    const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oblivion-obf-api-'));
    const inputPath = path.join(workDir, 'input.lua');
    const outputPath = path.join(workDir, 'protected.lua');
    try {
        fs.writeFileSync(inputPath, content, 'utf8');
        const packRoots = [
            path.join(__dirname, 'LURAPH_OBFUSCATORS'),
            path.join(__dirname, 'oblivion-obf-package', 'LURAPH_OBFUSCATORS'),
            path.join(__dirname, '..', 'LURAPH_OBFUSCATORS'),
        ];
        const packRoot = packRoots.find(r => fs.existsSync(path.join(r, 'run_version_obf.js')));
        let result;
        if (packRoot) {
            const { protectFile } = require(path.join(packRoot, 'run_version_obf.js'));
            result = protectFile(inputPath, outputPath, ver);
        } else {
            const obfRootCandidates = [__dirname, path.join(__dirname, 'oblivion-obf-package')];
            const obfRoot = obfRootCandidates.find(root =>
                fs.existsSync(path.join(root, 'run_luraph_obf.js'))
            );
            if (!obfRoot) throw new Error('Obfuscator package not found (LURAPH_OBFUSCATORS missing)');
            try {
                const setup = require(path.join(obfRoot, 'obf-setup.js'));
                if (setup.ensureObfTools) await setup.ensureObfTools();
            } catch (_) {}
            const { protectFile } = require(path.join(obfRoot, 'run_luraph_obf.js'));
            result = protectFile(inputPath, outputPath);
            if (result && result.ok) result.version = ver;
        }
        if (!result || !result.ok) {
            throw new Error((result && result.error) || 'Obfuscation failed');
        }
        if (userId && typeof bumpObfUsage === 'function') {
            try { bumpObfUsage(userId); } catch (_) {}
        }
        let outText = fs.readFileSync(outputPath, 'utf8');
        outText = outText.replace(
            /-- This file was protected using Luraph Obfuscator v[\d.]+ \[https:\/\/lura\.ph\/\]/g,
            '-- This file was protected using Luraph Obfuscator v' + ver + ' [https://lura.ph/]'
        );
        return {
            ok: true,
            version: ver,
            output: outText,
            size: Buffer.byteLength(outText, 'utf8'),
            brand: 'CHECK File Obfuscated With Luraph ' + ver.replace('.', ',') + '!',
        };
    } catch (e) {
        return { ok: false, error: String(e && e.message || e), version: ver };
    } finally {
        try { fs.rmSync(workDir, { recursive: true, force: true }); } catch (_) {}
    }
}

function apiNormalizePath(pathOnly) {
    // Accept both /api/foo and /foo (and case variants)
    let p = String(pathOnly || '/').replace(/\/+$/, '') || '/';
    const lower = p.toLowerCase();
    const map = {
        '/deobfuscate': '/api/deobfuscate',
        '/api/deobfuscate': '/api/deobfuscate',
        '/engines': '/api/engines',
        '/api/engines': '/api/engines',
        '/rename': '/api/rename',
        '/renamer': '/api/rename',
        '/api/rename': '/api/rename',
        '/api/renamer': '/api/rename',
        '/envlogger': '/api/envlogger',
        '/env-logger': '/api/envlogger',
        '/env logger': '/api/envlogger',
        '/api/envlogger': '/api/envlogger',
        '/api/env-logger': '/api/envlogger',
        '/detect': '/api/detect',
        '/api/detect': '/api/detect',
        '/fetch': '/api/fetch',
        '/api/fetch': '/api/fetch',
        '/obfuscate': '/api/obfuscate',
        '/api/obfuscate': '/api/obfuscate',
    };
    return map[lower] || p;
}



if (require.main === module) {
    const token = getToken();
    if (!token) {

        console.error('DISCORD_TOKEN not set - put it in the .env file (see .env.example). Starting in WEB-ONLY mode (bot offline)');
        const allKeys = Object.keys(process.env);
        console.error('Filtered TOKEN/DISCORD/CLIENT keys:', allKeys.filter(k=>/TOKEN|DISCORD|CLIENT/i.test(k)).join(', ') || '(none)');
    }

    // Plugged/Pterodactyl sets SERVER_PORT (allocation). PORT is also common.
    const PORT = Number(process.env.SERVER_PORT || process.env.PORT || 3000) || 3000;
    const DISCORD_OAUTH_ID = process.env.DISCORD_CLIENT_ID || process.env.CLIENT_ID || '';
    const DISCORD_OAUTH_SECRET = process.env.DISCORD_CLIENT_SECRET || process.env.CLIENT_SECRET || '';
    // Callback on allocation port 30195 (override via env). After login → main page.
    const PUBLIC_HOST = process.env.PUBLIC_HOST || 'fr2.plugged.host';
    const PUBLIC_PORT = process.env.PUBLIC_PORT || process.env.SERVER_PORT || process.env.PORT || PORT || 30195;
    const PUBLIC_BASE = process.env.PUBLIC_BASE || (`http://${PUBLIC_HOST}:${PUBLIC_PORT}`);
    const OAUTH_REDIRECT = process.env.DISCORD_REDIRECT_URI || (`${PUBLIC_BASE}/api/auth/callback`);
    const FRONTEND_URL = process.env.FRONTEND_URL || process.env.WEB_URL || (PUBLIC_BASE + '/');

    const healthServer = http.createServer(async (req, res) => {
        let pathOnly = String(req.url || '/').split('?')[0];
        pathOnly = apiNormalizePath(pathOnly);
        if (/^\/api\/(?:engines|detect|fetch|deobfuscate|rename|envlogger|obfuscate)$/.test(pathOnly)) {
            res.on('finish', () => {
                if (req.__apiLogged) return;
                const auth = req.__apiAuth || {};
                const key = auth.key || extractApiKey(req, {});
                const sess = auth.sess || getSession(req, {});
                recordApiRequest(req, { key, session: sess, endpoint: req.method + ' ' + pathOnly,
                    status: res.statusCode, error: res.statusCode >= 400 ? 'Request failed' : '' });
            });
        }
        if (req.method === 'OPTIONS') {
            res.writeHead(204, {
                'Access-Control-Allow-Origin': '*',
                'Access-Control-Allow-Headers': 'Content-Type, X-API-Key, Authorization, X-Session-Token, X-Client-Discord-ID, X-Discord-Bot-ID',
                'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
            });
            res.end();
            return;
        }

        if (pathOnly === '/health' && req.method === 'GET') {
            res.writeHead(200, { 'Content-Type': 'text/plain', 'Access-Control-Allow-Origin': '*' });
            res.end('OK');
            return;
        }

        // Static UI
        if ((req.method === 'GET' || req.method === 'HEAD') && (pathOnly === '/' || pathOnly === '/index.html')) {
            const htmlPath = path.join(__dirname, 'index.html');
            let body;
            try { body = fs.readFileSync(htmlPath, 'utf8'); }
            catch (_) { body = '<!doctype html><title>Oblivion</title><p>API running. Add index.html next to bot.js.</p>'; }
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': Buffer.byteLength(body), 'X-Content-Type-Options': 'nosniff' });
            res.end(req.method === 'HEAD' ? undefined : body);
            return;
        }

        // API key disabled state is enforced consistently before every protected API route.
        async function authorizeApiRequest(body = {}) {
            const key = extractApiKey(req, body);
            const sess = getSession(req, body);
            req.__apiAuth = { key, sess };
            if (!apiKeyValid(key) && !sess) return { ok: false, status: 401, error: 'Invalid or missing API key / session', key, sess };
            if (sess && (STATE.webBans || []).includes(sess.userId)) return { ok: false, status: 403, error: 'Banned', key, sess };
            if (key && apiKeyIsDisabled(key)) return { ok: false, status: 403, error: 'Go build your own shit Love you Deactivated😘', key, sess, disabled: true };
            return { ok: true, key, sess };
        }
        if (pathOnly === '/api/engines' && req.method === 'GET') {
            const key = extractApiKey(req, {});
            const webSession = getSession(req, {});
            if (key && apiKeyIsDisabled(key)) {
                recordApiRequest(req, { key, endpoint: 'GET /engines', status: 403, error: 'API key disabled' });
                return apiJson(res, 403, { ok: false, error: 'Go build your own shit Love you Deactivated😘' });
            }
            if (key && apiKeyValid(key)) recordApiRequest(req, { key, session: webSession, endpoint: 'GET /engines', status: 200 });
            else if (webSession) recordApiRequest(req, { session: webSession, endpoint: 'GET /engines', status: 200 });
            let list = API_ENGINE_LIST.slice();
            if (!isWebsiteKey(key) && !webSession) {
                const disabled = new Set((STATE.apiDisabledEngines || []).map(String));
                list = list.map(e => ({ ...e, disabled: e.id !== 'auto' && disabled.has(e.id) }));
            }
            return apiJson(res, 200, {
                ok: true,
                engines: list,
                freeLuraph: !!STATE.freeLuraph,
                obfuscators: [
                    { id: '14.7', label: 'Luraph 14,7' },
                    { id: '14.8', label: 'Luraph 14,8' },
                    { id: '14.9', label: 'Luraph 14,9 (coming soon)', disabled: true },
                    { id: '15.0', label: 'Luraph 15,0' },
                    { id: '15.1', label: 'Luraph 15,1' },
                    { id: '15.2', label: 'Luraph 15,2' },
                ],
                endpoints: [
                    'POST /deobfuscate', 'GET /engines', 'POST /rename', 'POST /envlogger',
                    'POST /detect', 'POST /fetch', 'POST /obfuscate',
                ],
                brand: 'gg/obliviondbf',
            });
        }

        if (pathOnly === '/api/stats/visit' && req.method === 'POST') {
            bumpWebStat('visits');
            return apiJson(res, 200, { ok: true });
        }

        // ---- OAuth ----
        if (pathOnly === '/api/auth/discord' && req.method === 'GET') {
            if (!DISCORD_OAUTH_ID || !DISCORD_OAUTH_SECRET) {
                return apiJson(res, 503, { ok: false, error: 'Discord OAuth not configured (set DISCORD_CLIENT_ID + DISCORD_CLIENT_SECRET + DISCORD_REDIRECT_URI)' });
            }
            const state = newToken();
            let front = FRONTEND_URL;
            try { const u = new URL(req.url || '/', 'http://localhost'); front = u.searchParams.get('redirect') || front; } catch (_) {}
            OAUTH_PENDING.set(state, { redirect: front || '', exp: Date.now() + 600000 });
            const params = new URLSearchParams({
                client_id: DISCORD_OAUTH_ID,
                response_type: 'code',
                scope: 'identify',
                redirect_uri: OAUTH_REDIRECT,
                state,
            });
            res.writeHead(302, { Location: `https://discord.com/api/oauth2/authorize?${params}` });
            res.end();
            return;
        }

        if (pathOnly === '/api/auth/callback' && req.method === 'GET') {
            try {
                const u = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
                const code = u.searchParams.get('code');
                const state = u.searchParams.get('state');
                const pending = state && OAUTH_PENDING.get(state);
                if (pending) OAUTH_PENDING.delete(state);
                if (!code) return apiJson(res, 400, { ok: false, error: 'Missing code' });
                if (!pending || pending.exp < Date.now()) return apiJson(res, 400, { ok: false, error: 'Invalid or expired OAuth state. Start login again.' });
                const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                    body: new URLSearchParams({
                        client_id: DISCORD_OAUTH_ID,
                        client_secret: DISCORD_OAUTH_SECRET,
                        grant_type: 'authorization_code',
                        code,
                        redirect_uri: OAUTH_REDIRECT,
                    }),
                });
                const tok = await tokenRes.json();
                if (!tok.access_token) return apiJson(res, 401, { ok: false, error: tok.error_description || 'OAuth token failed' });
                const meRes = await fetch('https://discord.com/api/users/@me', { headers: { Authorization: `Bearer ${tok.access_token}` } });
                const me = await meRes.json();
                if (!me.id) return apiJson(res, 401, { ok: false, error: 'User fetch failed' });
                if ((STATE.webBans || []).includes(me.id)) {
                    return apiJson(res, 403, { ok: false, error: 'You are banned from the website.' });
                }
                const flags = await resolveDiscordMemberFlags(me.id);
                const sessionTok = newToken();
                WEB_SESSIONS.set(sessionTok, {
                    userId: me.id,
                    username: me.global_name || me.username,
                    avatar: me.avatar,
                    premium: flags.premium,
                    admin: flags.admin,
                    owner: flags.owner,
                    exp: Date.now() + 7 * 86400000,
                });
                saveWebSessions();
                bumpWebStat('logins');
                // Always send user back to the main site (FRONTEND_URL), with session in query.
                let destBase = FRONTEND_URL || PUBLIC_BASE || '';
                if (pending && pending.redirect && /^https?:\/\//i.test(pending.redirect)) {
                    // allow explicit frontend (e.g. Netlify) when passed as redirect=
                    try {
                        const ru = new URL(pending.redirect);
                        const pu = new URL(FRONTEND_URL || PUBLIC_BASE || pending.redirect);
                        // same host or configured frontend host → use pending
                        if (ru.origin === pu.origin) {
                            destBase = pending.redirect.split('#')[0].split('?')[0];
                        }
                    } catch (_) {}
                }
                if (!destBase) destBase = `http://${PUBLIC_HOST}:${PUBLIC_PORT}/`;
                // strip to origin path root main page
                try {
                    const d = new URL(destBase);
                    destBase = d.origin + '/';
                } catch (_) {
                    if (!destBase.endsWith('/')) destBase += '/';
                }
                const dest = `${destBase}?session=${sessionTok}#home`;
                res.writeHead(302, { Location: dest });
                res.end();
                return;
            } catch (e) {
                return apiJson(res, 500, { ok: false, error: String(e && e.message || e) });
            }
        }

        if (pathOnly === '/api/auth/me' && req.method === 'GET') {
            const s = getSession(req, {});
            if (!s) return apiJson(res, 401, { ok: false, error: 'Not logged in' });
            if ((STATE.webBans || []).includes(s.userId)) return apiJson(res, 403, { ok: false, error: 'Banned' });
            // refresh flags
            try {
                const flags = await resolveDiscordMemberFlags(s.userId);
                s.premium = flags.premium; s.admin = flags.admin; s.owner = flags.owner;
                WEB_SESSIONS.set(s.token, s);
                saveWebSessions();
            } catch (_) {}
            return apiJson(res, 200, { ok: true, user: sessionPublic(s), freeLuraph: !!STATE.freeLuraph });
        }

        if (pathOnly === '/api/auth/logout' && req.method === 'POST') {
            const s = getSession(req, {});
            if (s) { WEB_SESSIONS.delete(s.token); saveWebSessions(); }
            return apiJson(res, 200, { ok: true });
        }

        if (pathOnly === '/api/detect' && req.method === 'POST') {
            try {
                const body = await readJsonBody(req, API_MAX_BODY + 4096);
                const auth = await authorizeApiRequest(body);
                if (!auth.ok) { recordApiRequest(req, { key: auth.key, session: auth.sess, endpoint: req.method + ' ' + pathOnly, status: auth.status, error: auth.error }); return apiJson(res, auth.status, { ok: false, error: auth.error }); }
                const { key, sess } = auth;
                const script = body.script || body.code || body.source || '';
                if (!String(script).trim()) return apiJson(res, 400, { ok: false, error: 'Missing script' });
                const detection = detectObfuscator(String(script));
                recordApiRequest(req, { key, session: sess, endpoint: 'POST /detect', status: 200 });
                return apiJson(res, 200, { ok: true, detection, brand: 'gg/obliviondbf' });
            } catch (e) {
                const code = e && e.code === 413 ? 413 : (e && e.code === 400 ? 400 : 500);
                return apiJson(res, code, { ok: false, error: String(e && e.message || e) });
            }
        }

        if (pathOnly === '/api/fetch' && req.method === 'POST') {
            try {
                const body = await readJsonBody(req, API_MAX_BODY + 4096);
                const auth = await authorizeApiRequest(body);
                if (!auth.ok) { recordApiRequest(req, { key: auth.key, session: auth.sess, endpoint: 'POST /fetch', status: auth.status, error: auth.error }); return apiJson(res, auth.status, { ok: false, error: auth.error }); }
                const { key, sess } = auth;
                let url = String(body.url || body.link || '').trim();
                const scriptHint = String(body.script || body.code || '');
                if (!url && scriptHint) {
                    const m = scriptHint.match(/https?:\/\/[^\s'"`\)\]]+/i);
                    if (m) url = m[0].replace(/[.,;]+$/, '');
                }
                if (!url || !/^https?:\/\//i.test(url)) return apiJson(res, 400, { ok: false, error: 'No valid URL found' });
                const { fetchUrl } = require('./fetcher');
                const result = await fetchUrl(url, API_MAX_BODY);
                const content = (result && (result.content || result.body || result.text)) || (typeof result === 'string' ? result : null);
                if (!content) return apiJson(res, 422, { ok: false, error: (result && result.error) || 'Fetch empty' });
                recordApiRequest(req, { key, session: sess, endpoint: 'POST /fetch', status: 200 });
                return apiJson(res, 200, { ok: true, url, script: String(content), size: Buffer.byteLength(String(content), 'utf8'), brand: 'Fetched by gg/obliviondbf' });
            } catch (e) {
                return apiJson(res, 500, { ok: false, error: String(e && e.message || e) });
            }
        }

        if (pathOnly === '/api/deobfuscate' && req.method === 'POST') {
            try {
                const body = await readJsonBody(req, API_MAX_BODY + 8192);
                const auth = await authorizeApiRequest(body);
                if (!auth.ok) { recordApiRequest(req, { key: auth.key, session: auth.sess, endpoint: req.method + ' ' + pathOnly, status: auth.status, error: auth.error }); return apiJson(res, auth.status, { ok: false, error: auth.error }); }
                const { key, sess } = auth;
                const effectiveKey = apiKeyValid(key) ? key : (sess ? WEBSITE_API_KEY : '');
                const script = body.script || body.code || body.source || '';
                let engine = body.engine || body.obfuscator || body.type || 'auto';
                // Free Luraph gate
                if (body.freeLuraph || body.tab === 'freeluraph') {
                    const allow = !!STATE.freeLuraph || (sess && (sess.premium || sess.owner));
                    if (!allow) return apiJson(res, 403, { ok: false, error: 'Free Luraph is off — premium required.' });
                }
                const out = await apiHandleDeobfuscate(script, engine, effectiveKey || WEBSITE_API_KEY);
                recordApiRequest(req, { key: effectiveKey, session: sess, endpoint: 'POST /deobfuscate', engine: out.engine || String(engine), status: out.ok ? 200 : 422, error: out.error });
                return apiJson(res, out.ok ? 200 : 422, out);
            } catch (e) {
                const code = e && e.code === 413 ? 413 : (e && e.code === 400 ? 400 : 500);
                return apiJson(res, code, { ok: false, error: String(e && e.message || e) });
            }
        }

        // ---- Admin ----

        if (pathOnly === '/api/rename' && req.method === 'POST') {
            try {
                const body = await readJsonBody(req, API_MAX_BODY + 4096);
                const auth = await authorizeApiRequest(body);
                if (!auth.ok) { recordApiRequest(req, { key: auth.key, session: auth.sess, endpoint: req.method + ' ' + pathOnly, status: auth.status, error: auth.error }); return apiJson(res, auth.status, { ok: false, error: auth.error }); }
                const { key, sess } = auth;
                const script = body.script || body.code || body.source || '';
                const out = await apiHandleRename(script);
                recordApiRequest(req, { key, session: sess, endpoint: 'POST /rename', status: out.ok ? 200 : 422, error: out.error });
                return apiJson(res, out.ok ? 200 : 422, out);
            } catch (e) {
                const code = e && e.code === 413 ? 413 : (e && e.code === 400 ? 400 : 500);
                return apiJson(res, code, { ok: false, error: String(e && e.message || e) });
            }
        }

        if (pathOnly === '/api/envlogger' && req.method === 'POST') {
            try {
                const body = await readJsonBody(req, API_MAX_BODY + 4096);
                const auth = await authorizeApiRequest(body);
                if (!auth.ok) { recordApiRequest(req, { key: auth.key, session: auth.sess, endpoint: req.method + ' ' + pathOnly, status: auth.status, error: auth.error }); return apiJson(res, auth.status, { ok: false, error: auth.error }); }
                const { key, sess } = auth;
                const script = body.script || body.code || body.source || '';
                const notes = !!(body.notes);
                const out = await apiHandleEnvlog(script, { notes });
                recordApiRequest(req, { key, session: sess, endpoint: 'POST /envlogger', status: out.ok ? 200 : 422, error: out.error });
                return apiJson(res, out.ok ? 200 : 422, out);
            } catch (e) {
                const code = e && e.code === 413 ? 413 : (e && e.code === 400 ? 400 : 500);
                return apiJson(res, code, { ok: false, error: String(e && e.message || e) });
            }
        }

        if (pathOnly === '/api/obfuscate' && req.method === 'POST') {
            try {
                const body = await readJsonBody(req, API_MAX_BODY + 8192);
                const auth = await authorizeApiRequest(body);
                if (!auth.ok) { recordApiRequest(req, { key: auth.key, session: auth.sess, endpoint: req.method + ' ' + pathOnly, status: auth.status, error: auth.error }); return apiJson(res, auth.status, { ok: false, error: auth.error }); }
                const { key, sess } = auth;
                // Free Luraph toggle (website): when off, require premium session OR valid API key that is website key is still allowed
                if (body.freeLuraph || body.tab === 'freeluraph') {
                    const allow = !!STATE.freeLuraph || (sess && (sess.premium || sess.owner)) || apiKeyValid(key);
                    if (!allow) return apiJson(res, 403, { ok: false, error: 'Free Luraph is off — premium required.' });
                }
                const script = body.script || body.code || body.source || '';
                const version = body.version || body.ver || body.engine || '14.7';
                const uid = (sess && sess.userId) || body.userId || null;
                const out = await apiHandleObfuscate(script, version, uid);
                recordApiRequest(req, { key, session: sess, endpoint: 'POST /obfuscate', engine: 'luraph-' + version, status: out.ok ? 200 : 422, error: out.error });
                return apiJson(res, out.ok ? 200 : 422, out);
            } catch (e) {
                const code = e && e.code === 413 ? 413 : (e && e.code === 400 ? 400 : 500);
                return apiJson(res, code, { ok: false, error: String(e && e.message || e) });
            }
        }

        if (pathOnly === '/api/admin/ban' && req.method === 'POST') {
            try {
                const body = await readJsonBody(req, 65536);
                const s = getSession(req, body);
                if (!s || !s.admin) return apiJson(res, 403, { ok: false, error: 'Admin only' });
                const uid = String(body.userId || body.id || '').replace(/\D/g, '');
                if (!uid) return apiJson(res, 400, { ok: false, error: 'Missing userId' });
                if (!Array.isArray(STATE.webBans)) STATE.webBans = [];
                if (!STATE.webBans.includes(uid)) STATE.webBans.push(uid);
                saveState();
                for (const [tok, sess] of WEB_SESSIONS) if (sess.userId === uid) WEB_SESSIONS.delete(tok);
                saveWebSessions();
                return apiJson(res, 200, { ok: true, banned: uid });
            } catch (e) { return apiJson(res, 500, { ok: false, error: String(e.message || e) }); }
        }
        if (pathOnly === '/api/admin/unban' && req.method === 'POST') {
            try {
                const body = await readJsonBody(req, 65536);
                const s = getSession(req, body);
                if (!s || !s.admin) return apiJson(res, 403, { ok: false, error: 'Admin only' });
                const uid = String(body.userId || body.id || '').replace(/\D/g, '');
                STATE.webBans = (STATE.webBans || []).filter(x => x !== uid);
                saveState();
                return apiJson(res, 200, { ok: true, unbanned: uid });
            } catch (e) { return apiJson(res, 500, { ok: false, error: String(e.message || e) }); }
        }
        if (pathOnly === '/api/admin/premium' && req.method === 'POST') {
            try {
                const body = await readJsonBody(req, 65536);
                const s = getSession(req, body);
                if (!s || !s.admin) return apiJson(res, 403, { ok: false, error: 'Admin only' });
                const uid = String(body.userId || body.id || '').replace(/\D/g, '');
                if (!uid) return apiJson(res, 400, { ok: false, error: 'Missing userId' });
                if (!STATE.premiumUsers.includes(uid)) STATE.premiumUsers.push(uid);
                saveState();
                // try Discord role on home guild
                const homeId = STATE.homeGuildId;
                const roleId = homeId && STATE.premiumRoles[homeId];
                if (homeId && roleId && client.guilds) {
                    try {
                        const g = client.guilds.cache.get(homeId) || await client.guilds.fetch(homeId);
                        const m = await g.members.fetch(uid);
                        await m.roles.add(roleId, 'Oblivion website givepremium');
                    } catch (err) { console.warn('[web] premium role:', err && err.message); }
                }
                return apiJson(res, 200, { ok: true, premium: uid });
            } catch (e) { return apiJson(res, 500, { ok: false, error: String(e.message || e) }); }
        }

        // ---- Owner ----
        if (pathOnly === '/api/owner/engines' && req.method === 'POST') {
            try {
                const body = await readJsonBody(req, 65536);
                const s = getSession(req, body);
                if (!s || !s.owner) return apiJson(res, 403, { ok: false, error: 'Owner only' });
                const id = String(body.engine || body.id || '');
                const disable = body.disable !== false && body.enable !== true;
                if (!id) return apiJson(res, 400, { ok: false, error: 'Missing engine' });
                if (!Array.isArray(STATE.apiDisabledEngines)) STATE.apiDisabledEngines = [];
                if (disable) {
                    if (!STATE.apiDisabledEngines.includes(id)) STATE.apiDisabledEngines.push(id);
                } else {
                    STATE.apiDisabledEngines = STATE.apiDisabledEngines.filter(x => x !== id);
                }
                saveState();
                return apiJson(res, 200, { ok: true, disabled: STATE.apiDisabledEngines });
            } catch (e) { return apiJson(res, 500, { ok: false, error: String(e.message || e) }); }
        }
        if (pathOnly === '/api/owner/freeluraph' && req.method === 'POST') {
            try {
                const body = await readJsonBody(req, 65536);
                const s = getSession(req, body);
                if (!s || !s.owner) return apiJson(res, 403, { ok: false, error: 'Owner only' });
                STATE.freeLuraph = !!(body.enabled ?? body.on ?? body.value);
                saveState();
                return apiJson(res, 200, { ok: true, freeLuraph: STATE.freeLuraph });
            } catch (e) { return apiJson(res, 500, { ok: false, error: String(e.message || e) }); }
        }
        if (pathOnly === '/api/owner/api' && req.method === 'GET') {
            const s = getSession(req, {});
            if (!s || !s.owner) return apiJson(res, 403, { ok: false, error: 'Owner only' });
            const keys = [...getApiKeys()].map(k => {
                const fp = apiKeyFingerprint(k);
                const usage = (STATE.apiKeyUsage || {})[fp] || {};
                const meta = (STATE.apiKeyStatus || {})[fp] || {};
                return { fingerprint: fp, label: apiKeyLabel(k), enabled: meta.enabled !== false,
                    total: usage.total || 0, endpoints: usage.endpoints || {}, engines: usage.engines || {},
                    identities: usage.identities || [], lastUsed: usage.lastUsed || null };
            }).sort((a,b) => b.total - a.total);
            return apiJson(res, 200, { ok: true, keys, alerts: (STATE.apiAlerts || []).slice(0, 100),
                audit: (STATE.apiAudit || []).slice(0, 250), total: (STATE.apiAudit || []).length });
        }
        if (pathOnly === '/api/owner/api/key' && req.method === 'POST') {
            try {
                const body = await readJsonBody(req, 65536);
                const s = getSession(req, body);
                if (!s || !s.owner) return apiJson(res, 403, { ok: false, error: 'Owner only' });
                const fp = String(body.fingerprint || '');
                if (!/^[a-f0-9]{64}$/.test(fp)) return apiJson(res, 400, { ok: false, error: 'Invalid key fingerprint' });
                if (!STATE.apiKeyStatus) STATE.apiKeyStatus = {};
                STATE.apiKeyStatus[fp] = { ...(STATE.apiKeyStatus[fp] || {}), enabled: body.enabled === true, updatedAt: new Date().toISOString() };
                if (STATE.apiKeyUsage && STATE.apiKeyUsage[fp]) STATE.apiKeyUsage[fp].enabled = body.enabled === true;
                saveState();
                return apiJson(res, 200, { ok: true, enabled: body.enabled === true });
            } catch (e) { return apiJson(res, 500, { ok: false, error: String(e.message || e) }); }
        }

        if (pathOnly === '/api/owner/stats' && req.method === 'GET') {
            const s = getSession(req, {});
            if (!s || !s.owner) return apiJson(res, 403, { ok: false, error: 'Owner only' });
            const st = STATE.webStats || {};
            let topEngine = '—'; let topN = 0;
            for (const [k, v] of Object.entries(st.engines || {})) if (v > topN) { topN = v; topEngine = k; }
            return apiJson(res, 200, {
                ok: true,
                stats: {
                    visits: st.visits || 0,
                    logins: st.logins || 0,
                    deobOk: st.deobOk || 0,
                    deobErr: st.deobErr || 0,
                    topEngine,
                    engines: st.engines || {},
                    lastVisit: st.lastVisit,
                    freeLuraph: !!STATE.freeLuraph,
                    disabledEngines: STATE.apiDisabledEngines || [],
                    bans: (STATE.webBans || []).length,
                    apiRequests: (STATE.apiAudit || []).length,
                    apiAlerts: (STATE.apiAlerts || []).length,
                },
            });
        }

        res.writeHead(404, { 'Content-Type': 'text/plain', 'Access-Control-Allow-Origin': '*', 'X-Content-Type-Options': 'nosniff' });
        res.end('Not Found');
    });
    healthServer.listen(PORT, '0.0.0.0', () => {
        console.log(`[api] listening on port ${PORT} — auth/deob/admin/owner/docs`);
        console.log(`[api] OAuth client: ${DISCORD_OAUTH_ID ? 'set' : 'MISSING'} redirect=${OAUTH_REDIRECT}`);
        console.log(`[api] keys: ${getApiKeys().size} | freeLuraph=${!!STATE.freeLuraph}`);
    });

    // Download whatever is missing (dotnet, Linux luau/luau-ast, Java, Lune, ...) BEFORE going online,
    // so the first .deob already finds everything. Already-installed parts are skipped in milliseconds.
    require('./setup').ensureRuntimes()
        .then(() => {
            try { ensureLuraph147Bins(); } catch (_) {}
            try { ensureLuraph151Bins(); } catch (_) {}
            try { return require('./ensure_dotnet').ensureDotnet89(); } catch (_) { return null; }
        })
        .catch((err) => console.error('[✖] [setup] runtime install failed:', err && err.message))
        .then(() => ensureNpmDeps())
        .then(() => ensurePipDeps())
        .then(() => { try { ensureLuraph147Bins(); } catch (_) {} try { ensureLuraph151Bins(); } catch (_) {} })
        .then(() => client.login(token))
        .catch(err => {

        console.error('[✖] Discord login / startup failed (web-only mode):', err && err.message ? err.message : err);
        if (/disallowed intents/i.test(String(err && err.message))) console.error('Enable "Message Content Intent" AND "Server Members Intent" in the Discord developer portal (Bot > Privileged Gateway Intents), then restart.');
        if (/token|invalid|401|unauthorized/i.test(String(err && err.message))) {
            console.error('Bot commands are offline until DISCORD_TOKEN is fixed.');
        } else {
            console.error('Startup failed before/during login (not necessarily the token). Check the error above — e.g. missing function/deps.');
        }
    });
}

module.exports = {
    handlePrefixCommand, PrefixContext, buildPrefixInput, PREFIX,
    isPremium, isPremiumEngine, isOwner, isAdmin, isMod, hasLuraph, previewBlock, E,
    detectObfuscator, deobfuscate, se,
    presentScript, resolveLoader, looksPlain, urlFilename, notScriptReason,
    buildSelectionMessage, buildLoaderMessage, buildResultMessage, buildErrorMessage,
    buildDumpMessage, buildDumpProcessingMessage, makePastefyLink,
    fileCache, loaderCache, outputCache, dumpCache,

    dp, dl,

    blockedNote, messageOwnerId, safeAttachmentName, flattenWhitespace, describeBytes,
    deobLimiter, fetchLimiter, dumpLimiter, engineQueue, MAX_SCRIPT_BYTES,
    safeDefer, safeDeferUpdate, safeRespond, reportInteractionError, handleInteraction,
};
