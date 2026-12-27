// Adds the native folder picker plugin to the generated Android project (run after `npx cap add/sync android`).
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
if (!existsSync(join(here, 'android'))) throw new Error('android platform missing - run npx cap add android first')
const pkgDir = join(here, 'android', 'app', 'src', 'main', 'java', 'gg', 'obliviondbf', 'nebula')
mkdirSync(pkgDir, { recursive: true })
writeFileSync(join(pkgDir, 'FolderPickerPlugin.java'), readFileSync(join(here, 'android-patch', 'FolderPickerPlugin.java'), 'utf8'))
writeFileSync(join(pkgDir, 'MainActivity.java'), readFileSync(join(here, 'android-patch', 'MainActivity.java'), 'utf8'))
console.log('Native folder picker added to ' + pkgDir)
