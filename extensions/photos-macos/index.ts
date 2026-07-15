// macOS Photos ingestion plugin entrypoint. Captions recent photos with a local Ollama
// vision model and logs them into the shared memory-ingest markdown store, so they become
// searchable via memory_search - same pattern as sakha-memory's WhatsApp logging. No network
// calls anywhere in this plugin; captioning is local-only by design (see src/caption.ts).
import { defineToolPlugin } from "sakha/plugin-sdk/tool-plugin";
import { Type } from "typebox";
import { ingestRecentPhotos } from "./src/ingest.js";

const DEFAULT_LIMIT = 20;

export default defineToolPlugin({
  id: "photos-macos",
  name: "macOS Photos Ingestion",
  description:
    "Caption recent photos from the local macOS Photos library with a local vision model so they're searchable. No network access.",
  tools: (tool) => [
    tool({
      name: "ingest_photos",
      label: "Ingest Recent Photos",
      description:
        "Scan the most recent photos in the local Photos library, caption any not already ingested with a local vision model, and log them for later search. Local-only, no cloud.",
      parameters: Type.Object({
        limit: Type.Optional(
          Type.Integer({
            minimum: 1,
            maximum: 200,
            description: "How many of the most recent photos to scan. Defaults to 20.",
          }),
        ),
      }),
      execute: async ({ limit }) => ingestRecentPhotos(limit ?? DEFAULT_LIMIT),
    }),
  ],
});
