// Action reparse tests cover Commander action reparsing for nested CLI commands.
import { Command } from "commander";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { reparseProgramFromActionArgs } from "./action-reparse.js";

const buildParseArgvMock = vi.hoisted(() => vi.fn());
const resolveActionArgsMock = vi.hoisted(() => vi.fn());
const resolveCommandOptionArgsMock = vi.hoisted(() => vi.fn());

vi.mock("../argv.js", () => ({
  buildParseArgv: buildParseArgvMock,
}));

vi.mock("./helpers.js", () => ({
  resolveActionArgs: resolveActionArgsMock,
  resolveCommandOptionArgs: resolveCommandOptionArgsMock,
}));

function setRawArgs(command: Command, rawArgs: string[]): void {
  (command as Command & { rawArgs: string[] }).rawArgs = rawArgs;
}

function deleteRawArgs(command: Command): void {
  delete (command as Command & { rawArgs?: string[] }).rawArgs;
}

describe("reparseProgramFromActionArgs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    buildParseArgvMock.mockReturnValue(["node", "sakha", "status"]);
    resolveActionArgsMock.mockReturnValue([]);
    resolveCommandOptionArgsMock.mockReturnValue([]);
  });

  it("uses action command name + args as fallback argv", async () => {
    const program = new Command().name("sakha");
    setRawArgs(program, ["node", "sakha", "status", "--json"]);
    const parseAsync = vi.spyOn(program, "parseAsync").mockResolvedValue(program);
    const actionCommand = {
      name: () => "status",
      parent: program,
    } as unknown as Command;
    resolveActionArgsMock.mockReturnValue(["--json"]);

    await reparseProgramFromActionArgs(program, [actionCommand]);

    expect(buildParseArgvMock).toHaveBeenCalledWith({
      programName: "sakha",
      rawArgs: ["node", "sakha", "status", "--json"],
      fallbackArgv: ["status", "--json"],
    });
    expect(parseAsync).toHaveBeenCalledWith(["node", "sakha", "status"]);
  });

  it("falls back to action args without command name when action has no name", async () => {
    const program = new Command().name("sakha");
    setRawArgs(program, ["node", "sakha"]);
    const parseAsync = vi.spyOn(program, "parseAsync").mockResolvedValue(program);
    const actionCommand = {
      name: () => "",
      parent: program,
    } as unknown as Command;
    resolveActionArgsMock.mockReturnValue(["--json"]);

    await reparseProgramFromActionArgs(program, [actionCommand]);

    expect(buildParseArgvMock).toHaveBeenCalledWith({
      programName: "sakha",
      rawArgs: ["node", "sakha"],
      fallbackArgv: ["--json"],
    });
    expect(parseAsync).toHaveBeenCalledWith(["node", "sakha", "status"]);
  });

  it("preserves explicit parent command options in fallback argv", async () => {
    const program = new Command().name("browser");
    const parseAsync = vi.spyOn(program, "parseAsync").mockResolvedValue(program);
    const actionCommand = {
      name: () => "open",
      parent: program,
    } as unknown as Command;
    resolveActionArgsMock.mockReturnValue(["about:blank"]);
    resolveCommandOptionArgsMock.mockReturnValue(["--json"]);

    await reparseProgramFromActionArgs(program, [actionCommand]);

    expect(resolveCommandOptionArgsMock).toHaveBeenCalledWith(program);
    expect(buildParseArgvMock).toHaveBeenCalledWith({
      programName: "browser",
      rawArgs: [],
      fallbackArgv: ["--json", "open", "about:blank"],
    });
    expect(parseAsync).toHaveBeenCalledWith(["node", "sakha", "status"]);
  });

  it("uses root raw args and reparses the root for nested lazy commands", async () => {
    const root = new Command().name("sakha");
    setRawArgs(root, ["node", "sakha", "workspaces", "audit", "export", "--since", "1"]);
    const workspaces = root.command("workspaces");
    const audit = workspaces.command("audit");
    const exportCommand = audit.command("export");
    const parseAsync = vi.spyOn(root, "parseAsync").mockResolvedValue(root);
    const auditParseAsync = vi.spyOn(audit, "parseAsync");
    resolveActionArgsMock.mockReturnValue(["--since", "1"]);

    await reparseProgramFromActionArgs(audit, [exportCommand]);

    expect(buildParseArgvMock).toHaveBeenCalledWith({
      programName: "sakha",
      rawArgs: ["node", "sakha", "workspaces", "audit", "export", "--since", "1"],
      fallbackArgv: ["workspaces", "audit", "export", "--since", "1"],
    });
    expect(parseAsync).toHaveBeenCalledWith(["node", "sakha", "status"]);
    expect(auditParseAsync).not.toHaveBeenCalled();
  });

  it("reconstructs the full nested command path when Commander rawArgs is missing", async () => {
    // #83893: nested lazy commands still need their ancestor path if
    // Commander stops exposing root rawArgs at runtime.
    const root = new Command().name("sakha");
    const workspaces = root.command("workspaces");
    const audit = workspaces.command("audit");
    const exportCommand = audit.command("export");
    deleteRawArgs(root);
    const parseAsync = vi.spyOn(root, "parseAsync").mockResolvedValue(root);
    resolveActionArgsMock.mockReturnValue(["--since", "1"]);

    await reparseProgramFromActionArgs(audit, [exportCommand]);

    expect(buildParseArgvMock).toHaveBeenCalledWith({
      programName: "sakha",
      rawArgs: undefined,
      fallbackArgv: ["workspaces", "audit", "export", "--since", "1"],
    });
    expect(parseAsync).toHaveBeenCalledWith(["node", "sakha", "status"]);
  });

  it("uses program root when action command is missing", async () => {
    const program = new Command().name("sakha");
    const parseAsync = vi.spyOn(program, "parseAsync").mockResolvedValue(program);

    await reparseProgramFromActionArgs(program, []);

    expect(resolveActionArgsMock).toHaveBeenCalledWith(undefined);
    expect(buildParseArgvMock).toHaveBeenCalledWith({
      programName: "sakha",
      rawArgs: [],
      fallbackArgv: [],
    });
    expect(parseAsync).toHaveBeenCalledWith(["node", "sakha", "status"]);
  });

  it("falls back to fallbackArgv when Commander rawArgs is missing from the root command", async () => {
    // #83893: rawArgs is a Commander runtime field, so the root command must
    // still reparse from reconstructed argv if Commander stops exposing it.
    const root = new Command().name("sakha");
    const configCommand = root.command("config");
    deleteRawArgs(root);
    const parseAsync = vi.spyOn(root, "parseAsync").mockResolvedValue(root);
    resolveActionArgsMock.mockReturnValue(["set", "key", "value"]);

    await reparseProgramFromActionArgs(root, [configCommand]);

    expect(buildParseArgvMock).toHaveBeenCalledWith({
      programName: "sakha",
      rawArgs: undefined,
      fallbackArgv: ["config", "set", "key", "value"],
    });
    expect(parseAsync).toHaveBeenCalled();
  });
});
