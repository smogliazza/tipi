/**
 * El backend hace un POST a la URL que registra el navegador. Para que nadie la use para
 * llegar a hosts internos (SSRF), solo se aceptan HTTPS hacia los servicios de push de los
 * navegadores (Chrome/Edge/Android, Firefox, Safari, Windows).
 */
const ALLOWED_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/,
  /^([a-z0-9-]+\.)*push\.apple\.com$/,
  /^([a-z0-9-]+\.)*notify\.windows\.com$/,
];

export function isAllowedPushEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  return (
    url.protocol === 'https:' &&
    url.port === '' &&
    url.username === '' &&
    url.password === '' &&
    ALLOWED_HOSTS.some((pattern) => pattern.test(url.hostname))
  );
}
