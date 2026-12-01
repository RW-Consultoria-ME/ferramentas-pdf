/**
 * Ponte com o app desktop (Electron), exposta por `electron/preload.cjs`.
 * No navegador ela não existe e `getDesktop()` retorna `undefined`.
 */

export type DesktopSaveResult = {
  path?: string;
  canceled?: boolean;
  error?: string;
};

export type DesktopRenameResult = {
  renamed?: { from: string; to: string }[];
  canceled?: boolean;
  error?: string;
};

export type DesktopBridge = {
  saveFile(name: string, bytes: Uint8Array): Promise<DesktopSaveResult>;
  showInFolder(filePath: string): Promise<boolean>;
  getFilePath(file: File): string;
  renameFiles(
    pairs: { from: string; toName: string }[]
  ): Promise<DesktopRenameResult>;
};

export function getDesktop(): DesktopBridge | undefined {
  return typeof window !== 'undefined'
    ? ((window as any).desktop as DesktopBridge | undefined)
    : undefined;
}
