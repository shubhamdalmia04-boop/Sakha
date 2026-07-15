// Verifies video-generation tool registration through the shared generation harness.
import { describeSakhaGenerationToolRegistration } from "./sakha-tools.generation.test-support.js";

describeSakhaGenerationToolRegistration({
  suiteName: "sakha tools video generation registration",
  toolName: "video_generate",
  toolLabel: "a video-generation tool",
});
