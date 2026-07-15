// Control UI tests cover skills behavior.
import { describe, expect, it, vi } from "vitest";
import {
  installFromSakhaHub,
  installSkill,
  loadSkills,
  loadSkillCard,
  loadSakhaHubDetail,
  reconcileSkillsAgentId,
  saveSkillApiKey,
  searchSakhaHub,
  setSakhaHubSearchQuery,
  setSkillsAgentId,
  updateSkillEnabled,
  type SkillsState,
} from "./skills.ts";

type TestRequest = (method: string, payload?: unknown) => Promise<unknown>;

function createState(): { state: SkillsState; request: ReturnType<typeof vi.fn<TestRequest>> } {
  const request = vi.fn<TestRequest>();
  const state: SkillsState = {
    client: {
      request,
    } as unknown as SkillsState["client"],
    connected: true,
    skillsAgentId: null,
    skillsAgentRevision: 0,
    skillsLoading: false,
    skillsReport: null,
    skillsError: null,
    skillsBusyKey: null,
    skillEdits: {},
    skillMessages: {},
    skillsDetailKey: null,
    skillsDetailTab: "overview",
    sakhahubSearchQuery: "github",
    sakhahubSearchResults: [
      {
        score: 0.9,
        slug: "github",
        displayName: "GitHub",
        summary: "Previous result",
        version: "1.0.0",
      },
    ],
    sakhahubSearchLoading: false,
    sakhahubSearchError: "old error",
    sakhahubDetail: null,
    sakhahubDetailSlug: null,
    sakhahubDetailLoading: false,
    sakhahubDetailError: null,
    sakhahubInstallSlug: null,
    sakhahubInstallMessage: null,
    sakhahubVerdicts: {},
    sakhahubVerdictsLoading: false,
    sakhahubVerdictsError: null,
    skillCardContents: {},
    skillCardContentKeys: {},
    skillCardLoadingKey: null,
    skillCardErrors: {},
  };
  return { state, request };
}

function createDeferredRequestQueue(request: ReturnType<typeof vi.fn<TestRequest>>) {
  const resolvers: Array<(value: unknown) => void> = [];
  request.mockImplementation(
    () =>
      new Promise((resolve) => {
        resolvers.push(resolve);
      }),
  );
  return {
    resolveNext(value: unknown) {
      resolvers.shift()?.(value);
    },
  };
}

function mockSkillMutationRequests(
  request: ReturnType<typeof vi.fn<TestRequest>>,
  installMessage?: string,
) {
  request.mockImplementation(async (method: string) => {
    if (method === "skills.install" && installMessage) {
      return { message: installMessage };
    }
    return {};
  });
}

describe("loadSkills", () => {
  it("does not request SakhaHub verdicts when no installed skills are linked", async () => {
    const { state, request } = createState();
    request.mockResolvedValueOnce({
      workspaceDir: "/tmp/workspace",
      managedSkillsDir: "/tmp/skills",
      skills: [{ name: "Local", skillKey: "local", source: "workspace" }],
    });

    await loadSkills(state);

    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith("skills.status", {});
    expect(state.sakhahubVerdicts).toEqual({});
    expect(state.sakhahubVerdictsError).toBeNull();
  });

  it("requests one bulk SakhaHub verdict batch for linked installed skills", async () => {
    const { state, request } = createState();
    request.mockImplementation(async (method: string) => {
      if (method === "skills.status") {
        return {
          workspaceDir: "/tmp/workspace",
          managedSkillsDir: "/tmp/skills",
          skills: [
            {
              name: "AgentReceipt",
              skillKey: "agentreceipt",
              source: "workspace",
              sakhahub: {
                status: "linked",
                valid: true,
                registry: "https://sakhahub.ai",
                slug: "agentreceipt",
                installedVersion: "1.2.3",
                installedAt: 123,
              },
            },
            { name: "Local", skillKey: "local", source: "workspace" },
          ],
        };
      }
      if (method === "skills.securityVerdicts") {
        return {
          schema: "sakha.skills.security-verdicts.v1",
          items: [
            {
              registry: "https://sakhahub.ai",
              ok: true,
              decision: "pass",
              reasons: [],
              requestedSlug: "agentreceipt",
              requestedVersion: "1.2.3",
              slug: "agentreceipt",
              version: "1.2.3",
              securityStatus: "clean",
              securityPassed: true,
            },
          ],
        };
      }
      return {};
    });

    await loadSkills(state);

    expect(request).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenNthCalledWith(1, "skills.status", {});
    expect(request).toHaveBeenNthCalledWith(2, "skills.securityVerdicts", {});
    expect(state.sakhahubVerdicts).toEqual({
      "https://sakhahub.ai\u0000agentreceipt\u00001.2.3": expect.objectContaining({
        ok: true,
        decision: "pass",
        securityStatus: "clean",
        securityPassed: true,
      }),
    });
    expect(state.sakhahubVerdictsLoading).toBe(false);
    expect(state.sakhahubVerdictsError).toBeNull();
  });

  it("loads selected agent skills and verdicts with the agent id", async () => {
    const { state, request } = createState();
    state.skillsAgentId = "research";
    request.mockImplementation(async (method: string) => {
      if (method === "skills.status") {
        return {
          workspaceDir: "/tmp/research",
          managedSkillsDir: "/tmp/skills",
          skills: [
            {
              name: "AgentReceipt",
              skillKey: "agentreceipt",
              source: "workspace",
              sakhahub: {
                status: "linked",
                valid: true,
                registry: "https://sakhahub.ai",
                slug: "agentreceipt",
                installedVersion: "1.2.3",
                installedAt: 123,
              },
            },
          ],
        };
      }
      if (method === "skills.securityVerdicts") {
        return {
          schema: "sakha.skills.security-verdicts.v1",
          items: [],
        };
      }
      return {};
    });

    await loadSkills(state);

    expect(request).toHaveBeenNthCalledWith(1, "skills.status", { agentId: "research" });
    expect(request).toHaveBeenNthCalledWith(2, "skills.securityVerdicts", {
      agentId: "research",
    });
    expect(state.skillsReport?.workspaceDir).toBe("/tmp/research");
  });

  it("ignores stale skill reports after switching agents mid-request", async () => {
    const { state, request } = createState();
    const pendingRequests: Array<{
      method: string;
      payload: unknown;
      resolve: (value: unknown) => void;
    }> = [];
    request.mockImplementation(
      (method, payload) =>
        new Promise((resolve) => {
          pendingRequests.push({ method, payload, resolve });
        }),
    );

    state.skillsAgentId = "alpha";
    state.skillEdits = { shared: "stale-secret" };
    const firstLoad = loadSkills(state);
    await Promise.resolve();

    setSkillsAgentId(state, "beta");
    expect(state.skillEdits).toEqual({});
    const secondLoad = loadSkills(state);
    await Promise.resolve();

    expect(pendingRequests.map(({ method, payload }) => [method, payload])).toEqual([
      ["skills.status", { agentId: "alpha" }],
      ["skills.status", { agentId: "beta" }],
    ]);

    pendingRequests[1].resolve({
      workspaceDir: "/tmp/beta",
      managedSkillsDir: "/tmp/skills",
      skills: [{ name: "Beta", skillKey: "beta", source: "workspace" }],
    });
    await secondLoad;

    pendingRequests[0].resolve({
      workspaceDir: "/tmp/alpha",
      managedSkillsDir: "/tmp/skills",
      skills: [{ name: "Alpha", skillKey: "alpha", source: "workspace" }],
    });
    await firstLoad;

    expect(state.skillsAgentId).toBe("beta");
    expect(state.skillsReport?.workspaceDir).toBe("/tmp/beta");
    expect(state.skillsReport?.skills.map((skill) => skill.name)).toEqual(["Beta"]);
    expect(state.skillsLoading).toBe(false);
  });

  it("ignores stale skill reports after switching away and back to the same agent", async () => {
    const { state, request } = createState();
    const queue = createDeferredRequestQueue(request);
    state.skillsAgentId = "alpha";

    const firstLoad = loadSkills(state);
    await Promise.resolve();
    setSkillsAgentId(state, "beta");
    setSkillsAgentId(state, "alpha");
    const secondLoad = loadSkills(state);
    await Promise.resolve();

    queue.resolveNext({
      workspaceDir: "/tmp/stale-alpha",
      managedSkillsDir: "/tmp/skills",
      skills: [{ name: "Stale Alpha", skillKey: "stale-alpha", source: "workspace" }],
    });
    await firstLoad;

    expect(state.skillsReport).toBeNull();
    expect(state.skillsLoading).toBe(true);

    queue.resolveNext({
      workspaceDir: "/tmp/current-alpha",
      managedSkillsDir: "/tmp/skills",
      skills: [{ name: "Current Alpha", skillKey: "current-alpha", source: "workspace" }],
    });
    await secondLoad;

    expect(state.skillsReport?.workspaceDir).toBe("/tmp/current-alpha");
    expect(state.skillsReport?.skills.map((skill) => skill.name)).toEqual(["Current Alpha"]);
    expect(state.skillsLoading).toBe(false);
  });

  it("does not keep skills loading while the optional verdict refresh is pending", async () => {
    const { state, request } = createState();
    let resolveVerdicts: (value: unknown) => void = () => {
      throw new Error("expected verdict request to be pending");
    };
    request.mockImplementation((method: string) => {
      if (method === "skills.status") {
        return Promise.resolve({
          workspaceDir: "/tmp/workspace",
          managedSkillsDir: "/tmp/skills",
          skills: [
            {
              name: "AgentReceipt",
              skillKey: "agentreceipt",
              source: "workspace",
              sakhahub: {
                status: "linked",
                valid: true,
                registry: "https://sakhahub.ai",
                slug: "agentreceipt",
                installedVersion: "1.2.3",
                installedAt: 123,
              },
            },
          ],
        });
      }
      if (method === "skills.securityVerdicts") {
        return new Promise((resolve) => {
          resolveVerdicts = resolve;
        });
      }
      return Promise.resolve({});
    });

    await loadSkills(state);

    expect(state.skillsLoading).toBe(false);
    expect(state.sakhahubVerdictsLoading).toBe(true);

    resolveVerdicts({ schema: "sakha.skills.security-verdicts.v1", items: [] });
    await Promise.resolve();
    await Promise.resolve();

    expect(state.sakhahubVerdictsLoading).toBe(false);
  });

  it("drops cached Skill Card content when refreshed card metadata changes", async () => {
    const { state, request } = createState();
    state.skillCardContents = { agentreceipt: "old card" };
    state.skillCardContentKeys = {
      agentreceipt: "/tmp/workspace/skills/agentreceipt/skill-card.md\u000034\u00001.2.3",
    };
    request.mockResolvedValueOnce({
      workspaceDir: "/tmp/workspace",
      managedSkillsDir: "/tmp/skills",
      skills: [
        {
          name: "AgentReceipt",
          description: "Trust card fixture",
          skillKey: "agentreceipt",
          source: "workspace",
          sakhahub: {
            status: "linked",
            valid: true,
            registry: "https://sakhahub.ai",
            slug: "agentreceipt",
            installedVersion: "1.2.4",
            installedAt: 456,
          },
          skillCard: {
            present: true,
            path: "/tmp/workspace/skills/agentreceipt/skill-card.md",
            sizeBytes: 34,
          },
        },
      ],
    });

    await loadSkills(state);

    expect(state.skillCardContents.agentreceipt).toBeUndefined();
    expect(state.skillCardContentKeys.agentreceipt).toBeUndefined();
  });
});

describe("loadSkillCard", () => {
  it("loads local Skill Card content on demand", async () => {
    const { state, request } = createState();
    state.skillsAgentId = "research";
    request.mockResolvedValueOnce({
      schema: "sakha.skills.skill-card.v1",
      skillKey: "agentreceipt",
      path: "/tmp/workspace/skills/agentreceipt/skill-card.md",
      sizeBytes: 34,
      content: "# AgentReceipt\n\nLocal trust card.\n",
    });
    state.skillsReport = {
      workspaceDir: "/tmp/workspace",
      managedSkillsDir: "/tmp/skills",
      skills: [
        {
          name: "AgentReceipt",
          description: "Trust card fixture",
          skillKey: "agentreceipt",
          source: "workspace",
          filePath: "/tmp/workspace/skills/agentreceipt/SKILL.md",
          baseDir: "/tmp/workspace/skills/agentreceipt",
          always: false,
          disabled: false,
          blockedByAllowlist: false,
          eligible: true,
          requirements: { bins: [], env: [], config: [], os: [] },
          missing: { bins: [], env: [], config: [], os: [] },
          configChecks: [],
          install: [],
          skillCard: {
            present: true,
            path: "/tmp/workspace/skills/agentreceipt/skill-card.md",
            sizeBytes: 34,
          },
        },
      ],
    };

    await loadSkillCard(state, "agentreceipt");

    expect(request).toHaveBeenCalledWith("skills.skillCard", {
      agentId: "research",
      skillKey: "agentreceipt",
    });
    expect(state.skillCardContents.agentreceipt).toBe("# AgentReceipt\n\nLocal trust card.\n");
    expect(state.skillCardContentKeys.agentreceipt).toBe(
      "/tmp/workspace/skills/agentreceipt/skill-card.md\u000034\u0000",
    );
    expect(state.skillCardLoadingKey).toBeNull();
    expect(state.skillCardErrors).toEqual({});
  });

  it("does not cache stale Skill Card content after local metadata changes mid-request", async () => {
    const { state, request } = createState();
    let resolveCard: (value: unknown) => void = () => {
      throw new Error("expected card request to be pending");
    };
    request.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveCard = resolve;
        }),
    );
    state.skillsReport = {
      workspaceDir: "/tmp/workspace",
      managedSkillsDir: "/tmp/skills",
      skills: [
        {
          name: "AgentReceipt",
          description: "Trust card fixture",
          skillKey: "agentreceipt",
          source: "workspace",
          filePath: "/tmp/workspace/skills/agentreceipt/SKILL.md",
          baseDir: "/tmp/workspace/skills/agentreceipt",
          always: false,
          disabled: false,
          blockedByAllowlist: false,
          eligible: true,
          requirements: { bins: [], env: [], config: [], os: [] },
          missing: { bins: [], env: [], config: [], os: [] },
          configChecks: [],
          install: [],
          sakhahub: {
            status: "linked",
            valid: true,
            registry: "https://sakhahub.ai",
            slug: "agentreceipt",
            installedVersion: "1.2.3",
            installedAt: 123,
          },
          skillCard: {
            present: true,
            path: "/tmp/workspace/skills/agentreceipt/skill-card.md",
            sizeBytes: 34,
          },
        },
      ],
    };

    const pending = loadSkillCard(state, "agentreceipt");
    state.skillsReport = {
      ...state.skillsReport,
      skills: [
        {
          ...state.skillsReport.skills[0],
          sakhahub: {
            status: "linked",
            valid: true,
            registry: "https://sakhahub.ai",
            slug: "agentreceipt",
            installedVersion: "1.2.4",
            installedAt: 456,
          },
        },
      ],
    };
    resolveCard({
      schema: "sakha.skills.skill-card.v1",
      skillKey: "agentreceipt",
      path: "/tmp/workspace/skills/agentreceipt/skill-card.md",
      sizeBytes: 34,
      content: "old card",
    });
    await pending;

    expect(state.skillCardContents.agentreceipt).toBeUndefined();
    expect(state.skillCardContentKeys.agentreceipt).toBeUndefined();
  });
});

describe("searchSakhaHub", () => {
  it("clears stale query state immediately when the input changes", () => {
    const { state } = createState();

    state.sakhahubSearchLoading = true;
    state.sakhahubInstallMessage = { kind: "success", text: "Installed github" };

    setSakhaHubSearchQuery(state, "github app");

    expect(state.sakhahubSearchQuery).toBe("github app");
    expect(state.sakhahubSearchResults).toBeNull();
    expect(state.sakhahubSearchError).toBeNull();
    expect(state.sakhahubSearchLoading).toBe(false);
    expect(state.sakhahubInstallMessage).toBeNull();
  });

  it("clears stale results as soon as a new search starts", async () => {
    const { state, request } = createState();
    type SearchResponse = { results: SkillsState["sakhahubSearchResults"] };
    let resolveRequest: (value: SearchResponse) => void = () => {
      throw new Error("expected search request promise to be pending");
    };
    request.mockImplementation(
      () =>
        new Promise<SearchResponse>((resolve) => {
          resolveRequest = resolve;
        }),
    );

    const pending = searchSakhaHub(state, "github");

    expect(state.sakhahubSearchResults).toBeNull();
    expect(state.sakhahubSearchLoading).toBe(true);
    expect(state.sakhahubSearchError).toBeNull();

    resolveRequest({
      results: [
        {
          score: 0.95,
          slug: "github-new",
          displayName: "GitHub New",
          summary: "Fresh result",
          version: "2.0.0",
        },
      ],
    });
    await pending;

    expect(state.sakhahubSearchResults).toEqual([
      {
        score: 0.95,
        slug: "github-new",
        displayName: "GitHub New",
        summary: "Fresh result",
        version: "2.0.0",
      },
    ]);
    expect(state.sakhahubSearchLoading).toBe(false);
  });

  it("clears stale results when the query is emptied", async () => {
    const { state, request } = createState();

    await searchSakhaHub(state, "   ");

    expect(request).not.toHaveBeenCalled();
    expect(state.sakhahubSearchResults).toBeNull();
    expect(state.sakhahubSearchError).toBeNull();
    expect(state.sakhahubSearchLoading).toBe(false);
  });

  it("ignores stale search responses after query changes", async () => {
    const { state, request } = createState();
    const queue = createDeferredRequestQueue(request);

    const pending = searchSakhaHub(state, "github");
    setSakhaHubSearchQuery(state, "gitlab");
    queue.resolveNext({
      results: [{ score: 1, slug: "github", displayName: "GitHub" }],
    });
    await pending;

    expect(state.sakhahubSearchQuery).toBe("gitlab");
    expect(state.sakhahubSearchResults).toBeNull();
    expect(state.sakhahubSearchError).toBeNull();
    expect(state.sakhahubSearchLoading).toBe(false);
  });
});

describe("loadSakhaHubDetail", () => {
  it("ignores stale detail responses after slug changes", async () => {
    const { state, request } = createState();
    const queue = createDeferredRequestQueue(request);

    const firstPending = loadSakhaHubDetail(state, "github");
    const secondPending = loadSakhaHubDetail(state, "gitlab");

    queue.resolveNext({
      skill: { slug: "github", displayName: "GitHub", createdAt: 1, updatedAt: 2 },
    });
    await firstPending;

    queue.resolveNext({
      skill: { slug: "gitlab", displayName: "GitLab", createdAt: 3, updatedAt: 4 },
    });
    await secondPending;

    expect(state.sakhahubDetailLoading).toBe(false);
    expect(state.sakhahubDetail?.skill?.slug).toBe("gitlab");
  });
});

describe("skill mutations", () => {
  it.each([
    {
      name: "updates skill enablement and records a success message",
      run: (state: SkillsState) => updateSkillEnabled(state, "github", true),
      expectedRequest: ["skills.update", { skillKey: "github", enabled: true }],
      expectedMessage: "Skill enabled",
    },
    {
      name: "saves API keys and reports success",
      run: async (state: SkillsState) => {
        state.skillEdits.github = "sk-test";
        await saveSkillApiKey(state, "github");
      },
      expectedRequest: ["skills.update", { skillKey: "github", apiKey: "sk-test" }],
      expectedMessage: "API key saved — stored in sakha.json (skills.entries.github)",
    },
    {
      name: "installs skills and uses server success messages",
      run: (state: SkillsState) => installSkill(state, "github", "GitHub", "install-123", true),
      expectedRequest: [
        "skills.install",
        {
          name: "GitHub",
          installId: "install-123",
          dangerouslyForceUnsafeInstall: true,
          timeoutMs: 120000,
        },
      ],
      expectedMessage: "Installed from registry",
      installMessage: "Installed from registry",
    },
  ])("$name", async ({ run, expectedRequest, expectedMessage, installMessage }) => {
    const { state, request } = createState();
    mockSkillMutationRequests(request, installMessage);

    await run(state);

    const [method, params] = expectedRequest;
    expect(request).toHaveBeenCalledWith(method, params);
    expect(state.skillMessages.github).toEqual({ kind: "success", message: expectedMessage });
    expect(state.skillsBusyKey).toBeNull();
    expect(state.skillsError).toBeNull();
  });

  it("records errors from failed mutations", async () => {
    const { state, request } = createState();
    request.mockRejectedValue(new Error("skills update failed"));

    await updateSkillEnabled(state, "github", false);

    expect(state.skillsError).toBe("skills update failed");
    expect(state.skillMessages.github).toEqual({
      kind: "error",
      message: "skills update failed",
    });
    expect(state.skillsBusyKey).toBeNull();
  });

  it("refreshes the current agent after a stale global config mutation succeeds", async () => {
    const { state, request } = createState();
    const pendingRequests: Array<{
      method: string;
      payload: unknown;
      resolve: (value: unknown) => void;
    }> = [];
    request.mockImplementation(
      (method, payload) =>
        new Promise((resolve) => {
          pendingRequests.push({ method, payload, resolve });
        }),
    );
    state.skillsAgentId = "alpha";

    const mutation = updateSkillEnabled(state, "github", true);
    await Promise.resolve();
    setSkillsAgentId(state, "beta");
    const betaLoad = loadSkills(state);
    await Promise.resolve();
    pendingRequests[1].resolve({
      workspaceDir: "/tmp/beta-before-update",
      managedSkillsDir: "/tmp/skills",
      skills: [],
    });
    await betaLoad;

    pendingRequests[0].resolve({});
    await vi.waitFor(() => {
      expect(pendingRequests).toHaveLength(3);
    });
    pendingRequests[2].resolve({
      workspaceDir: "/tmp/beta-after-update",
      managedSkillsDir: "/tmp/skills",
      skills: [],
    });
    await mutation;

    expect(pendingRequests.map(({ method, payload }) => [method, payload])).toEqual([
      ["skills.update", { skillKey: "github", enabled: true }],
      ["skills.status", { agentId: "beta" }],
      ["skills.status", { agentId: "beta" }],
    ]);
    expect(state.skillsReport?.workspaceDir).toBe("/tmp/beta-after-update");
    expect(state.skillMessages).toEqual({});
  });

  it("routes selected agent installs through the selected workspace", async () => {
    const { state, request } = createState();
    state.skillsAgentId = "research";
    mockSkillMutationRequests(request, "Installed from registry");

    await installSkill(state, "github", "GitHub", "install-123", true);

    expect(request).toHaveBeenCalledWith("skills.install", {
      agentId: "research",
      name: "GitHub",
      installId: "install-123",
      dangerouslyForceUnsafeInstall: true,
      timeoutMs: 120000,
    });
  });

  it("routes selected agent SakhaHub installs through the selected workspace", async () => {
    const { state, request } = createState();
    state.skillsAgentId = "research";
    request.mockResolvedValue({});

    await installFromSakhaHub(state, "github");

    expect(request).toHaveBeenCalledWith("skills.install", {
      agentId: "research",
      source: "sakhahub",
      slug: "github",
    });
    expect(state.sakhahubInstallMessage).toEqual({
      kind: "success",
      text: "Installed github",
    });
  });

  it("shows SakhaHub trust warnings returned by successful skill installs", async () => {
    const { state, request } = createState();
    request.mockImplementation(async (method: string) => {
      if (method === "skills.install") {
        return {
          message: "Installed github@1.2.3",
          warning: "REVIEW RECOMMENDED - SakhaHub has not completed a fresh clean check",
        };
      }
      return {};
    });

    await installFromSakhaHub(state, "github");

    expect(state.sakhahubInstallMessage).toEqual({
      kind: "success",
      text:
        "Installed github@1.2.3\n\n" +
        "REVIEW RECOMMENDED - SakhaHub has not completed a fresh clean check",
    });
  });

  it("shows SakhaHub trust warnings from failed skill install error details", async () => {
    const { state, request } = createState();
    const error = new Error("SakhaHub blocked this release; install was not started.") as Error & {
      details?: unknown;
    };
    error.details = {
      warning: "BLOCKED - SakhaHub flagged this release as malicious",
    };
    request.mockRejectedValue(error);

    await installFromSakhaHub(state, "github");

    expect(state.sakhahubInstallMessage).toEqual({
      kind: "error",
      text:
        "SakhaHub blocked this release; install was not started.\n\n" +
        "BLOCKED - SakhaHub flagged this release as malicious",
    });
  });

  it("allows retrying acknowledgement-required SakhaHub skill installs", async () => {
    const { state, request } = createState();
    const error = new Error("SakhaHub requires acknowledgement before installing.") as Error & {
      details?: unknown;
    };
    error.details = {
      sakhahubTrustCode: "sakhahub_risk_acknowledgement_required",
      version: "1.2.3",
      warning: "REVIEW REQUIRED - SakhaHub found suspicious behavior.",
    };
    request.mockImplementation(async (method: string) => {
      if (method === "skills.install" && request.mock.calls.length === 1) {
        throw error;
      }
      if (method === "skills.install") {
        return { message: "Installed github@1.2.3" };
      }
      return {
        workspaceDir: "/tmp/workspace",
        managedSkillsDir: "/tmp/skills",
        skills: [],
      };
    });

    await installFromSakhaHub(state, "github");

    expect(state.sakhahubInstallMessage).toEqual({
      kind: "error",
      text:
        "Review the SakhaHub warning before installing this skill.\n\n" +
        "REVIEW REQUIRED - SakhaHub found suspicious behavior.",
      acknowledgeSlug: "github",
      acknowledgeVersion: "1.2.3",
      acknowledgeLabel: "Acknowledge risk and install",
    });

    await installFromSakhaHub(
      state,
      "github",
      true,
      state.sakhahubInstallMessage!.acknowledgeVersion,
    );

    expect(request).toHaveBeenNthCalledWith(2, "skills.install", {
      source: "sakhahub",
      slug: "github",
      version: "1.2.3",
      acknowledgeSakhaHubRisk: true,
    });
    expect(state.sakhahubInstallMessage).toEqual({
      kind: "success",
      text: "Installed github@1.2.3",
    });
  });

  it.each([
    {
      name: "legacy install",
      run: (state: SkillsState) => installSkill(state, "github", "GitHub", "install-123"),
      expectedRequest: {
        agentId: "alpha",
        name: "GitHub",
        installId: "install-123",
        dangerouslyForceUnsafeInstall: false,
        timeoutMs: 120000,
      },
    },
    {
      name: "SakhaHub install",
      run: (state: SkillsState) => installFromSakhaHub(state, "github"),
      expectedRequest: {
        agentId: "alpha",
        source: "sakhahub",
        slug: "github",
      },
    },
  ])("ignores $name completion after switching agents", async ({ run, expectedRequest }) => {
    const { state, request } = createState();
    const queue = createDeferredRequestQueue(request);
    state.skillsAgentId = "alpha";

    const pending = run(state);
    await Promise.resolve();
    setSkillsAgentId(state, "beta");
    queue.resolveNext({ message: "Installed" });
    await pending;

    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith("skills.install", expectedRequest);
    expect(state.skillsAgentId).toBe("beta");
    expect(state.skillsReport).toBeNull();
    expect(state.skillMessages).toEqual({});
    expect(state.sakhahubInstallMessage).toBeNull();
    expect(state.skillsBusyKey).toBeNull();
    expect(state.sakhahubInstallSlug).toBeNull();
  });
});

describe("reconcileSkillsAgentId", () => {
  it("resets a deleted selected agent to the current default scope", () => {
    const { state } = createState();
    state.skillsAgentId = "deleted";
    state.skillsReport = {
      workspaceDir: "/tmp/deleted",
      managedSkillsDir: "/tmp/skills",
      skills: [],
    };
    state.sakhahubInstallSlug = "calendar";

    reconcileSkillsAgentId(state, {
      defaultId: "main",
      mainKey: "main",
      scope: "project",
      agents: [{ id: "main" }],
    });

    expect(state.skillsAgentId).toBeNull();
    expect(state.skillsAgentRevision).toBe(1);
    expect(state.skillsReport).toBeNull();
    expect(state.sakhahubInstallSlug).toBeNull();
  });
});
