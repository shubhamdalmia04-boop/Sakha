// Windows local ingestion plugin entrypoint: mail (Outlook COM), photos and video (folder
// scan). Each job writes into the shared memory-ingest markdown store so results become
// searchable via memory_search with zero further wiring (same seam sakha-memory and
// photos-macos already use). mail_send is gated by jarvis-policy's outbound third-party
// guard exactly like the `message` tool - a proactive send to anyone but the owner is
// draft-only until the owner marks the "mail" channel trusted (see jarvis-policy/index.ts).
import { defineToolPlugin } from "sakha/plugin-sdk/tool-plugin";
import { Type } from "typebox";
import { ingestRecentMail, sendMail } from "./src/mail.js";
import { ingestRecentPhotos } from "./src/photos.js";
import { ingestRecentVideos } from "./src/video.js";

const DEFAULT_MAIL_LIMIT = 20;
const DEFAULT_PHOTO_LIMIT = 20;
const DEFAULT_VIDEO_LIMIT = 10;

export default defineToolPlugin({
  id: "windows-ingest",
  name: "Windows Local Ingestion",
  description:
    "Ingest mail, photos, and video from local Windows sources so they're searchable via memory_search. No network access beyond local Ollama for captioning.",
  tools: (tool) => [
    tool({
      name: "ingest_mail",
      label: "Ingest Recent Mail",
      description:
        "Scan the most recent Outlook inbox messages, log any not already ingested for later search. Local-only (Outlook COM), no cloud.",
      parameters: Type.Object({
        limit: Type.Optional(
          Type.Integer({
            minimum: 1,
            maximum: 200,
            description: "How many of the most recent messages to scan. Defaults to 20.",
          }),
        ),
      }),
      execute: async ({ limit }) => ingestRecentMail(limit ?? DEFAULT_MAIL_LIMIT),
    }),
    tool({
      name: "mail_send",
      label: "Send Mail",
      description:
        "Send a new email via the local Outlook account. Sends to anyone other than the owner are draft-only until the owner marks the mail channel trusted.",
      parameters: Type.Object({
        to: Type.String({ description: "Recipient email address." }),
        subject: Type.String({ description: "Email subject line." }),
        body: Type.String({ description: "Email body text." }),
      }),
      execute: async ({ to, subject, body }) => sendMail({ to, subject, body }),
    }),
    tool({
      name: "ingest_photos",
      label: "Ingest Recent Photos",
      description:
        "Scan the most recent photos in the local Pictures folder, caption any not already ingested with a local vision model, and log them for later search. Local-only, no cloud.",
      parameters: Type.Object({
        limit: Type.Optional(
          Type.Integer({
            minimum: 1,
            maximum: 200,
            description: "How many of the most recent photos to scan. Defaults to 20.",
          }),
        ),
        dir: Type.Optional(
          Type.String({ description: "Folder to scan. Defaults to the user's Pictures folder." }),
        ),
      }),
      execute: async ({ limit, dir }) =>
        ingestRecentPhotos({ limit: limit ?? DEFAULT_PHOTO_LIMIT, dir }),
    }),
    tool({
      name: "ingest_video",
      label: "Ingest Recent Videos",
      description:
        "Scan the most recent videos in the local Videos folder, transcribe audio and caption a couple of frames for any not already ingested, and log them for later search. Local-only, no cloud.",
      parameters: Type.Object({
        limit: Type.Optional(
          Type.Integer({
            minimum: 1,
            maximum: 100,
            description: "How many of the most recent videos to scan. Defaults to 10.",
          }),
        ),
        dir: Type.Optional(
          Type.String({ description: "Folder to scan. Defaults to the user's Videos folder." }),
        ),
      }),
      execute: async ({ limit, dir }) =>
        ingestRecentVideos({ limit: limit ?? DEFAULT_VIDEO_LIMIT, dir }),
    }),
  ],
});
