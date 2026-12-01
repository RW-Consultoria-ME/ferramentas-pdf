import { categories } from '../config/tools.js';
import { getDesktop } from '../utils/desktop.js';

/**
 * Guia didático da interface de ferramenta.
 *
 * Após o template da ferramenta ser renderizado, injeta marcadores de passo
 * ("Passo 1 · Envie os arquivos", "Passo 2 · Configure", "Passo final ·
 * Processe e baixe") e um cabeçalho com categoria + descrição curta, para o
 * usuário entender a ordem das ações sem precisar de manual.
 */

type ToolMeta = { category: string; name: string; subtitle?: string };

export function findToolMeta(toolId: string): ToolMeta | null {
  for (const category of categories) {
    const tool = (category.tools as any[]).find((t) => t.id === toolId);
    if (tool) {
      return { category: category.name, name: tool.name, subtitle: tool.subtitle };
    }
  }
  return null;
}

function createStepBadge(step: string, text: string, hint?: string) {
  const wrap = document.createElement('div');
  wrap.className = 'step-badge';
  wrap.setAttribute('data-guide', '1');

  const num = document.createElement('span');
  num.className = 'step-badge__num';
  num.textContent = step;

  const label = document.createElement('span');
  label.className = 'step-badge__text';
  label.textContent = text;

  wrap.append(num, label);

  if (hint) {
    const hintEl = document.createElement('span');
    hintEl.className = 'step-badge__hint';
    hintEl.textContent = hint;
    wrap.appendChild(hintEl);
  }
  return wrap;
}

function createHeader(meta: ToolMeta) {
  const header = document.createElement('div');
  header.className = 'tool-guide-header';
  header.setAttribute('data-guide', '1');

  const crumb = document.createElement('p');
  crumb.className = 'tool-guide-header__crumb';
  crumb.textContent = `${meta.category} › ${meta.name}`;
  header.appendChild(crumb);

  if (meta.subtitle) {
    const sub = document.createElement('p');
    sub.className = 'tool-guide-header__subtitle';
    sub.textContent = meta.subtitle;
    header.appendChild(sub);
  }
  return header;
}

/**
 * Decora o conteúdo da ferramenta (#tool-content) com os marcadores de passo.
 * Idempotente: remove marcadores anteriores antes de inserir.
 */
export function decorateToolInterface(toolId: string) {
  const content = document.getElementById('tool-content');
  if (!content) return;

  content.querySelectorAll('[data-guide]').forEach((el) => el.remove());

  const meta = findToolMeta(toolId);
  if (meta) {
    content.prepend(createHeader(meta));
  }

  let step = 1;

  const dropZone = content.querySelector('#drop-zone');
  if (dropZone) {
    const input = dropZone.querySelector('input[type="file"]');
    const multiple = input?.hasAttribute('multiple');
    dropZone.parentElement?.insertBefore(
      createStepBadge(
        `Passo ${step}`,
        multiple ? 'Envie os arquivos' : 'Envie o arquivo',
        multiple
          ? 'Clique na área abaixo ou arraste. Segure Ctrl para escolher vários de uma vez.'
          : 'Clique na área abaixo ou arraste o arquivo para dentro dela.'
      ),
      dropZone
    );
    step++;
  }

  // Blocos de opções: normalmente escondidos até o upload; o marcador entra
  // dentro do bloco para aparecer junto com ele.
  const optionBlocks = content.querySelectorAll<HTMLElement>(
    '[id$="-options"], [id$="-organizer"], [id$="-rotator"], [id$="-editor"]'
  );
  const firstOptions = optionBlocks[0];
  if (firstOptions) {
    firstOptions.prepend(
      createStepBadge(
        `Passo ${step}`,
        'Ajuste as opções',
        'Revise os campos abaixo. Os valores padrão funcionam na maioria dos casos.'
      )
    );
    step++;
  }

  const processBtn = content.querySelector('#process-btn');
  if (processBtn) {
    processBtn.parentElement?.insertBefore(
      createStepBadge(
        step === 1 ? 'Único passo' : 'Passo final',
        'Processe e baixe',
        toolId === 'rename-pdfs' && getDesktop()
          ? 'Clique no botão e confirme. Os próprios arquivos mudam de nome na pasta onde estão.'
          : getDesktop()
            ? 'Clique no botão e escolha onde salvar o arquivo pronto. Nada é enviado para a internet.'
            : 'Clique no botão. O arquivo pronto é baixado automaticamente. Nada é enviado para a internet.'
      ),
      processBtn
    );
  }
}
