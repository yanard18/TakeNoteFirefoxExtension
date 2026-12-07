const test = require("node:test");
const assert = require("node:assert");
const lib = require("../extension/lib.js");

test("recognises YouTube video addresses", () => {
  for (const url of [
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10s",
    "https://youtu.be/dQw4w9WgXcQ?si=abc",
    "https://m.youtube.com/shorts/dQw4w9WgXcQ",
    "https://music.youtube.com/watch?v=dQw4w9WgXcQ",
    "https://www.youtube.com/live/dQw4w9WgXcQ",
  ]) assert.equal(lib.youtubeId(url), "dQw4w9WgXcQ", url);
  for (const url of [
    "https://www.youtube.com/",
    "https://www.youtube.com/@channel",
    "https://notyoutube.com/watch?v=dQw4w9WgXcQ",
    "not a url",
  ]) assert.equal(lib.youtubeId(url), null, url);
});

test("removes tracking parameters only", () => {
  assert.equal(lib.cleanUrl("https://a.com/p?id=1&utm_source=x&fbclid=y#part"), "https://a.com/p?id=1#part");
});

test("reads video details from page HTML", () => {
  const html =
    '<meta itemprop="datePublished" content="2009-10-24T23:57:33-07:00">' +
    '{"videoDetails":{"lengthSeconds":"3725","shortDescription":"Line \\"one\\"\\nLine two"}}';
  assert.deepEqual(lib.youtubeDetails(html), {
    duration: "1:02:05",
    published: "2009-10-24",
    description: 'Line "one"\nLine two',
  });
  assert.deepEqual(lib.youtubeDetails("<html>consent</html>"), { duration: "", published: "", description: "" });
});

test("formats an entry that stays valid markdown", () => {
  const text = lib.formatEntry(
    {
      url: "https://en.wikipedia.org/wiki/A_(b)",
      title: "A [draft]\n title",
      fields: [["Site", "Wikipedia"], ["Author", ""]],
      description: "first\n# not a heading",
    },
    new Date(2026, 11, 7, 9, 5),
  );
  assert.equal(
    text,
    "## [A \\[draft\\] title](https://en.wikipedia.org/wiki/A_%28b%29)\n\n" +
      "- **Site:** Wikipedia\n- **Saved:** 2026-12-07 09:05\n\n> first # not a heading\n\n",
  );
});

test("builds safe image file names", () => {
  const date = new Date(2026, 11, 7, 9, 5);
  assert.equal(lib.imageName("https://a.com/x/cat%20photo.JPG?w=2", "image/jpeg", date), "2026-12-07_0905_cat photo.jpg");
  assert.equal(lib.imageName("https://a.com/..%2F..%2Fevil", "image/png", date), "2026-12-07_0905__.._evil.png");
  assert.equal(lib.imageName("data:image/png;base64,AAAA", "image/png", date), "2026-12-07_0905.png");
});
