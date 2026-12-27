// Builds nebula-app/www/index.html from the repo's github3.html.
// JSZip is loaded from the app bundle instead of a CDN, so the app works offline for that part.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
let html = readFileSync(join(here, '..', 'github3.html'), 'utf8')

function patch(from, to, label) {
  if (!html.includes(from)) throw new Error('Patch not found: ' + label)
  html = html.split(from).join(to)
}

// JSZip comes from the app bundle (www/jszip.min.js), not from a CDN.
patch(
  '<script src="https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js"></script>',
  '<script src="jszip.min.js"></script>',
  'jszip tag'
)

// Full screen on Android 15 (edge-to-edge) with safe-area padding.
patch(
  '</head>',
  `<style>
:root{--sat:env(safe-area-inset-top,0px);--sab:env(safe-area-inset-bottom,0px)}
body{padding-top:var(--sat);padding-bottom:var(--sab)}
.toast-container{bottom:calc(1rem + var(--sab))}
#loginScreen{padding-top:calc(1.5rem + var(--sat));padding-bottom:calc(1.5rem + var(--sab))}
</style>
</head>`,
  'head'
)

mkdirSync(join(here, 'www'), { recursive: true })
writeFileSync(join(here, 'www', 'index.html'), html)
console.log('nebula-app/www/index.html written (' + html.length + ' chars)')
