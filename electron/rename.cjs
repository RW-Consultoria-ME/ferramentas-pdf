const fsp = require('fs/promises');
const path = require('path');
const crypto = require('crypto');

const INVALID_NAME = /[<>:"/\\|?*\x00-\x1f]/;

// Windows e macOS tratam "A.pdf" e "a.pdf" como o mesmo arquivo.
const caseInsensitive =
  process.platform === 'win32' || process.platform === 'darwin';
const key = (p) => (caseInsensitive ? p.toLowerCase() : p);

async function exists(p) {
  try {
    await fsp.access(p);
    return true;
  } catch {
    return false;
  }
}

/**
 * Valida os pares e devolve o plano de renomeação, sem tocar no disco.
 * @param {{ from: string, toName: string }[]} pairs
 * @returns {Promise<{ from: string, to: string }[]>}
 */
async function planRename(pairs) {
  if (!Array.isArray(pairs) || pairs.length === 0) {
    throw new Error('Nenhum arquivo para renomear.');
  }

  const plan = [];
  const sources = new Set();
  const targets = new Set();

  for (const pair of pairs) {
    const fromRaw = pair && pair.from;
    const toName = pair && pair.toName;
    if (typeof fromRaw !== 'string' || !path.isAbsolute(fromRaw)) {
      throw new Error('Caminho de arquivo inválido.');
    }
    if (
      typeof toName !== 'string' ||
      toName.trim() === '' ||
      toName !== path.basename(toName) ||
      INVALID_NAME.test(toName) ||
      /[. ]$/.test(toName)
    ) {
      throw new Error(`Nome inválido: "${toName}".`);
    }

    const from = path.resolve(fromRaw);
    const to = path.join(path.dirname(from), toName);

    let stat;
    try {
      stat = await fsp.stat(from);
    } catch {
      throw new Error(`Arquivo não encontrado: ${path.basename(from)}`);
    }
    if (!stat.isFile()) {
      throw new Error(`Não é um arquivo: ${path.basename(from)}`);
    }
    if (sources.has(key(from))) {
      throw new Error(`Arquivo selecionado duas vezes: ${path.basename(from)}`);
    }
    if (targets.has(key(to))) {
      throw new Error(`Dois arquivos receberiam o mesmo nome: "${toName}".`);
    }
    sources.add(key(from));
    targets.add(key(to));
    plan.push({ from, to });
  }

  // Um destino só pode já existir se for um dos arquivos sendo renomeados.
  for (const { to } of plan) {
    if (!sources.has(key(to)) && (await exists(to))) {
      throw new Error(
        `Já existe um arquivo chamado "${path.basename(to)}" na pasta. Nada foi alterado.`
      );
    }
  }

  return plan;
}

/**
 * Executa o plano em duas fases (origem -> temporário -> destino), o que
 * permite trocas de nome entre arquivos (a->b, b->a). Em caso de erro, desfaz
 * o que já foi feito.
 * @param {{ from: string, to: string }[]} plan
 */
async function executeRename(plan) {
  const work = plan.filter(({ from, to }) => from !== to);
  const token = crypto.randomBytes(6).toString('hex');
  const staged = []; // { from, temp, to, done }

  try {
    for (let i = 0; i < work.length; i++) {
      const { from, to } = work[i];
      const temp = path.join(path.dirname(from), `.rwpdf-${token}-${i}.tmp`);
      await fsp.rename(from, temp);
      staged.push({ from, temp, to, done: false });
    }
    for (const item of staged) {
      await fsp.rename(item.temp, item.to);
      item.done = true;
    }
  } catch (error) {
    for (const item of staged.reverse()) {
      try {
        await fsp.rename(item.done ? item.to : item.temp, item.from);
      } catch {
        // Melhor esforço: segue desfazendo os demais.
      }
    }
    throw new Error(
      `Falha ao renomear (${error.code || error.message}). As alterações foram desfeitas.`
    );
  }

  return plan;
}

module.exports = { planRename, executeRename };
