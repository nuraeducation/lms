export type VideoEmbed = { kind: "iframe"; src: string; provider: string } | { kind: "video"; src: string };

/** Ubah URL video (YouTube, Vimeo, Google Drive, atau file langsung) menjadi sumber embed. */
export function getVideoEmbed(rawUrl: string | null | undefined): VideoEmbed | null {
  if (!rawUrl) return null;
  let url: URL;
  try {
    url = new URL(rawUrl.trim(), "http://local");
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^www\.|^m\./, "");

  if (host === "youtube.com" || host === "youtube-nocookie.com") {
    let id: string | null = null;
    if (url.pathname === "/watch") id = url.searchParams.get("v");
    else {
      const m = /^\/(?:embed|shorts|live|v)\/([\w-]{6,})/.exec(url.pathname);
      if (m) id = m[1];
    }
    if (id && /^[\w-]{6,}$/.test(id)) {
      return { kind: "iframe", provider: "youtube", src: `https://www.youtube-nocookie.com/embed/${id}?rel=0` };
    }
    return null;
  }
  if (host === "youtu.be") {
    const id = url.pathname.slice(1).split("/")[0];
    return /^[\w-]{6,}$/.test(id)
      ? { kind: "iframe", provider: "youtube", src: `https://www.youtube-nocookie.com/embed/${id}?rel=0` }
      : null;
  }
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const m = /\/(?:video\/)?(\d+)/.exec(url.pathname);
    return m ? { kind: "iframe", provider: "vimeo", src: `https://player.vimeo.com/video/${m[1]}` } : null;
  }
  if (host === "drive.google.com") {
    const m = /\/file\/d\/([\w-]+)/.exec(url.pathname);
    const id = m?.[1] ?? url.searchParams.get("id");
    return id ? { kind: "iframe", provider: "gdrive", src: `https://drive.google.com/file/d/${id}/preview` } : null;
  }
  if (/\.(mp4|webm|ogg|mov)$/i.test(url.pathname) || url.pathname.startsWith("/api/files/")) {
    return { kind: "video", src: rawUrl.trim() };
  }
  return null;
}
