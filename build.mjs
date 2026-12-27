import { zipSync, strToU8 } from 'fflate'
import { build } from 'esbuild'
import { readFile,writeFile } from 'node:fs/promises'

const read = name => readFile('src/'+name,'utf8')
const bundle = await build({
  entryPoints:['src/main.js'], bundle:true, write:false, minify:true,
  target:['safari16','chrome105'], loader:{'.glsl':'text'}, legalComments:'inline'
})
const script = bundle.outputFiles[0].text
if (/Math\.random|getRandomValues|randomUUID|randomFillSync/.test(script)) {
  throw Error('构建中检测到随机数 API。请检查依赖。')
}
const page = (await read('page.html'))
  .replace('/*style*/',await read('style.css'))
  .replace('<!--emblem-->',await read('inlay.svg'))
  .replace('/*script*/',()=>script.replaceAll('</script', '<\\/script'))
await writeFile('index.html',page)
await writeFile('docs/lab.html',page)

const license = await readFile('docs/THIRD-PARTY.txt')
await writeFile('docs/dice-lab.zip',zipSync({
  'Dice-Lab.html':strToU8(page),
  'THIRD-PARTY.txt':license
},{mtime:new Date(2025,0,1)}))
