const { app, BrowserWindow, Menu, shell } = require('electron');
const path = require('path');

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
    backgroundColor: '#2D3748',
    show: false,
    autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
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

app.whenReady().then(() => {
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
