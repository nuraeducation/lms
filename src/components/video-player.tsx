import { getVideoEmbed } from "@/lib/video";

export function VideoPlayer({ url, title }: { url: string; title: string }) {
  const embed = getVideoEmbed(url);
  if (!embed) {
    return (
      <a href={url} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-brand-700 underline">
        Buka video di tab baru
      </a>
    );
  }
  return (
    <div className="aspect-video w-full overflow-hidden rounded-xl bg-black shadow">
      {embed.kind === "iframe" ? (
        <iframe
          src={embed.src}
          title={title}
          className="size-full"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      ) : (
        <video src={embed.src} controls className="size-full" preload="metadata" />
      )}
    </div>
  );
}
