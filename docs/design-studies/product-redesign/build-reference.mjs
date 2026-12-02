import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve, dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const runtime = resolve(process.argv[2] ?? join(tmpdir(), 'overtaek-reference-runtime'));
const require = createRequire(resolve(runtime, 'package.json'));
const source = resolve(root, 'reference-source');
const preview = resolve(root, 'reference-preview');

await require('esbuild').build({
  entryPoints: [resolve(source, 'main.tsx')],
  bundle: true,
  outfile: resolve(preview, 'bundle.js'),
  nodePaths: [resolve(runtime, 'node_modules')],
  jsx: 'automatic',
  tsconfigRaw: { compilerOptions: { jsx: 'react-jsx' } },
  loader: { '.woff2': 'file' },
  plugins: [{ name: 'separate-tailwind', setup(build) {
    build.onLoad({ filter: /\/styles\.css$/ }, () => ({ contents: '', loader: 'css' }));
  } }],
  minify: true,
});

// Resolve Tailwind beside its temporary dependencies, scanning only the pinned source.
const temporary = mkdtempSync(join(runtime, 'reference-build-'));
try {
  const input = join(temporary, 'reference.css');
  const css = readFileSync(resolve(source, 'styles.css'), 'utf8').replace(
    '@import "tailwindcss";',
    `@import "tailwindcss" source(none);\n@source ${JSON.stringify(source)};`,
  );
  writeFileSync(input, css);
  execFileSync(process.execPath, [resolve(runtime, 'node_modules/@tailwindcss/cli/dist/index.mjs'),
    '--input', input, '--output', resolve(preview, 'reference.css'), '--minify'], { cwd: runtime, stdio: 'inherit' });
} finally {
  rmSync(temporary, { recursive: true, force: true });
}

const html = readFileSync(resolve(source, 'index.html'), 'utf8')
  .replace('./main.tsx', './bundle.js')
  .replace('</head>', '<link rel="stylesheet" href="reference.css"><link rel="stylesheet" href="bundle.css"></head>');
writeFileSync(resolve(preview, 'index.html'), html);

// Keep redistribution notices beside the checked-in reference assets.
const libraries = ['@fontsource-variable/inter', 'react', 'react-dom', 'scheduler', 'motion', 'motion-dom', 'motion-utils', 'lucide-react', 'tailwindcss'];
const notices = libraries.map(name => {
  const directory = resolve(runtime, 'node_modules', name);
  const license = name.startsWith('motion') ? 'LICENSE.md' : 'LICENSE';
  const { version } = JSON.parse(readFileSync(resolve(directory, 'package.json'), 'utf8'));
  return `${name} ${version}\n${readFileSync(resolve(directory, license), 'utf8')}`;
});
writeFileSync(resolve(preview, 'THIRD_PARTY_NOTICES.txt'), notices.join('\n\n----------------------------------------\n\n'));
