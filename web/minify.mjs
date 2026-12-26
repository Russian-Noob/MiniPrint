import { transform } from 'esbuild'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const folder = process.argv[2]
const files = (await readdir(folder)).filter((name) => /\.(css|js)$/.test(name))
await Promise.all(
  files.map(async (name) => {
    const path = join(folder, name)
    const source = await readFile(path, 'utf8')
    const { code, warnings } = await transform(source, {
      loader: name.endsWith('.css') ? 'css' : 'js',
      sourcefile: name,
      target: 'es2022',
      charset: 'utf8',
      minify: true,
      legalComments: 'inline',
    })
    if (warnings.length) throw Error(warnings.map((w) => name + ': ' + w.text).join('\n'))
    await writeFile(path, code)
  }),
)
