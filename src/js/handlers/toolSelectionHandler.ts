import { state, saveScrollPosition } from '../state.js';
import {
  dom,
  switchView,
  toolTemplates,
  showLoader,
  hideLoader,
  showAlert,
} from '../ui.js';
import { setupFileInputHandler } from './fileHandler.js';
import { loadToolLogic, type ToolLogic } from '../logic/index.js';
import { renderIcons } from '../utils/icons.js';
import { decorateToolInterface } from './toolGuide.js';

const SETUP_AFTER_UPLOAD = ['sign-pdf'];

// Só mostra o aviso de carregamento se o código da ferramenta demorar.
const LOADER_DELAY_MS = 200;

let openRequest = 0;

export async function setupToolInterface(toolId: any) {
  const request = ++openRequest;

  // Salvar posição atual do scroll antes de navegar
  saveScrollPosition();

  window.scrollTo({
    top: 0,
    left: 0,
    behavior: 'instant' as ScrollBehavior,
  });

  state.activeTool = toolId;
  dom.toolContent.innerHTML = toolTemplates[toolId]();
  decorateToolInterface(toolId);
  renderIcons();
  switchView('tool');

  // O código da ferramenta é baixado sob demanda, na primeira abertura.
  let loaderShown = false;
  const loaderTimer = setTimeout(() => {
    loaderShown = true;
    showLoader('Carregando ferramenta...');
  }, LOADER_DELAY_MS);

  let logic: ToolLogic | null;
  try {
    logic = await loadToolLogic(toolId);
  } catch (e) {
    console.error(`Falha ao carregar a ferramenta "${toolId}":`, e);
    if (request === openRequest) {
      switchView('grid');
      showAlert(
        'Erro',
        'Não foi possível carregar esta ferramenta. Tente abrir novamente.'
      );
    }
    return;
  } finally {
    clearTimeout(loaderTimer);
    if (loaderShown) hideLoader();
  }

  // Usuário voltou ou abriu outra ferramenta enquanto esta carregava.
  if (request !== openRequest || state.activeTool !== toolId) return;

  const fileInput = document.getElementById('file-input');
  const processBtn = document.getElementById('process-btn');

  if (!fileInput && processBtn && logic) {
    processBtn.onclick = logic.process ?? null;
  }

  if (logic && typeof logic.setup === 'function') {
    if (!SETUP_AFTER_UPLOAD.includes(toolId)) {
      logic.setup();
    }
  }

  if (fileInput) {
    setupFileInputHandler(toolId);
  }
}
