import { categories } from './config/tools.js';
import { dom, switchView, hideAlert } from './ui.js';
import { setupToolInterface } from './handlers/toolSelectionHandler.js';
import { renderIcons } from './utils/icons.js';
import {
  getFavorites,
  getRecents,
  isFavorite,
  pushRecent,
  toggleFavorite,
} from './utils/preferences.js';
import { toolKeywords } from './config/tool-keywords.js';
import { matchesSearch, normalizeText } from './utils/search.js';
import { setupDownloadLinks } from './utils/desktop-download.js';
import '../css/styles.css';

const init = () => {
  // Desktop (Electron) e modo simples: só as ferramentas, sem marketing.
  // As seções são escondidas por CSS (classes em <html>, ver index.html e
  // styles.css), antes da primeira pintura, para a tela não "piscar".
  const isDesktop = /Electron/i.test(navigator.userAgent);
  if (isDesktop) {
    document.documentElement.classList.add('is-desktop', 'hide-branding');
    document.body.classList.add('is-desktop');
  }
  if (__SIMPLE_MODE__) {
    document.documentElement.classList.add('hide-branding');
  }

  if (__SIMPLE_MODE__ || isDesktop) {
    document.title = 'Ferramentas PDF';

    const toolsHeader = document.getElementById('tools-header');
    if (toolsHeader) {
      const title = toolsHeader.querySelector('h2');
      const subtitle = toolsHeader.querySelector('p');
      if (title) {
        title.textContent = 'Ferramentas PDF';
        title.className = 'page-title mb-2';
      }
      if (subtitle) {
        subtitle.textContent = isDesktop
          ? 'Escolha uma ferramenta. Tudo roda neste computador: nenhum arquivo é enviado para a internet.'
          : 'Selecione uma ferramenta para começar';
        subtitle.className = 'page-lead';
      }
    }

    // No desktop o arquivo não é "baixado": o usuário escolhe onde salvar.
    const lastStep = document.querySelector(
      '#how-it-works li:last-child div'
    );
    if (isDesktop && lastStep) {
      lastStep.querySelector('strong').textContent = 'Processe e salve';
      lastStep.querySelector('span').textContent =
        'Clique no botão final e escolha onde salvar o resultado.';
    }
  }

  // Versão web: link para baixar o app desktop (no próprio app não aparece).
  if (!isDesktop) setupDownloadLinks();

  // Rodapé: ano sempre atual, sem precisar editar o HTML a cada virada.
  const yearEl = document.getElementById('current-year');
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());

  dom.toolGrid.textContent = '';

  type Tool = { id: string; name: string; icon: string; subtitle?: string };
  const toolsById = new Map<string, Tool>();
  categories.forEach((category) =>
    (category.tools as Tool[]).forEach((tool) => {
      if (!toolsById.has(tool.id)) toolsById.set(tool.id, tool);
    })
  );

  const GRID_CLASS =
    'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 md:gap-6';

  const updateFavoriteButton = (btn: HTMLElement, favorite: boolean) => {
    btn.classList.toggle('is-favorite', favorite);
    btn.setAttribute('aria-pressed', String(favorite));
    const label = favorite ? 'Remover das favoritas' : 'Adicionar às favoritas';
    btn.title = label;
    btn.setAttribute('aria-label', label);
  };

  const createToolCard = (tool: Tool) => {
    const toolCard = document.createElement('div');
    toolCard.className =
      'tool-card relative p-4 cursor-pointer flex flex-col items-center justify-center text-center';
    toolCard.dataset.toolId = tool.id;
    toolCard.tabIndex = 0;
    toolCard.setAttribute('role', 'button');
    if (tool.subtitle) toolCard.title = tool.subtitle;
    // Texto usado pela busca: nome, descrição e sinônimos, sem acentos.
    toolCard.dataset.search = normalizeText(
      [tool.name, tool.subtitle ?? '', toolKeywords[tool.id] ?? ''].join(' ')
    );

    const favBtn = document.createElement('button');
    favBtn.type = 'button';
    favBtn.className = 'fav-btn';
    favBtn.innerHTML = '<i data-lucide="star" class="w-4 h-4"></i>';
    updateFavoriteButton(favBtn, isFavorite(tool.id));

    const icon = document.createElement('i');
    icon.className = 'tool-card__icon';
    icon.setAttribute('data-lucide', tool.icon);

    const toolName = document.createElement('h3');
    toolName.className = '';
    toolName.textContent = tool.name;

    toolCard.append(favBtn, icon, toolName);

    if (tool.subtitle) {
      const toolSubtitle = document.createElement('p');
      toolSubtitle.className = 'text-xs text-gray-400 mt-1 px-2';
      toolSubtitle.textContent = tool.subtitle;
      toolCard.appendChild(toolSubtitle);
    }

    return toolCard;
  };

  const createGroup = (name: string, tools: Tool[], extraClass = '') => {
    const group = document.createElement('div');
    group.className = `category-group col-span-full ${extraClass}`.trim();

    const title = document.createElement('h2');
    title.className = 'category-title';
    title.textContent = name;

    const toolsContainer = document.createElement('div');
    toolsContainer.className = GRID_CLASS;
    tools.forEach((tool) => toolsContainer.appendChild(createToolCard(tool)));

    group.append(title, toolsContainer);
    return group;
  };

  // Acesso rápido: favoritas e usadas recentemente, no topo da grade.
  const quickAccess = document.createElement('div');
  quickAccess.id = 'quick-access';
  quickAccess.className = 'col-span-full';
  dom.toolGrid.appendChild(quickAccess);

  const renderQuickAccess = () => {
    quickAccess.textContent = '';
    const known = (ids: string[]) =>
      ids.map((id) => toolsById.get(id)).filter((t): t is Tool => !!t);

    const favorites = known(getFavorites());
    const favoriteIds = new Set(favorites.map((t) => t.id));
    const recents = known(getRecents()).filter((t) => !favoriteIds.has(t.id));

    if (favorites.length > 0) {
      quickAccess.appendChild(
        createGroup('Favoritas', favorites, 'quick-group')
      );
    }
    if (recents.length > 0) {
      quickAccess.appendChild(
        createGroup('Usadas recentemente', recents, 'quick-group')
      );
    }
    quickAccess.classList.toggle('hidden', quickAccess.children.length === 0);
    renderIcons();
  };

  categories.forEach((category) => {
    dom.toolGrid.appendChild(
      createGroup(category.name, category.tools as Tool[])
    );
  });
  renderQuickAccess();

  const searchBar = document.getElementById('search-bar');
  const categoryGroups = dom.toolGrid.querySelectorAll(
    '.category-group:not(.quick-group)'
  );

  searchBar.addEventListener('input', () => {
    // @ts-expect-error TS(2339) FIXME: Property 'value' does not exist on type 'HTMLEleme... Remove this comment to see the full error message
    const searchTerm = searchBar.value.trim();

    // Durante a busca o acesso rápido some, para não repetir resultados.
    quickAccess.classList.toggle(
      'hidden',
      searchTerm.length > 0 || quickAccess.children.length === 0
    );

    categoryGroups.forEach((group) => {
      const toolCards = group.querySelectorAll('.tool-card');
      let visibleToolsInCategory = 0;

      toolCards.forEach((card) => {
        const isMatch = matchesSearch(
          (card as HTMLElement).dataset.search ?? '',
          searchTerm
        );

        card.classList.toggle('hidden', !isMatch);
        if (isMatch) {
          visibleToolsInCategory++;
        }
      });

      group.classList.toggle('hidden', visibleToolsInCategory === 0);
    });

    const noResults = document.getElementById('no-results');
    if (noResults) {
      const anyVisible = Array.from(categoryGroups).some(
        (g) => !g.classList.contains('hidden')
      );
      noResults.classList.toggle('hidden', anyVisible);
    }
  });

  window.addEventListener('keydown', function (e) {
    const key = e.key.toLowerCase();
    const isMac = navigator.userAgent.toUpperCase().includes('MAC');
    const isCtrlK = e.ctrlKey && key === 'k';
    const isCmdK = isMac && e.metaKey && key === 'k';

    if (isCtrlK || isCmdK) {
      e.preventDefault();
      searchBar.focus();
    }

    if (key === 'escape') {
      const alertOpen = !dom.alertModal.classList.contains('hidden');
      const loaderOpen = !dom.loaderModal.classList.contains('hidden');
      if (alertOpen) {
        hideAlert();
        return;
      }
      if (loaderOpen) return;
      if (document.activeElement === searchBar) {
        (searchBar as HTMLInputElement).value = '';
        searchBar.dispatchEvent(new Event('input'));
        return;
      }
      if (!dom.toolInterface.classList.contains('hidden')) {
        switchView('grid');
      }
    }
  });

  const shortcutK = document.getElementById('shortcut');
  const isIosOrAndroid = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

  if (isIosOrAndroid) {
    shortcutK.style.display = 'none';
  } else {
    shortcutK.textContent = navigator.userAgent.toUpperCase().includes('MAC')
      ? '⌘ + K'
      : 'Ctrl + K';
  }

  const openCardFromEvent = (e: Event) => {
    const target = e.target as HTMLElement;
    const card = target.closest('.tool-card') as HTMLElement;
    if (!card) return;
    const toolId = card.dataset.toolId;

    // Estrela: favorita/desfavorita sem abrir a ferramenta.
    if (target.closest('.fav-btn')) {
      const favorite = toggleFavorite(toolId);
      dom.toolGrid
        .querySelectorAll<HTMLElement>(
          `.tool-card[data-tool-id="${toolId}"] .fav-btn`
        )
        .forEach((btn) => updateFavoriteButton(btn, favorite));
      renderQuickAccess();
      return;
    }

    pushRecent(toolId);
    renderQuickAccess();
    setupToolInterface(toolId);
  };
  dom.toolGrid.addEventListener('click', openCardFromEvent);
  dom.toolGrid.addEventListener('keydown', (e: KeyboardEvent) => {
    // Na estrela, Enter/Espaço já disparam o clique do próprio botão.
    if ((e.target as HTMLElement).closest('.fav-btn')) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openCardFromEvent(e);
    }
  });
  dom.backToGridBtn.addEventListener('click', () => switchView('grid'));
  dom.alertOkBtn.addEventListener('click', hideAlert);

  const faqAccordion = document.getElementById('faq-accordion');
  if (faqAccordion) {
    faqAccordion.addEventListener('click', (e) => {
      // @ts-expect-error TS(2339) FIXME: Property 'closest' does not exist on type 'EventTa... Remove this comment to see the full error message
      const questionButton = e.target.closest('.faq-question');
      if (!questionButton) return;

      const faqItem = questionButton.parentElement;
      const answer = faqItem.querySelector('.faq-answer');

      faqItem.classList.toggle('open');

      if (faqItem.classList.contains('open')) {
        answer.style.maxHeight = answer.scrollHeight + 'px';
      } else {
        answer.style.maxHeight = '0px';
      }
    });
  }

  renderIcons();
  console.log('Please share our tool and share the love!');
};

document.addEventListener('DOMContentLoaded', init);
