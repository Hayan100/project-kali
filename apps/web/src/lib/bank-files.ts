const PREFIX = 'aorta-med-bank-';
const LARGE_BANK = 512 * 1024 * 1024;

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

/** Only authenticated ciphertext is written here. Question keys and decrypted media remain in memory. */
export async function largeBankFiles(bankId: string, size: number) {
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

export async function readLargeBankFile(bankId: string, path: string) {
  const files = await directory(bankId, false);
  if (!files) return undefined;
  try {
    return await (await files.getFileHandle(objectName(path))).getFile();
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotFoundError') return undefined;
    throw error;
  }
}

export async function removeLargeBankFiles(bankId: string) {
  const name = bankName(bankId);
  const root = await storageRoot();
  try {
    await root?.removeEntry(name, { recursive: true });
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'NotFoundError')) throw error;
  }
}
