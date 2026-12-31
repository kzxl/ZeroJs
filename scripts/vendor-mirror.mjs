// Node tooling (outside src/ to preserve WinterCG purity) for mirroring @kzxl/zerojs
// subpaths into a browser importmap directory while rewriting internal relative imports.
import fs from 'node:fs/promises';
import path from 'node:path';

const REL_IMPORT_RE = /(from\s+['"])\.\.\/([a-z0-9-]+)\/index\.js(['"])/gi;

async function exists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Mirrors requested @kzxl/zerojs subpaths and their transitive internal dependencies into destDir.
 * Rewrites `from '../<dep>/index.js'` to `from './<dep>.js'` so flat browser vendor folders work natively.
 * When `prune` is true, stale `.js` files directly inside destDir that are not part of the mirrored set
 * are removed with `fs.unlink` (subdirectories and non-.js files are left untouched).
 * @param {{ zeroJsRoot: string, destDir: string, modules: string[], prune?: boolean }} options
 * @returns {Promise<{ updated: number, pruned: string[], files: string[] }>}
 */
export async function mirrorZeroJs({ zeroJsRoot, destDir, modules, prune = false }) {
  const srcDir = path.basename(zeroJsRoot) === 'src' ? zeroJsRoot : path.join(zeroJsRoot, 'src');
  await fs.mkdir(destDir, { recursive: true });

  const visited = new Set();
  const queue = [...modules];
  const files = [];
  let updated = 0;

  while (queue.length > 0) {
    const mod = queue.shift();
    if (!mod || visited.has(mod)) continue;
    visited.add(mod);

    const srcFile = path.join(srcDir, mod, 'index.js');
    if (!(await exists(srcFile))) {
      throw new Error(`ZeroJs subpath not found: ${srcFile}`);
    }
    const raw = await fs.readFile(srcFile, 'utf8');
    const deps = [];
    const rewritten = raw.replace(REL_IMPORT_RE, (_m, p1, dep, p3) => {
      deps.push(dep);
      return `${p1}./${dep}.js${p3}`;
    });
    for (const dep of deps) {
      if (!visited.has(dep)) queue.push(dep);
    }

    const dstFile = path.join(destDir, `${mod}.js`);
    let changed = true;
    if (await exists(dstFile)) {
      const existing = await fs.readFile(dstFile, 'utf8');
      if (existing === rewritten) changed = false;
    }
    if (changed) {
      await fs.writeFile(dstFile, rewritten, 'utf8');
      updated += 1;
    }
    files.push(`${mod}.js`);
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
