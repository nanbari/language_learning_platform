/** Adresses des vidéos d'une leçon : lien YouTube ou fichier vidéo (R2). */

/** Lien YouTube → adresse d'intégration (sans cookies), sinon null. */
export function getYoutubeEmbedUrl(url: string): string | null {
  const match = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  return match ? `https://www.youtube-nocookie.com/embed/${match[1]}?rel=0` : null;
}

/** Seuls http(s) et blob: passent dans un <video src> : jamais javascript:, data:, etc. */
export function isSafeVideoUrl(url: string): boolean {
  if (!url.trim()) return false;
  try {
    const u = new URL(url, "http://x");
    return u.protocol === "https:" || u.protocol === "http:" || u.protocol === "blob:";
  } catch { return false; }
}
