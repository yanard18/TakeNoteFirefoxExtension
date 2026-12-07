// Runs either inside a tab (via scripting.executeScript) or on HTML parsed in the
// background. It must stay self-contained: no references to outside functions.
function extractPageMeta(doc) {
  const d = doc || document;
  const meta = (...names) => {
    for (const n of names) {
      const el = d.querySelector(`meta[property="${n}"], meta[name="${n}"], meta[itemprop="${n}"]`);
      const value = el?.getAttribute("content")?.trim();
      if (value) return value;
    }
    return "";
  };
  return {
    title: meta("og:title", "twitter:title") || d.title?.trim() || d.querySelector("h1")?.textContent.trim() || "",
    author: meta("author", "article:author", "twitter:creator"),
    site: meta("og:site_name"),
    published: (
      meta("article:published_time", "datePublished", "date") ||
      d.querySelector("time[datetime]")?.getAttribute("datetime") ||
      ""
    ).slice(0, 10),
    description: meta("og:description", "description", "twitter:description"),
    selection: doc ? "" : String(window.getSelection()).trim(),
  };
}
