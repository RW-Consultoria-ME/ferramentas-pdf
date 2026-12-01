const {
  app,
  BrowserWindow,
  Menu,
  shell,
  ipcMain,
  dialog,
  nativeTheme,
} = require('electron');
const path = require('path');
const fsp = require('fs/promises');
const { planRename, executeRename } = require('./rename.cjs');

const ZOOM_STEP = 0.1;
const ZOOM_MIN = 0.6;
const ZOOM_MAX = 2.0;

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    title: 'RW PDF',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#161617' : '#f5f5f7',
    show: false,
    autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  });

  const indexPath = path.join(__dirname, '..', 'dist', 'index.html');
  win.loadFile(indexPath);

  // Ensure menu bar stays hidden
  win.setMenuBarVisibility(false);

  // Evita flash branco: mostra a janela só quando o conteúdo estiver pronto.
  win.once('ready-to-show', () => {
    win.maximize();
    win.show();
  });

  // Mantém o título fixo, independente do <title> da página.
  win.on('page-title-updated', (event) => {
    event.preventDefault();
    win.setTitle('RW PDF');
  });

  // Links externos abrem no navegador padrão, nunca dentro do app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file:')) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });

  // Sem menu não há atalhos de zoom; recria Ctrl +/-/0 e F11 manualmente.
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    const ctrl = input.control || input.meta;
    const wc = win.webContents;

    if (ctrl && (input.key === '=' || input.key === '+')) {
      wc.setZoomFactor(Math.min(ZOOM_MAX, wc.getZoomFactor() + ZOOM_STEP));
      event.preventDefault();
    } else if (ctrl && input.key === '-') {
      wc.setZoomFactor(Math.max(ZOOM_MIN, wc.getZoomFactor() - ZOOM_STEP));
      event.preventDefault();
    } else if (ctrl && input.key === '0') {
      wc.setZoomFactor(1);
      event.preventDefault();
    } else if (input.key === 'F11') {
      win.setFullScreen(!win.isFullScreen());
      event.preventDefault();
    }
  });
}

// ---------------------------------------------------------------------------
// Arquivos: salvar resultados e renomear no local
// ---------------------------------------------------------------------------

// Última pasta usada em "Salvar como" (apenas durante esta sessão).
let lastSaveDir = null;
// Só arquivos que o próprio app gravou/renomeou podem ser abertos na pasta.
const knownPaths = new Set();

function registerFileHandlers() {
  ipcMain.handle('desktop:save-file', async (event, name, bytes) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const safeName = path.basename(String(name || 'arquivo')) || 'arquivo';
    const ext = path.extname(safeName).slice(1);
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: 'Salvar arquivo',
      defaultPath: path.join(lastSaveDir || app.getPath('downloads'), safeName),
      filters: ext
        ? [
            { name: `Arquivo ${ext.toUpperCase()}`, extensions: [ext] },
            { name: 'Todos os arquivos', extensions: ['*'] },
          ]
        : [],
    });
    if (canceled || !filePath) return { canceled: true };

    try {
      await fsp.writeFile(filePath, Buffer.from(bytes));
    } catch (error) {
      return { error: error.message };
    }
    lastSaveDir = path.dirname(filePath);
    knownPaths.add(filePath);
    return { path: filePath };
  });

  ipcMain.handle('desktop:show-in-folder', (_event, filePath) => {
    if (typeof filePath !== 'string' || !knownPaths.has(filePath)) return false;
    shell.showItemInFolder(filePath);
    return true;
  });

  ipcMain.handle('desktop:rename-files', async (event, pairs) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    let plan;
    try {
      plan = await planRename(pairs);
    } catch (error) {
      return { error: error.message };
    }

    const changes = plan.filter(({ from, to }) => from !== to);
    if (changes.length === 0) {
      return { error: 'Os arquivos já estão com esses nomes.' };
    }

    const folders = [...new Set(changes.map(({ from }) => path.dirname(from)))];
    const sample = changes
      .slice(0, 3)
      .map(({ from, to }) => `${path.basename(from)}  →  ${path.basename(to)}`)
      .join('\n');
    const more = changes.length > 3 ? `\n… e mais ${changes.length - 3}` : '';

    // A confirmação é feita aqui, na janela nativa, e não pela interface:
    // nenhum arquivo é renomeado sem o usuário ver e aceitar esta mensagem.
    const { response } = await dialog.showMessageBox(win, {
      type: 'question',
      buttons: ['Renomear', 'Cancelar'],
      defaultId: 0,
      cancelId: 1,
      noLink: true,
      title: 'Renomear arquivos',
      message: `Renomear ${changes.length} arquivo(s)?`,
      detail:
        `Os próprios arquivos mudarão de nome em:\n${folders.join('\n')}\n\n` +
        `${sample}${more}`,
    });
    if (response !== 0) return { canceled: true };

    try {
      await executeRename(plan);
    } catch (error) {
      return { error: error.message };
    }
    plan.forEach(({ to }) => knownPaths.add(to));
    return { renamed: plan };
  });
}

app.whenReady().then(() => {
  registerFileHandlers();
  // Remove the default application menu entirely
  Menu.setApplicationMenu(null);
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
