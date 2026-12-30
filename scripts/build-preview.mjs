import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile, optimize } from '@tailwindcss/node';
import { Scanner } from '@tailwindcss/oxide';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const assetsDir = path.join(dist, 'assets');
const cssPath = path.join(root, 'src/index.css');

function getBuildVersion() {
  try {
    const revision = execFileSync('git', ['rev-parse', '--short=8', 'HEAD'], {
      cwd: root,
      encoding: 'utf8',
    }).trim();
    const changes = execFileSync('git', ['status', '--porcelain', '--untracked-files=no'], {
      cwd: root,
      encoding: 'utf8',
    }).trim();
    return `${revision}${changes ? '+dirty' : ''}`;
  } catch {
    return 'local';
  }
}

await mkdir(assetsDir, { recursive: true });

const buildVersion = getBuildVersion();
const jsBuild = await build({
  absWorkingDir: root,
  entryPoints: ['src/main.tsx'],
  outdir: 'dist/assets',
  entryNames: 'game-[hash]',
  assetNames: 'assets/[name]-[hash]',
  bundle: true,
  minify: true,
  format: 'esm',
  target: 'es2022',
  jsx: 'automatic',
  loader: { '.css': 'empty' },
  define: { __BUILD_VERSION__: JSON.stringify(buildVersion) },
  metafile: true,
});

const jsOutput = Object.entries(jsBuild.metafile.outputs).find(
  ([, output]) => output.entryPoint === 'src/main.tsx'
);
if (!jsOutput) {
  throw new Error('esbuild did not produce the application entry bundle.');
}
const jsPath = path.relative(dist, path.resolve(root, jsOutput[0])).split(path.sep).join('/');

const sourceCss = await readFile(cssPath, 'utf8');
const tailwind = await compile(sourceCss, {
  base: root,
  from: cssPath,
  onDependency: () => {},
});
const scanner = new Scanner({
  sources: [
    { base: root, pattern: 'src/**/*.{html,js,jsx,ts,tsx}', negated: false },
    { base: root, pattern: 'index.html', negated: false },
  ],
});
const generatedCss = optimize(tailwind.build(scanner.scan()), { minify: true }).code;
const cssHash = createHash('sha256').update(generatedCss).digest('hex').slice(0, 12);
const cssName = `game-${cssHash}.css`;
await writeFile(path.join(assetsDir, cssName), generatedCss);

for (const entry of await readdir(path.join(root, 'public'))) {
  await cp(path.join(root, 'public', entry), path.join(dist, entry), { recursive: true });
}
await cp(path.join(root, 'src/assets'), path.join(dist, 'src/assets'), {
  recursive: true,
  force: true,
}).catch((error) => {
  if (error.code !== 'ENOENT') throw error;
});

const htmlPath = path.join(root, 'index.html');
const sourceHtml = await readFile(htmlPath, 'utf8');
const builtHtml = sourceHtml.replace(
  '<script type="module" src="/src/main.tsx"></script>',
  `<link rel="stylesheet" href="/assets/${cssName}">\n    <script type="module" src="/${jsPath}"></script>`
);
if (builtHtml === sourceHtml) {
  throw new Error('Could not replace the source entry point in index.html.');
}
await writeFile(path.join(dist, 'index.html'), builtHtml);

console.log(`Built preview ${buildVersion}`);
console.log(`  JS:  /${jsPath}`);
console.log(`  CSS: /assets/${cssName} (${generatedCss.length.toLocaleString()} characters)`);
