const { contextBridge, ipcRenderer, webUtils } = require('electron');

// Ponte mínima entre a interface e o sistema de arquivos do computador.
contextBridge.exposeInMainWorld('desktop', {
  /** Abre "Salvar como" e grava o arquivo. */
  saveFile: (name, bytes) =>
    ipcRenderer.invoke('desktop:save-file', name, bytes),
  /** Abre o Explorador com o arquivo selecionado. */
  showInFolder: (filePath) =>
    ipcRenderer.invoke('desktop:show-in-folder', filePath),
  /** Caminho no disco de um arquivo escolhido pelo usuário. */
  getFilePath: (file) => {
    try {
      return webUtils.getPathForFile(file) || '';
    } catch {
      return '';
    }
  },
  /** Renomeia arquivos no próprio local, após confirmação do usuário. */
  renameFiles: (pairs) => ipcRenderer.invoke('desktop:rename-files', pairs),
});
