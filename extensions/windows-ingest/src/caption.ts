// Captions an image using local Ollama vision (llava) directly via Ollama's own HTTP API.
// Copied from extensions/photos-macos/src/caption.ts (not cross-imported - the extensions
// boundary rule forbids reaching into another plugin's src/**) - same model/prompt so photo
// captions read identically regardless of which OS ingested them. Deliberately does NOT go
// through core's image tool / media-understanding provider registry (which can be pointed at
// a cloud model via agents.defaults.imageModel for the separate interactive camera Q&A
// feature) - bulk ingestion of the owner's private photo/video library must stay local-only
// regardless of that toggle.
const OLLAMA_URL = "http://127.0.0.1:11434/api/generate";
const VISION_MODEL = "llava:7b";
const PROMPT =
  "Describe this photo in one or two plain sentences. Mention any visible text, people, " +
  "places, or objects that would help someone recall or search for this photo later.";

export async function captionImageLocally(imageBase64: string): Promise<string> {
  const response = await fetch(OLLAMA_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: VISION_MODEL,
      prompt: PROMPT,
      images: [imageBase64],
      stream: false,
    }),
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok) {
    throw new Error(
      `windows-ingest: Ollama caption request failed: ${response.status} ${await response.text()}`,
    );
  }
  const body = (await response.json()) as { response?: string };
  const caption = body.response?.trim();
  if (!caption) {
    throw new Error("windows-ingest: Ollama returned an empty caption");
  }
  return caption;
}
