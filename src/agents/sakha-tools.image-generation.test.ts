// Verifies image-generation tool registration through the shared generation harness.
import { describeSakhaGenerationToolRegistration } from "./sakha-tools.generation.test-support.js";

describeSakhaGenerationToolRegistration({
  suiteName: "sakha tools image generation registration",
  toolName: "image_generate",
  toolLabel: "an image-generation tool",
});
