#!/usr/bin/env node
import { existsSync, lstatSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const repoRoot = path.resolve(import.meta.dirname, "..");
const iosRoot = path.join(repoRoot, "apps", "ios");
const outputPath = path.join(iosRoot, "SwiftSources.input.xcfilelist");

const iosSourceRoots = [
  "Sources",
  "ShareExtension",
  "ActivityWidget",
  path.join("WatchApp", "Sources"),
];

const sharedSwiftFiles = [
  "../shared/SakhaKit/Sources/SakhaChatUI/ChatComposer.swift",
  "../shared/SakhaKit/Sources/SakhaChatUI/ChatMarkdownPreprocessor.swift",
  "../shared/SakhaKit/Sources/SakhaChatUI/ChatMarkdownRenderer.swift",
  "../shared/SakhaKit/Sources/SakhaChatUI/ChatMessageViews.swift",
  "../shared/SakhaKit/Sources/SakhaChatUI/ChatModels.swift",
  "../shared/SakhaKit/Sources/SakhaChatUI/ChatPayloadDecoding.swift",
  "../shared/SakhaKit/Sources/SakhaChatUI/ChatSessions.swift",
  "../shared/SakhaKit/Sources/SakhaChatUI/ChatSheets.swift",
  "../shared/SakhaKit/Sources/SakhaChatUI/ChatTheme.swift",
  "../shared/SakhaKit/Sources/SakhaChatUI/ChatTransport.swift",
  "../shared/SakhaKit/Sources/SakhaChatUI/ChatView.swift",
  "../shared/SakhaKit/Sources/SakhaChatUI/ChatViewModel+Attachments.swift",
  "../shared/SakhaKit/Sources/SakhaChatUI/ChatViewModel+SessionKeys.swift",
  "../shared/SakhaKit/Sources/SakhaChatUI/ChatViewModel.swift",
  "../shared/SakhaKit/Sources/SakhaKit/AnyCodable.swift",
  "../shared/SakhaKit/Sources/SakhaKit/BonjourEscapes.swift",
  "../shared/SakhaKit/Sources/SakhaKit/BonjourTypes.swift",
  "../shared/SakhaKit/Sources/SakhaKit/BridgeFrames.swift",
  "../shared/SakhaKit/Sources/SakhaKit/CameraCommands.swift",
  "../shared/SakhaKit/Sources/SakhaKit/CanvasA2UIAction.swift",
  "../shared/SakhaKit/Sources/SakhaKit/CanvasA2UICommands.swift",
  "../shared/SakhaKit/Sources/SakhaKit/CanvasA2UIJSONL.swift",
  "../shared/SakhaKit/Sources/SakhaKit/CanvasCommandParams.swift",
  "../shared/SakhaKit/Sources/SakhaKit/CanvasCommands.swift",
  "../shared/SakhaKit/Sources/SakhaKit/Capabilities.swift",
  "../shared/SakhaKit/Sources/SakhaKit/DeepLinks.swift",
  "../shared/SakhaKit/Sources/SakhaKit/JPEGTranscoder.swift",
  "../shared/SakhaKit/Sources/SakhaKit/NodeError.swift",
  "../shared/SakhaKit/Sources/SakhaKit/SakhaKitResources.swift",
  "../shared/SakhaKit/Sources/SakhaKit/ScreenCommands.swift",
  "../shared/SakhaKit/Sources/SakhaKit/StoragePaths.swift",
  "../shared/SakhaKit/Sources/SakhaKit/SystemCommands.swift",
  "../shared/SakhaKit/Sources/SakhaKit/TalkDirective.swift",
  "../swabble/Sources/SwabbleKit/WakeWordGate.swift",
];

function normalizeFileListPath(filePath) {
  return filePath.split(path.sep).join("/");
}

function collectSwiftFiles(rootRelativePath) {
  const root = path.join(iosRoot, rootRelativePath);
  if (!existsSync(root)) {
    throw new Error(`Missing iOS Swift source root: ${rootRelativePath}`);
  }

  const entries = [];
  const visit = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        visit(fullPath);
      } else if (entry.isFile() && entry.name.endsWith(".swift")) {
        entries.push(normalizeFileListPath(path.relative(iosRoot, fullPath)));
      }
    }
  };
  visit(root);
  return entries;
}

function assertSharedFilesExist(filePaths) {
  for (const filePath of filePaths) {
    const absolutePath = path.resolve(iosRoot, filePath);
    if (!existsSync(absolutePath)) {
      throw new Error(`Missing shared Swift file listed for iOS lint: ${filePath}`);
    }
  }
}

function writeGeneratedFile(filePath, contents) {
  if (existsSync(filePath) && lstatSync(filePath).isSymbolicLink()) {
    throw new Error(`Refusing to overwrite symlinked file: ${filePath}`);
  }
  mkdirSync(path.dirname(filePath), { recursive: true });
  writeFileSync(filePath, contents, "utf8");
}

assertSharedFilesExist(sharedSwiftFiles);

const iosFiles = iosSourceRoots.flatMap(collectSwiftFiles);
const fileList = [...new Set([...iosFiles, ...sharedSwiftFiles])].toSorted((left, right) =>
  left.localeCompare(right),
);

writeGeneratedFile(outputPath, `${fileList.join("\n")}\n`);
process.stdout.write(`Prepared iOS Swift file list: ${path.relative(repoRoot, outputPath)}\n`);
