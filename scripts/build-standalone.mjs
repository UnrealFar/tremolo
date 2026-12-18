import { mkdir, writeFile } from 'node:fs/promises';
import { build } from 'vite';

const result = await build({
  configFile: false,
  base: './',
  build: {
    write: false,
    rolldownOptions: { input: 'tuner.html' },
    modulePreload: false,
    cssCodeSplit: false,
    assetsInlineLimit: () => true,
  },
});

const files = Array.isArray(result) ? result.flatMap(({ output }) => output) : result.output;
const page = files.find((file) => file.fileName === 'tuner.html');
const script = files.find((file) => file.type === 'chunk');
const styles = files.find((file) => file.fileName.endsWith('.css'));

if (files.length !== 3 || page?.type !== 'asset' || script?.type !== 'chunk' || styles?.type !== 'asset'
  || script.imports.length || script.dynamicImports.length) {
  throw new Error('Expected one HTML page, one script with no external imports, and one stylesheet.');
}

const html = String(page.source);
const scriptTag = `<script type="module" crossorigin src="./${script.fileName}"></script>`;
const styleTag = `<link rel="stylesheet" crossorigin href="./${styles.fileName}">`;
if (!html.includes(scriptTag) || !html.includes(styleTag)) {
  throw new Error('The generated HTML did not contain the expected script and stylesheet tags.');
}

const standalone = html
  .replace(scriptTag, () => `<script type="module">${script.code.replace(/<\/script/gi, '<\\/script')}</script>`)
  .replace(styleTag, () => `<style>${String(styles.source).replace(/<\/style/gi, '\\3c /style')}</style>`);

await mkdir('dist', { recursive: true });
await writeFile('dist/index.html', standalone);
console.log('Open dist/index.html directly in your browser.');
