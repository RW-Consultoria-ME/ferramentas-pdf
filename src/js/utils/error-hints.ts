/**
 * Transforma mensagens técnicas de erro em orientação prática.
 *
 * Várias ferramentas repassam o texto bruto do erro (em inglês, vindo das
 * bibliotecas de PDF). Quando a causa é reconhecida, o alerta ganha uma dica
 * dizendo o que o usuário pode fazer.
 */

const HINTS: { pattern: RegExp; hint: string }[] = [
  {
    pattern: /encrypt|password/i,
    hint: 'O PDF está protegido por senha, ou a senha informada está incorreta. Confira a senha ou abra o arquivo primeiro em "Descriptografar PDF".',
  },
  {
    pattern:
      /failed to parse|invalid pdf|no pdf header|invalidpdfexception|corrupt|bad xref|unexpected end|missing pdf/i,
    hint: 'O arquivo parece estar danificado ou não é um PDF válido. Confira se ele abre em um leitor de PDF ou gere o arquivo novamente.',
  },
  {
    pattern:
      /out of memory|allocation failed|invalid array length|invalid typed array length|maximum call stack|array buffer allocation/i,
    hint: 'O arquivo é grande demais para a memória disponível. Feche outros programas ou divida o PDF em partes menores com "Dividir PDF".',
  },
  {
    pattern:
      /failed to fetch|networkerror|dynamically imported module|loading chunk|importing a module script failed/i,
    hint: 'Um componente do aplicativo não carregou. Feche e abra o aplicativo de novo.',
  },
];

/** Dica para a mensagem, ou `null` se a causa não for reconhecida. */
export function errorHint(message: string): string | null {
  if (!message) return null;
  return HINTS.find(({ pattern }) => pattern.test(message))?.hint ?? null;
}

// Causa técnica do último erro capturado por uma ferramenta. As ferramentas
// mostram uma mensagem genérica ("Não foi possível..."); a causa real fica
// guardada aqui por instantes, só para escolher a dica certa.
const CAUSE_MAX_AGE_MS = 3000;
let lastCause: { text: string; at: number } | null = null;

/** Registra a causa de um erro logo antes de o alerta ser exibido. */
export function noteError(error: unknown) {
  const text =
    error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  lastCause = { text, at: Date.now() };
}

function takeRecentCause(): string {
  const cause = lastCause;
  lastCause = null;
  return cause && Date.now() - cause.at <= CAUSE_MAX_AGE_MS ? cause.text : '';
}

/** Mensagem original acrescida da dica, quando houver. */
export function withErrorHint(message: string): string {
  const cause = takeRecentCause();
  const hint = errorHint(message) ?? errorHint(cause);
  if (!hint || message.includes(hint)) return message;
  return `${message}\n\nO que fazer: ${hint}`;
}
