// Pure helpers (no browser APIs), so they can be tested with Node.

function youtubeId(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^(www|m|music)\./, "");
  let id = null;
  if (host === "youtu.be") {
    id = u.pathname.slice(1).split("/")[0];
  } else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    if (u.pathname === "/watch") id = u.searchParams.get("v");
    else id = u.pathname.match(/^\/(?:shorts|live|embed)\/([^/]+)/)?.[1];
  }
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

// Drops tracking parameters so the same article is not saved twice.
function cleanUrl(url) {
  const u = new URL(url);
  for (const key of [...u.searchParams.keys()]) {
    if (/^(utm_.*|fbclid|gclid|mc_cid|mc_eid)$/i.test(key)) u.searchParams.delete(key);
  }
  return u.href;
}

// Reads what we need from the raw HTML of a YouTube watch page.
function youtubeDetails(html) {
  const jsonString = (key) => {
    const m = html.match(new RegExp(`"${key}":"((?:[^"\\\\]|\\\\.)*)"`));
    if (!m) return "";
    try {
      return JSON.parse(`"${m[1]}"`);
    } catch {
      return "";
    }
  };
  // Only trust fields from the player data of this video, not from the sidebar.
  const start = html.indexOf('"videoDetails":');
  const seconds = start < 0 ? 0 : Number(html.slice(start).match(/"lengthSeconds":"(\d+)"/)?.[1] || 0);
  const description = start < 0 ? "" : jsonString("shortDescription");
  const published =
    html.match(/itemprop="datePublished" content="([^"]+)"/)?.[1] || jsonString("publishDate");
  return {
    duration: seconds ? formatDuration(seconds) : "",
    published: published.slice(0, 10),
    description,
  };
}

function formatDuration(total) {
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

// Collapses text to one line that cannot break the surrounding markdown.
function inline(text, max = Infinity) {
  let t = String(text || "").replace(/\s+/g, " ").trim();
  if (t.length > max) t = t.slice(0, max).trimEnd() + "…";
  return t.replace(/[\\`*_\[\]<>]/g, "\\$&");
}

function linkTarget(url) {
  return url.replace(/\(/g, "%28").replace(/\)/g, "%29").replace(/ /g, "%20");
}

function timestamp(date = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())} ${p(date.getHours())}:${p(date.getMinutes())}`;
}

// entry: { url, title, fields: [[label, value]], description }
function formatEntry(entry, date) {
  const lines = [`## [${inline(entry.title || entry.url, 200)}](${linkTarget(entry.url)})`, ""];
  for (const [label, value] of entry.fields) {
    if (value) lines.push(`- **${label}:** ${inline(value, 200)}`);
  }
  lines.push(`- **Saved:** ${timestamp(date)}`);
  if (entry.description) lines.push("", `> ${inline(entry.description, 300)}`);
  return lines.join("\n") + "\n\n";
}

const IMAGE_TYPES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/svg+xml": "svg",
  "image/bmp": "bmp",
  "image/x-icon": "ico",
};

function imageName(url, mime, date = new Date()) {
  let base = "";
  if (/^https?:/.test(url)) {
    const last = new URL(url).pathname.split("/").filter(Boolean).pop() || "";
    try {
      base = decodeURIComponent(last);
    } catch {
      base = last;
    }
  }
  base = base
    .replace(/\.(jpe?g|png|gif|webp|avif|svg|bmp|ico)$/i, "")
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
    .slice(0, 60)
    .replace(/^[. ]+|[. ]+$/g, "");
  const stamp = timestamp(date).replace(" ", "_").replace(":", "");
  return `${stamp}${base ? "_" + base : ""}.${IMAGE_TYPES[mime] || "img"}`;
}

if (typeof module !== "undefined") {
  module.exports = { youtubeId, cleanUrl, youtubeDetails, formatDuration, formatEntry, imageName, IMAGE_TYPES };
}
