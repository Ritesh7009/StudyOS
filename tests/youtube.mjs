// Only replace the outbound YouTube web service. The authenticated Express adapter still runs.
if (
  process.env.CURRIO_TEST !== "1" ||
  process.env.GCLOUD_PROJECT !== "demo-currio"
)
  throw Error("Emulator only");
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  if (!String(url).startsWith("https://www.googleapis.com/youtube/v3/"))
    return realFetch(url, options);
  const endpoint = new URL(url).pathname.split("/").pop();
  const params = new URL(url).searchParams;
  const large = params.get("playlistId") === "PLcurrioLarge01";
  const ids =
    endpoint === "videos"
      ? (params.get("id") || "").split(",")
      : large
        ? Array.from(
            { length: 120 },
            (_, i) => "currio" + String(i).padStart(5, "0"),
          )
        : params.get("playlistId") === "PLplayerDemo01"
          ? ["M7lc1UVf-VE"]
          : ["abcdefghijk", "lmnopqrstuv"];
  const offset = Number(params.get("pageToken") || 0);
  if (endpoint === "playlists")
    return Response.json({
      items: [
        {
          snippet: {
            title: "Python playlist",
            channelTitle: "Teacher",
            thumbnails: {
              high: { url: "https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg" },
            },
          },
        },
      ],
    });
  if (endpoint === "playlistItems")
    return Response.json({
      nextPageToken: offset + 50 < ids.length ? String(offset + 50) : undefined,
      items: ids
        .slice(offset, offset + 50)
        .map((videoId) => ({ contentDetails: { videoId } })),
    });
  if (endpoint === "videos")
    return Response.json({
      items: ids.map((id, i) => ({
        id,
        snippet: {
          title: id.startsWith("currio")
            ? "Data structures and algorithm complexity for practical Python applications, lecture " +
              Number(id.slice(6))
            : "Lesson " + (i + 1),
          channelTitle: "Teacher",
        },
        status: { embeddable: true },
        contentDetails: { duration: "PT12M" },
      })),
    });
  throw Error("Unexpected YouTube request");
};
