// Declares extension points for agent session type augmentation.
export type SakhaAgentSessionSkillSourceAugmentation = never;

declare module "sakha/plugin-sdk/agent-sessions" {
  interface Skill {
    // Sakha relies on the source identifier returned by skill loaders.
    source: string;
  }
}
