const HOST = "takenote";

// ---- What can be saved -------------------------------------------------------
// To support a new kind of reference, add an entry above "page". The first entry
// whose match() returns true wins, and its notes go to <file>.md.
const SAVERS = [
  {
    file: "youtube",
    label: "Video",
    match: (url) => youtubeId(url) !== null,
    collect: collectYoutube,
  },
  {
    file: "pages",
    label: "Page",
    match: () => true,
    collect: collectPage,
  },
];

async function fetchOk(url, options) {
  const response = await fetch(url, { signal: AbortSignal.timeout(15000), ...options });
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  return response;
}

// YouTube changes pages without reloading, which leaves the tab's meta tags
// stale. So video data is always fetched fresh, which also works for links.
async function collectYoutube(url, tab) {
  const canonical = `https://www.youtube.com/watch?v=${youtubeId(url)}`;
  const [oembed, details] = await Promise.all([
    fetchOk(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(canonical)}`)
      .then((r) => r.json())
      .catch(() => ({})),
    fetchOk(canonical)
      .then((r) => r.text())
      .then(youtubeDetails)
      .catch(() => ({})),
  ]);
  const tabTitle = tab?.title?.replace(/^\(\d+\)\s*/, "").replace(/ - YouTube$/, "");
  const title = oembed.title || tabTitle;
  if (!title) throw new Error("Could not read the video title. Open the video and save it from there.");
  return {
    url: canonical,
    title,
    fields: [
      ["Channel", oembed.author_name],
      ["Duration", details.duration],
      ["Published", details.published],
    ],
    description: details.description,
  };
}

async function collectPage(url, tab) {
  let meta = {};
  try {
    if (tab) {
      const [injected] = await browser.scripting.executeScript({
        target: { tabId: tab.id },
        func: extractPageMeta,
      });
      meta = injected.result;
    } else {
      const response = await fetchOk(url);
      if (response.headers.get("content-type")?.includes("html")) {
        meta = extractPageMeta(new DOMParser().parseFromString(await response.text(), "text/html"));
      }
    }
  } catch (error) {
    // Some pages (PDF viewer, addons.mozilla.org) forbid scripts. Save what we have.
    console.warn("TakeNote: no metadata for", url, error);
  }
  return {
    url: cleanUrl(url),
    title: meta.title || tab?.title || url,
    fields: [
      ["Site", meta.site || new URL(url).hostname],
      ["Author", meta.author],
      ["Published", meta.published],
    ],
    // Text selected on the page is a better summary than the site's own one.
    description: meta.selection || meta.description,
  };
}

// ---- Saving ------------------------------------------------------------------

async function send(message) {
  let reply;
  try {
    reply = await browser.runtime.sendNativeMessage(HOST, message);
  } catch (error) {
    throw new Error(`Helper not reachable. Run native\\install.ps1 once. (${error.message})`);
  }
  if (!reply.ok) throw new Error(reply.error);
  return reply;
}

async function saveReference(url, tab) {
  if (!/^https?:/.test(url)) throw new Error("Only http and https addresses can be saved.");
  const saver = SAVERS.find((s) => s.match(url));
  const entry = await saver.collect(url, tab);
  const reply = await send({
    type: "note",
    file: saver.file,
    key: `](${linkTarget(entry.url)})`,
    markdown: formatEntry(entry),
  });
  return { duplicate: reply.duplicate, what: `${saver.label}: ${entry.title}` };
}

function toBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.slice(reader.result.indexOf(",") + 1));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

// blob: addresses only exist inside the page that created them.
async function readInTab(url, tab, frameId) {
  const [injected] = await browser.scripting.executeScript({
    target: { tabId: tab.id, frameIds: [frameId || 0] },
    args: [url],
    func: async (src) => {
      const blob = await (await fetch(src)).blob();
      return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.readAsDataURL(blob);
      });
    },
  });
  if (!injected.result) throw new Error("The page did not allow reading this image.");
  return injected.result;
}

async function saveImage(url, tab, frameId) {
  const source = url.startsWith("blob:") ? await readInTab(url, tab, frameId) : url;
  const blob = await (await fetchOk(source, { credentials: "include" })).blob();
  const mime = blob.type.split(";")[0];
  if (!IMAGE_TYPES[mime]) throw new Error(`Not a supported image (${mime || "unknown type"}).`);
  const reply = await send({ type: "image", name: imageName(url, mime), data: await toBase64(blob) });
  return { duplicate: reply.duplicate, what: `Image: ${reply.name}` };
}

// ---- Feedback ----------------------------------------------------------------

async function badge(text, color, tabId) {
  await browser.action.setBadgeBackgroundColor({ color, tabId });
  await browser.action.setBadgeText({ text, tabId });
  if (text !== "…") {
    setTimeout(() => browser.action.setBadgeText({ text: "", tabId }).catch(() => {}), 2500);
  }
}

function notify(title, message) {
  browser.notifications.create({ type: "basic", iconUrl: "icon.svg", title, message });
}

// Saves run one at a time so two quick saves cannot both pass the duplicate check.
let queue = Promise.resolve();

function run(task, tab) {
  badge("…", "#666666", tab?.id).catch(() => {});
  queue = queue.then(async () => {
    try {
      const { duplicate, what } = await task();
      await badge(duplicate ? "=" : "✓", duplicate ? "#8a6d00" : "#1a7f37", tab?.id);
      notify(duplicate ? "Already saved" : "Saved", what);
    } catch (error) {
      console.error("TakeNote:", error);
      await badge("✗", "#c62828", tab?.id).catch(() => {});
      notify("Not saved", error.message);
    }
  });
}

// ---- Triggers ----------------------------------------------------------------

// Toolbar button and Alt+Shift+S.
browser.action.onClicked.addListener((tab) => run(() => saveReference(tab.url, tab), tab));

const MENUS = [
  { id: "page", title: "&Save page to TakeNote", contexts: ["page", "selection", "tab"] },
  { id: "link", title: "Save &link to TakeNote", contexts: ["link"] },
  { id: "image", title: "Save &image to TakeNote", contexts: ["image"] },
  { id: "settings", title: "Change save &folder…", contexts: ["action"] },
];

browser.runtime.onInstalled.addListener(async () => {
  await browser.menus.removeAll();
  for (const menu of MENUS) browser.menus.create(menu);
});

browser.menus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "settings") browser.runtime.openOptionsPage();
  else if (info.menuItemId === "image") run(() => saveImage(info.srcUrl, tab, info.frameId), tab);
  else if (info.menuItemId === "link") run(() => saveReference(info.linkUrl), tab);
  else run(() => saveReference(tab.url, tab), tab);
});
