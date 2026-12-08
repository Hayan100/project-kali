import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

/** Opens the print dialog. The installed apps print through their shell, as window.print() does nothing in their webviews. */
export async function printPage() {
  const android = (window as { AndroidPrint?: { print(title: string): void } }).AndroidPrint;
  if (android) return android.print(document.title);
  if (!('__TAURI_INTERNALS__' in window)) return print();
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke('print_page').catch(() => alert('Printing is not available on this device. Use the website or the computer app.'));
}
