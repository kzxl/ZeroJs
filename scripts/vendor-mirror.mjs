// Node tooling (outside src/ to preserve WinterCG purity) for mirroring @kzxl/zerojs
// subpaths into a browser importmap directory while rewriting internal relative imports.
import fs from 'node:fs/promises';
import path from 'node:path';

const INTERNAL_IMPORT_RE = /(from\s+['"])(?:\.\.\/([a-z0-9-]+)\/index\.js|\.\/([a-z0-9-]+)\.js)(['"])/gi;

async function exists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Mirrors requested @kzxl/zerojs subpaths, their internal sibling submodules, and their transitive
 * cross-module dependencies into destDir.
 * - Cross-module `from '../<dep>/index.js'` is rewritten to `from './<dep>.js'`.
 * - Intra-module sibling `from './<subfile>.js'` is flattened to `from './<mod>--<subfile>.js'`.
 * Entry files keep their `<mod>.js` filename so `buildImportMap` remains backwards-compatible.
 * When `prune` is true, stale `.js` files directly inside destDir that are not part of the mirrored set
 * are removed with `fs.unlink` (subdirectories and non-.js files are left untouched).
 * @param {{ zeroJsRoot: string, destDir: string, modules: string[], prune?: boolean }} options
 * @returns {Promise<{ updated: number, pruned: string[], files: string[] }>}
 */
export async function mirrorZeroJs({ zeroJsRoot, destDir, modules, prune = false }) {
  const srcDir = path.basename(zeroJsRoot) === 'src' ? zeroJsRoot : path.join(zeroJsRoot, 'src');
  await fs.mkdir(destDir, { recursive: true });

  /** @type {Set<string>} */
  const visited = new Set();
  /** @type {Array<{ mod: string, file: string }>} */
  const queue = modules.map((mod) => ({ mod, file: 'index' }));
  /** @type {string[]} */
  const files = [];
  let updated = 0;

  while (queue.length > 0) {
    const item = queue.shift();
    if (!item || !item.mod) continue;
    const visitKey = `${item.mod}/${item.file}`;
    if (visited.has(visitKey)) continue;
    visited.add(visitKey);

    const srcFile = path.join(srcDir, item.mod, `${item.file}.js`);
    if (!(await exists(srcFile))) {
      throw new Error(`ZeroJs subpath not found: ${srcFile}`);
    }
    const raw = await fs.readFile(srcFile, 'utf8');
    const crossDeps = [];
    const siblingDeps = [];
    const rewritten = raw.replace(INTERNAL_IMPORT_RE, (_m, p1, dep, sub, p4) => {
      if (dep) {
        crossDeps.push(dep);
        return `${p1}./${dep}.js${p4}`;
      }
      siblingDeps.push(sub);
      return `${p1}./${item.mod}--${sub}.js${p4}`;
    });

    for (const dep of crossDeps) {
      const k = `${dep}/index`;
      if (!visited.has(k)) queue.push({ mod: dep, file: 'index' });
    }
    for (const sub of siblingDeps) {
      const k = `${item.mod}/${sub}`;
      if (!visited.has(k)) queue.push({ mod: item.mod, file: sub });
    }

    const outName = item.file === 'index' ? `${item.mod}.js` : `${item.mod}--${item.file}.js`;
    const dstFile = path.join(destDir, outName);
    let changed = true;
    if (await exists(dstFile)) {
      const existing = await fs.readFile(dstFile, 'utf8');
      if (existing === rewritten) changed = false;
    }
    if (changed) {
      await fs.writeFile(dstFile, rewritten, 'utf8');
      updated += 1;
    }
    files.push(outName);
  }

  files.sort();
  const pruned = [];
  if (prune) {
    const keep = new Set(files);
    for (const entry of await fs.readdir(destDir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.js') || keep.has(entry.name)) continue;
      await fs.unlink(path.join(destDir, entry.name));
      pruned.push(entry.name);
    }
    pruned.sort();
  }

  return { updated, pruned, files };
}

/**
 * Builds a browser importmap `imports` object for the given @kzxl/zerojs subpaths.
 * Keys are sorted; each maps `@kzxl/zerojs/<mod>` to `<prefix>/<mod>.js` (with `?v=<version>` when non-empty).
 * @param {{ prefix?: string, modules: string[], version?: string }} options
 * @returns {Record<string, string>}
 */
export function buildImportMap({ prefix = '/engine/vendor/zerojs', modules, version = '' }) {
  const base = String(prefix).replace(/\/+$/, '');
  const query = version ? `?v=${encodeURIComponent(String(version))}` : '';
  /** @type {Record<string, string>} */
  const imports = {};
  for (const mod of [...new Set(modules)].sort()) {
    if (!/^[a-z0-9-]+$/i.test(mod)) throw new Error(`Invalid ZeroJs subpath: ${mod}`);
    imports[`@kzxl/zerojs/${mod}`] = `${base}/${mod}.js${query}`;
  }
  return imports;
}
