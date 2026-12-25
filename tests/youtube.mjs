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
  const ids = ["abcdefghijk", "lmnopqrstuv"];
  if (endpoint === "playlists")
    return Response.json({
      items: [
        { snippet: { title: "Python playlist", channelTitle: "Teacher" } },
      ],
    });
  if (endpoint === "playlistItems")
    return Response.json({
      items: ids.map((videoId) => ({ contentDetails: { videoId } })),
    });
  if (endpoint === "videos")
    return Response.json({
      items: ids.map((id, i) => ({
        id,
        snippet: { title: "Lesson " + (i + 1), channelTitle: "Teacher" },
        status: { embeddable: true },
        contentDetails: { duration: "PT12M" },
      })),
    });
  throw Error("Unexpected YouTube request");
};
