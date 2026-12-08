import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

/** Opens the print dialog. Inside the installed app the shell prints, as window.print() does nothing in its webview. */
export async function printPage() {
  if (!('__TAURI_INTERNALS__' in window)) return print();
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke('print_page').catch(() => alert('Printing is not available on this device. Use the website or the computer app.'));
}
