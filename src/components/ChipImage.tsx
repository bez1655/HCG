import React from "react";
import { chipAssetUrl } from "../game/skins";

const cache = new Map<string, string>();
const inFlight = new Map<string, Promise<string>>();
const paintedCache = new Map<string, string>();

async function loadChip(src: string): Promise<string> {
  const cached = cache.get(src);
  if (cached) return cached;
  const pending = inFlight.get(src);
  if (pending) return pending;
  const request = fetch(src)
    .then(async (response) => {
      if (!response.ok) throw new Error(String(response.status));
      const text = await response.text();
      if (!text.trimStart().startsWith("<svg")) throw new Error("not an SVG");
      cache.set(src, text);
      return text;
    })
    .finally(() => inFlight.delete(src));
  inFlight.set(src, request);
  return request;
}

function safeColor(value: string): string {
  return /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : "#00ffaa";
}

export function paintChipSvg(markup: string, value: string): string {
  const color = safeColor(value);
  const dark =
    "#" +
    (color.slice(1).match(/../g) || [])
      .map((channel) =>
        Math.round(parseInt(channel, 16) * 0.55)
          .toString(16)
          .padStart(2, "0")
      )
      .join("");
  return markup
    .replace(/var\(--chip-glow,\s*#[0-9a-f]{3,8}\)/gi, color)
    .replace(/var\(--chip-glow-2,\s*#[0-9a-f]{3,8}\)/gi, dark);
}

function paintedUrl(src: string, markup: string, color: string): string {
  const key = `${src}:${color}`;
  const cached = paintedCache.get(key);
  if (cached) return cached;
  const uri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(paintChipSvg(markup, color))}`;
  if (paintedCache.size >= 64) paintedCache.delete(paintedCache.keys().next().value!);
  paintedCache.set(key, uri);
  return uri;
}

interface ChipImageProps {
  src: string;
  color: string;
  label?: string;
  className?: string;
  style?: React.CSSProperties;
}

const ChipImage = React.memo(({ src, color, label, className, style }: ChipImageProps) => {
  const url = chipAssetUrl(src);
  const tint = safeColor(color);
  const [loaded, setLoaded] = React.useState<{ url: string; markup: string | null } | null>(null);
  const [failed, setFailed] = React.useState<string | null>(null);
  React.useEffect(() => {
    let alive = true;
    if (!cache.has(url)) {
      loadChip(url)
        .then((markup) => {
          if (alive) setLoaded({ url, markup });
        })
        .catch(() => {
          if (alive) setLoaded({ url, markup: null });
        });
    }
    return () => {
      alive = false;
    };
  }, [url]);
  const markup = cache.get(url) || (loaded?.url === url ? loaded.markup : null);
  const image = React.useMemo(
    () => (markup ? paintedUrl(url, markup, tint) : null),
    [url, markup, tint]
  );
  // The source is allowlisted. Rendering as an image isolates SVG ids and never injects markup into the DOM.
  return (
    <div className={className} style={style} role="img" aria-label={label} title={label}>
      {image && failed !== image ? (
        <img
          key={image}
          src={image}
          alt=""
          draggable={false}
          aria-hidden="true"
          className="w-full h-full object-contain"
          onError={() => setFailed(image)}
        />
      ) : (
        <svg viewBox="0 0 64 64" width="100%" height="100%" aria-hidden="true">
          <ellipse cx="32" cy="50" rx="25" ry="8" fill="#121923" stroke={tint} strokeWidth="3" />
          <path d="M32 6 49 24 43 43H21L15 24Z" fill="#35445a" stroke={tint} strokeWidth="3" />
          <path d="M23 26h18" stroke={tint} strokeWidth="4" />
        </svg>
      )}
    </div>
  );
});
ChipImage.displayName = "ChipImage";
export default ChipImage;
