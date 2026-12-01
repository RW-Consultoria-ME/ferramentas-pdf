/**
 * Link "Baixar para Windows" da versão web.
 *
 * O link sempre funciona sem JavaScript: aponta para a página da versão mais
 * recente no GitHub. Quando o usuário mostra intenção de clicar (passa o mouse
 * ou foca o link), o app consulta o GitHub e troca o destino pelo instalador
 * (.exe) da última versão, para o download começar direto.
 *
 * A consulta só acontece nesse momento, nunca ao abrir a página.
 */

const REPO = 'RW-Consultoria-ME/ferramentas-pdf';
export const RELEASES_PAGE = `https://github.com/${REPO}/releases/latest`;
const LATEST_API = `https://api.github.com/repos/${REPO}/releases/latest`;
const DOWNLOAD_PREFIX = `https://github.com/${REPO}/releases/download/`;

export type LatestInstaller = { url: string; version: string };

/** Extrai o instalador .exe da resposta da API de releases do GitHub. */
export function pickInstaller(release: any): LatestInstaller | null {
  const assets: any[] = Array.isArray(release?.assets) ? release.assets : [];
  const exe = assets.find(
    (a) =>
      typeof a?.name === 'string' &&
      /\.exe$/i.test(a.name) &&
      typeof a?.browser_download_url === 'string' &&
      // Só aceita arquivo publicado no próprio repositório.
      a.browser_download_url.startsWith(DOWNLOAD_PREFIX)
  );
  if (!exe) return null;
  const version = String(release?.tag_name ?? '').replace(/^v/i, '');
  return { url: exe.browser_download_url, version };
}

let lookup: Promise<LatestInstaller | null> | null = null;

function findLatestInstaller(): Promise<LatestInstaller | null> {
  if (!lookup) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    lookup = fetch(LATEST_API, {
      signal: controller.signal,
      headers: { Accept: 'application/vnd.github+json' },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then(pickInstaller)
      .catch(() => null)
      .finally(() => clearTimeout(timer));
  }
  return lookup;
}

/** Liga os links marcados com `data-desktop-download`. */
export function setupDownloadLinks() {
  const links = document.querySelectorAll<HTMLAnchorElement>(
    'a[data-desktop-download]'
  );
  if (links.length === 0) return;

  const upgrade = async () => {
    const installer = await findLatestInstaller();
    if (!installer) return; // Mantém o link para a página de versões.
    links.forEach((link) => {
      link.href = installer.url;
      link.removeAttribute('target');
      if (installer.version) {
        link.title = `Instalador para Windows, versão ${installer.version}`;
      }
    });
  };

  links.forEach((link) => {
    link.addEventListener('pointerenter', upgrade, { once: true });
    link.addEventListener('focus', upgrade, { once: true });
  });
}
