// Captions a photo using local Ollama vision (llava) directly via Ollama's own HTTP API.
// Deliberately does NOT go through core's image tool / media-understanding provider
// registry (which can be pointed at OpenAI via agents.defaults.imageModel for the
// separate camera "what is this" opt-in cloud feature) - bulk ingestion of the owner's
// private photo library must stay local-only regardless of that toggle, per the
// owner's explicit requirement that only the interactive camera Q&A step may touch
// the cloud, never bulk storage/captioning.
const OLLAMA_URL = "http://127.0.0.1:11434/api/generate";
const VISION_MODEL = "llava:7b";
const PROMPT =
  "Describe this photo in one or two plain sentences. Mention any visible text, people, " +
  "places, or objects that would help someone recall or search for this photo later.";

export async function captionPhotoLocally(imageBase64: string): Promise<string> {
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
      `photos-macos: Ollama caption request failed: ${response.status} ${await response.text()}`,
    );
  }
  const body = (await response.json()) as { response?: string };
  const caption = body.response?.trim();
  if (!caption) {
    throw new Error("photos-macos: Ollama returned an empty caption");
  }
  return caption;
}
