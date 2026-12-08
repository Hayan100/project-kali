import { BANK_FILE_PREFIX } from './brand';

const PREFIX = BANK_FILE_PREFIX;
const LARGE_BANK = 512 * 1024 * 1024;
const desktopStorage = '__TAURI_INTERNALS__' in window;

const storageRoot = async () => {
  try {
    return await navigator.storage?.getDirectory?.();
  } catch {
    return undefined;
  }
};

const bankName = (bankId: string) => {
  if (!/^[a-z0-9-]{1,40}$/.test(bankId)) throw new Error('Invalid bank ID.');
  return PREFIX + bankId;
};

const objectName = (releasePath: string) => {
  if (!/^(chunks|images)\/[a-f0-9]{32}\.[a-z0-9]+$/i.test(releasePath)) throw new Error('Invalid bank file.');
  return releasePath.replace('/', '-');
};

async function directory(bankId: string, create: boolean) {
  const name = bankName(bankId);
  const root = await storageRoot();
  if (!root) return undefined;
  try {
    return await root.getDirectoryHandle(name, { create });
  } catch (error) {
    if (!create && error instanceof DOMException && error.name === 'NotFoundError') return undefined;
    throw error;
  }
}

const desktopDirectory = (bankId: string) => `encrypted-banks/${bankName(bankId)}`;

async function desktopBankFiles(bankId: string) {
  const fs = await import('@tauri-apps/plugin-fs');
  const folder = desktopDirectory(bankId);
  const options = { baseDir: fs.BaseDirectory.AppLocalData };
  await fs.mkdir(folder, { ...options, recursive: true });
  return {
    async get(path: string) {
      const file = `${folder}/${objectName(path)}`;
      return (await fs.exists(file, options)) ? new Response(await fs.readFile(file, options)) : undefined;
    },
    async put(path: string, response: Response) {
      const file = `${folder}/${objectName(path)}`;
      const temp = `${file}.${crypto.randomUUID()}.partial`;
      await fs.writeFile(temp, new Uint8Array(await response.arrayBuffer()), options);
      try {
        await fs.rename(temp, file, { oldPathBaseDir: options.baseDir, newPathBaseDir: options.baseDir });
      } catch (error) {
        await fs.remove(temp, options).catch(() => {});
        throw error;
      }
    },
    async prune(paths: string[]) {
      const keep = new Set(paths.map(objectName));
      for (const entry of await fs.readDir(folder, options)) {
        if (entry.isFile && !keep.has(entry.name)) await fs.remove(`${folder}/${entry.name}`, options);
      }
    },
  };
}

/** Only authenticated ciphertext is written here. Question keys and decrypted media remain in memory. */
export async function largeBankFiles(bankId: string, size: number) {
  if (desktopStorage) return desktopBankFiles(bankId);
  if (size < LARGE_BANK || !globalThis.FileSystemFileHandle?.prototype.createWritable) return undefined;
  const files = await directory(bankId, true);
  if (!files) return undefined;
  return {
    async get(path: string) {
      try {
        const handle = await files.getFileHandle(objectName(path));
        return new Response(await handle.getFile());
      } catch (error) {
        if (error instanceof DOMException && error.name === 'NotFoundError') return undefined;
        throw error;
      }
    },
    async put(path: string, response: Response) {
      const handle = await files.getFileHandle(objectName(path), { create: true });
      const sink = await handle.createWritable();
      if (!response.body) {
        await sink.abort();
        throw new Error('Downloaded file is empty.');
      }
      await response.body.pipeTo(sink);
    },
    async prune(paths: string[]) {
      const keep = new Set(paths.map(objectName));
      // entries() is part of OPFS, but is not in the base DOM library used by this app.
      const names = (files as FileSystemDirectoryHandle & { keys(): AsyncIterable<string> }).keys();
      for await (const name of names) if (!keep.has(name)) await files.removeEntry(name);
    },
  };
}

export async function readBrowserBankFile(bankId: string, path: string) {
  const files = await directory(bankId, false);
  if (!files) return undefined;
  try {
    return await (await files.getFileHandle(objectName(path))).getFile();
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotFoundError') return undefined;
    throw error;
  }
}

export async function readLargeBankFile(bankId: string, path: string) {
  if (desktopStorage) {
    const fs = await import('@tauri-apps/plugin-fs');
    const file = `${desktopDirectory(bankId)}/${objectName(path)}`;
    const options = { baseDir: fs.BaseDirectory.AppLocalData };
    if (await fs.exists(file, options)) return new Blob([await fs.readFile(file, options)]);
  }
  return readBrowserBankFile(bankId, path);
}

export async function removeBrowserBankFiles(bankId: string) {
  const name = bankName(bankId);
  const root = await storageRoot();
  try {
    await root?.removeEntry(name, { recursive: true });
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'NotFoundError')) throw error;
  }
}

export async function removeLargeBankFiles(bankId: string) {
  if (desktopStorage) {
    const fs = await import('@tauri-apps/plugin-fs');
    const folder = desktopDirectory(bankId);
    const options = { baseDir: fs.BaseDirectory.AppLocalData };
    if (await fs.exists(folder, options)) await fs.remove(folder, { ...options, recursive: true });
  }
  await removeBrowserBankFiles(bankId);
}
