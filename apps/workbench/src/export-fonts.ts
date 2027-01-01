// Local licensed faces stay out of source control and load only when chosen.
const local = import.meta.glob<string>("../local-fonts/*.ttf", {
  eager: true,
  query: "?url&no-inline",
  import: "default",
});

export const exportFonts = ["IRANSansWeb", "Peyda"].flatMap((family) => {
  const urls = Object.entries(local)
    .filter(([name]) => name.startsWith("../local-fonts/" + family))
    .map(([, url]) => url);
  return urls.length ? [{ family, urls }] : [];
});
