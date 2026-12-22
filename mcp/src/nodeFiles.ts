import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { access, copyFile, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import type { Files } from '../../src/core/library';

/**
 * The songs folder as the Mac sees it. iCloud Drive leaves a file it hasn't downloaded as a
 * placeholder named `.<name>.icloud`. A placeholder is listed under its real name and reading it
 * throws, so the caller counts it as unreadable (or stops) instead of taking it for a missing file:
 * `saveSong` reads a missing file as "deleted on another device" and refuses to write.
 */

const isMissing = (e: unknown) => (e as NodeJS.ErrnoException)?.code === 'ENOENT';
const placeholder = (path: string) => join(dirname(path), `.${basename(path)}.icloud`);

export class StillDownloading extends Error {
  constructor(name: string) {
    super(`${name} is still downloading from iCloud. Open it in Finder to download it, then try again.`);
    this.name = 'StillDownloading';
  }
}

export class NodeFiles implements Files {
  async list(dir: string): Promise<string[]> {
    try {
      return (await readdir(dir)).map((n) => /^\.(.+)\.icloud$/.exec(n)?.[1] ?? n);
    } catch (e) {
      if (isMissing(e)) return [];
      throw e;
    }
  }

  async readText(path: string): Promise<string | null> {
    try {
      return await readFile(path, 'utf8');
    } catch (e) {
      if (!isMissing(e)) throw e;
      if (await this.exists(placeholder(path))) throw new StillDownloading(basename(path));
      return null;
    }
  }

  /**
   * Written beside the file and renamed over it, so iCloud never uploads half a song. The temporary name is
   * this write's own: with one shared by every write of a file, a second write (another tool call, or a second
   * Claude's server) went into the file the first had already renamed into place, and left it unreadable.
   */
  async writeText(path: string, text: string): Promise<void> {
    const temp = join(dirname(path), `.${basename(path)}.${randomUUID()}.tmp`);
    try {
      await writeFile(temp, text, 'utf8');
      await rename(temp, path);
    } catch (e) {
      await rm(temp, { force: true }).catch(() => undefined);
      throw e;
    }
  }

  async makeDir(path: string): Promise<void> {
    await mkdir(path, { recursive: true });
  }

  async move(from: string, to: string): Promise<void> {
    if (await this.exists(to)) throw new Error(`${to} already exists`);
    await rename(from, to);
  }

  async copy(from: string, to: string): Promise<void> {
    if (!(await this.exists(from))) {
      if (await this.exists(placeholder(from))) throw new StillDownloading(basename(from));
      throw new Error(`${basename(from)} isn't in the folder it should be in.`);
    }
    await mkdir(dirname(to), { recursive: true });
    await copyFile(from, to, constants.COPYFILE_EXCL);
  }

  async remove(path: string): Promise<void> {
    await rm(path, { recursive: true, force: true });
  }

  async exists(path: string): Promise<boolean> {
    try {
      await access(path);
      return true;
    } catch {
      return false;
    }
  }
}
