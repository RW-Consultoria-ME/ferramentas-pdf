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
import '../css/styles.css';

const init = () => {
  // Desktop (Electron): layout compacto, sem marketing, foco nas ferramentas.
  const isDesktop = /Electron/i.test(navigator.userAgent);
  if (isDesktop) {
    document.body.classList.add('is-desktop');
  }

  // Handle simple mode - mostrar somente as ferramentas
  if (__SIMPLE_MODE__ || isDesktop) {
    const hideBrandingSections = () => {
      // Ocultar completamente a navegação (no desktop ela fica como "Início")
      const nav = document.querySelector('nav');
      if (nav && !isDesktop) {
        nav.style.display = 'none';
      }

      const heroSection = document.getElementById('hero-section');
      if (heroSection) {
        heroSection.style.display = 'none';
      }

      const featuresSection = document.getElementById('features-section');
      if (featuresSection) {
        featuresSection.style.display = 'none';
      }

      const securitySection = document.getElementById(
        'security-compliance-section'
      );
      if (securitySection) {
        securitySection.style.display = 'none';
      }

      const faqSection = document.getElementById('faq-accordion');
      if (faqSection) {
        faqSection.style.display = 'none';
      }

      const testimonialsSection = document.getElementById(
        'testimonials-section'
      );
      if (testimonialsSection) {
        testimonialsSection.style.display = 'none';
      }

      const supportSection = document.getElementById('support-section');
      if (supportSection) {
        supportSection.style.display = 'none';
      }

      // Ocultar completamente o rodapé
      const footer = document.querySelector('footer');
      if (footer) {
        footer.style.display = 'none';
      }

      const sectionDividers = document.querySelectorAll('.section-divider');
      sectionDividers.forEach((divider) => {
        (divider as HTMLElement).style.display = 'none';
      });

      document.title = isDesktop ? 'RW PDF' : 'Ferramentas PDF';

      const toolsHeader = document.getElementById('tools-header');
      if (toolsHeader) {
        const title = toolsHeader.querySelector('h2');
        const subtitle = toolsHeader.querySelector('p');
        if (title) {
          title.textContent = isDesktop ? 'RW PDF' : 'Ferramentas PDF';
          title.className = 'text-4xl md:text-5xl font-bold text-white mb-3';
        }
        if (subtitle) {
          subtitle.textContent = isDesktop
            ? 'Escolha uma ferramenta. Tudo roda neste computador: nenhum arquivo é enviado para a internet.'
            : 'Selecione uma ferramenta para começar';
          subtitle.className = 'text-lg text-gray-400';
        }
      }

      const app = document.getElementById('app');
      if (app) {
        app.style.paddingTop = '1rem';
      }
    };

    hideBrandingSections();
  }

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
      'tool-card relative bg-gray-800 rounded-xl p-4 cursor-pointer flex flex-col items-center justify-center text-center';
    toolCard.dataset.toolId = tool.id;
    toolCard.tabIndex = 0;
    toolCard.setAttribute('role', 'button');
    if (tool.subtitle) toolCard.title = tool.subtitle;

    const favBtn = document.createElement('button');
    favBtn.type = 'button';
    favBtn.className = 'fav-btn';
    favBtn.innerHTML = '<i data-lucide="star" class="w-4 h-4"></i>';
    updateFavoriteButton(favBtn, isFavorite(tool.id));

    const icon = document.createElement('i');
    icon.className = 'w-10 h-10 mb-3 text-indigo-400';
    icon.setAttribute('data-lucide', tool.icon);

    const toolName = document.createElement('h3');
    toolName.className = 'font-semibold text-white';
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
    title.className = 'text-xl font-bold text-indigo-400 mb-4 mt-8 first:mt-0';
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
    const searchTerm = searchBar.value.toLowerCase().trim();

    // Durante a busca o acesso rápido some, para não repetir resultados.
    quickAccess.classList.toggle(
      'hidden',
      searchTerm.length > 0 || quickAccess.children.length === 0
    );

    categoryGroups.forEach((group) => {
      const toolCards = group.querySelectorAll('.tool-card');
      let visibleToolsInCategory = 0;

      toolCards.forEach((card) => {
        const toolName = card.querySelector('h3').textContent.toLowerCase();
        const toolSubtitle =
          card.querySelector('p')?.textContent.toLowerCase() || '';
        const isMatch =
          toolName.includes(searchTerm) || toolSubtitle.includes(searchTerm);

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
