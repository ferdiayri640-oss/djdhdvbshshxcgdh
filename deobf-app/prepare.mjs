// Builds deobf-app/www/index.html from the website's index.html.
// The website API key (WEBSITE_KEY) stays in the page, so the app works without login.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const SITE_URL = 'https://oblivion-deobfuscator.vercel.app'
let html = readFileSync(join(here, '..', 'index.html'), 'utf8')

function patch(from, to, label) {
  if (!html.includes(from)) throw new Error('Patch not found: ' + label)
  html = html.split(from).join(to)
}

// API calls go to the deployed website.
patch(`const API_BASE = '';`, `const API_BASE = '${SITE_URL}';`, 'API_BASE')

// The private app uses the website key, so it needs no Discord login.
patch(
  `const WEBSITE_KEY = ''; // Website requests authenticate with the Discord session, never a public API key.`,
  `const WEBSITE_KEY = 'oblv_657ce76f053a722cc62288b0f48c2824'; // app build: website key is built in`,
  'WEBSITE_KEY'
)

// The browser AI engine script lives on the website.
patch(`s.src = '/astra-local.js';`, `s.src = API_BASE + '/astra-local.js';`, 'astra script')

// AI endpoint on the website.
patch(`const r = await fetch('/api/ai', {`, `const r = await fetch(apiUrl('/api/ai'), {`, 'AI endpoint')

// Owner key is built in: Free Luraph is open in this private app.
patch(
  `const ok = freeLuraph || (user && (user.premium || user.owner || hasOwnerId()));`,
  `const ok = true; /* app build: owner key is built in */`,
  'Free Luraph page gate'
)
patch(
  `if(!(freeLuraph||(user&&(user.premium||user.owner||hasOwnerId())))){ setStatus($('lphStatus'),'Premium required.','err'); return; }`,
  `/* app build: owner key is built in */`,
  'Free Luraph button gate'
)

// Full screen on Android 15 (edge-to-edge) with safe-area padding.
patch(
  `<meta name="viewport" content="width=device-width,initial-scale=1"/>`,
  `<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/>`,
  'viewport'
)
patch(
  `</head>`,
  `<style>
:root{--sat:env(safe-area-inset-top,0px);--sab:env(safe-area-inset-bottom,0px)}
body{padding-top:var(--sat);padding-bottom:var(--sab)}
.top{top:calc(12px + var(--sat))}
.toasts{bottom:calc(18px + var(--sab))}
.to-top{bottom:calc(18px + var(--sab))}
.steps-bar{bottom:calc(10px + var(--sab))}
</style>
</head>`,
  'head'
)

// Discord login only works on the website domain: open the website in the browser.
patch(
  `  location.href = apiUrl('/api/auth/discord?redirect='+redirect);`,
  `  if(location.hostname === 'localhost' || location.hostname === '127.0.0.1'){ try{ window.open('${SITE_URL}/','_system'); }catch(_){} return; }\n  location.href = apiUrl('/api/auth/discord?redirect='+redirect);`,
  'Discord login'
)

// Android WebView cannot download blob: files: copy the text to the clipboard instead.
patch(
  `</body>`,
  `<script>
(function(){
  var native = false;
  try { native = !!(window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform()); } catch(_){}
  if(!native) return;
  document.addEventListener('click', function(ev){
    var a = ev.target && ev.target.closest ? ev.target.closest('a[download]') : null;
    if(!a || !/^blob:/.test(a.href || '')) return;
    ev.preventDefault(); ev.stopPropagation();
    var name = a.getAttribute('download') || 'output.txt';
    fetch(a.href).then(function(r){ return r.text(); }).then(function(t){
      return navigator.clipboard.writeText(t).then(function(){ if(typeof toast === 'function') toast('Copied ' + name + ' to clipboard', 'ok'); });
    }).catch(function(){ if(typeof toast === 'function') toast('Could not copy the file', 'err'); });
  }, true);
})();
</script>
</body>`,
  'body shim'
)

mkdirSync(join(here, 'www'), { recursive: true })
writeFileSync(join(here, 'www', 'index.html'), html)
console.log('deobf-app/www/index.html written (' + html.length + ' chars)')
