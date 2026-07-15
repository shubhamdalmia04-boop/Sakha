// Builds plugin API objects from config, registries, and runtime helpers.
import type { SakhaConfig } from "../config/types.sakha.js";
import { attachPluginApiFacades, type SakhaPluginApiWithoutFacades } from "./api-facades.js";
import type { PluginRuntime } from "./runtime/types.js";
import type { SakhaPluginApi, PluginLogger } from "./types.js";

export type BuildPluginApiParams = {
  id: string;
  name: string;
  version?: string;
  description?: string;
  source: string;
  rootDir?: string;
  registrationMode: SakhaPluginApi["registrationMode"];
  config: SakhaConfig;
  pluginConfig?: Record<string, unknown>;
  runtime: PluginRuntime;
  logger: PluginLogger;
  resolvePath: (input: string) => string;
  handlers?: Partial<
    Pick<
      SakhaPluginApi,
      | "registerTool"
      | "registerHook"
      | "registerHttpRoute"
      | "registerHostedMediaResolver"
      | "registerChannel"
      | "registerGatewayMethod"
      | "registerCli"
      | "registerReload"
      | "registerNodeHostCommand"
      | "registerNodeInvokePolicy"
      | "registerSecurityAuditCollector"
      | "registerService"
      | "registerGatewayDiscoveryService"
      | "registerCliBackend"
      | "registerTextTransforms"
      | "registerConfigMigration"
      | "registerMigrationProvider"
      | "registerAutoEnableProbe"
      | "registerProvider"
      | "registerModelCatalogProvider"
      | "registerEmbeddingProvider"
      | "registerSpeechProvider"
      | "registerRealtimeTranscriptionProvider"
      | "registerRealtimeVoiceProvider"
      | "registerMediaUnderstandingProvider"
      | "registerTranscriptSourceProvider"
      | "registerImageGenerationProvider"
      | "registerVideoGenerationProvider"
      | "registerMusicGenerationProvider"
      | "registerWebFetchProvider"
      | "registerWebSearchProvider"
      | "registerInteractiveHandler"
      | "onConversationBindingResolved"
      | "registerCommand"
      | "registerContextEngine"
      | "registerCompactionProvider"
      | "registerAgentHarness"
      | "registerCodexAppServerExtensionFactory"
      | "registerAgentToolResultMiddleware"
      | "registerSessionExtension"
      | "enqueueNextTurnInjection"
      | "registerTrustedToolPolicy"
      | "registerToolMetadata"
      | "registerControlUiDescriptor"
      | "registerRuntimeLifecycle"
      | "registerAgentEventSubscription"
      | "emitAgentEvent"
      | "setRunContext"
      | "getRunContext"
      | "clearRunContext"
      | "registerSessionSchedulerJob"
      | "registerSessionAction"
      | "sendSessionAttachment"
      | "scheduleSessionTurn"
      | "unscheduleSessionTurnsByTag"
      | "registerDetachedTaskRuntime"
      | "registerMemoryCapability"
      | "registerMemoryPromptSection"
      | "registerMemoryPromptSupplement"
      | "registerMemoryCorpusSupplement"
      | "registerMemoryFlushPlan"
      | "registerMemoryRuntime"
      | "registerMemoryEmbeddingProvider"
      | "on"
    >
  >;
};

const noopRegisterTool: SakhaPluginApi["registerTool"] = () => {};
const noopRegisterHook: SakhaPluginApi["registerHook"] = () => {};
const noopRegisterHttpRoute: SakhaPluginApi["registerHttpRoute"] = () => {};
const noopRegisterHostedMediaResolver: SakhaPluginApi["registerHostedMediaResolver"] = () => {};
const noopRegisterChannel: SakhaPluginApi["registerChannel"] = () => {};
const noopRegisterGatewayMethod: SakhaPluginApi["registerGatewayMethod"] = () => {};
const noopRegisterCli: SakhaPluginApi["registerCli"] = () => {};
const noopRegisterReload: SakhaPluginApi["registerReload"] = () => {};
const noopRegisterNodeHostCommand: SakhaPluginApi["registerNodeHostCommand"] = () => {};
const noopRegisterNodeInvokePolicy: SakhaPluginApi["registerNodeInvokePolicy"] = () => {};
const noopRegisterSecurityAuditCollector: SakhaPluginApi["registerSecurityAuditCollector"] =
  () => {};
const noopRegisterService: SakhaPluginApi["registerService"] = () => {};
const noopRegisterGatewayDiscoveryService: SakhaPluginApi["registerGatewayDiscoveryService"] =
  () => {};
const noopRegisterCliBackend: SakhaPluginApi["registerCliBackend"] = () => {};
const noopRegisterTextTransforms: SakhaPluginApi["registerTextTransforms"] = () => {};
const noopRegisterConfigMigration: SakhaPluginApi["registerConfigMigration"] = () => {};
const noopRegisterMigrationProvider: SakhaPluginApi["registerMigrationProvider"] = () => {};
const noopRegisterAutoEnableProbe: SakhaPluginApi["registerAutoEnableProbe"] = () => {};
const noopRegisterProvider: SakhaPluginApi["registerProvider"] = () => {};
const noopRegisterModelCatalogProvider: SakhaPluginApi["registerModelCatalogProvider"] = () => {};
const noopRegisterEmbeddingProvider: SakhaPluginApi["registerEmbeddingProvider"] = () => {};
const noopRegisterSpeechProvider: SakhaPluginApi["registerSpeechProvider"] = () => {};
const noopRegisterRealtimeTranscriptionProvider: SakhaPluginApi["registerRealtimeTranscriptionProvider"] =
  () => {};
const noopRegisterRealtimeVoiceProvider: SakhaPluginApi["registerRealtimeVoiceProvider"] = () => {};
const noopRegisterMediaUnderstandingProvider: SakhaPluginApi["registerMediaUnderstandingProvider"] =
  () => {};
const noopRegisterTranscriptsSourceProvider: SakhaPluginApi["registerTranscriptSourceProvider"] =
  () => {};
const noopRegisterImageGenerationProvider: SakhaPluginApi["registerImageGenerationProvider"] =
  () => {};
const noopRegisterVideoGenerationProvider: SakhaPluginApi["registerVideoGenerationProvider"] =
  () => {};
const noopRegisterMusicGenerationProvider: SakhaPluginApi["registerMusicGenerationProvider"] =
  () => {};
const noopRegisterWebFetchProvider: SakhaPluginApi["registerWebFetchProvider"] = () => {};
const noopRegisterWebSearchProvider: SakhaPluginApi["registerWebSearchProvider"] = () => {};
const noopRegisterInteractiveHandler: SakhaPluginApi["registerInteractiveHandler"] = () => {};
const noopOnConversationBindingResolved: SakhaPluginApi["onConversationBindingResolved"] = () => {};
const noopRegisterCommand: SakhaPluginApi["registerCommand"] = () => {};
const noopRegisterContextEngine: SakhaPluginApi["registerContextEngine"] = () => {};
const noopRegisterCompactionProvider: SakhaPluginApi["registerCompactionProvider"] = () => {};
const noopRegisterAgentHarness: SakhaPluginApi["registerAgentHarness"] = () => {};
const noopRegisterCodexAppServerExtensionFactory: SakhaPluginApi["registerCodexAppServerExtensionFactory"] =
  () => {};
const noopRegisterAgentToolResultMiddleware: SakhaPluginApi["registerAgentToolResultMiddleware"] =
  () => {};
const noopRegisterSessionExtension: SakhaPluginApi["registerSessionExtension"] = () => {};
const noopEnqueueNextTurnInjection: SakhaPluginApi["enqueueNextTurnInjection"] = async (
  injection,
) => ({ enqueued: false, id: "", sessionKey: injection.sessionKey });
const noopRegisterTrustedToolPolicy: SakhaPluginApi["registerTrustedToolPolicy"] = () => {};
const noopRegisterToolMetadata: SakhaPluginApi["registerToolMetadata"] = () => {};
const noopRegisterControlUiDescriptor: SakhaPluginApi["registerControlUiDescriptor"] = () => {};
const noopRegisterRuntimeLifecycle: SakhaPluginApi["registerRuntimeLifecycle"] = () => {};
const noopRegisterAgentEventSubscription: SakhaPluginApi["registerAgentEventSubscription"] =
  () => {};
const noopEmitAgentEvent: SakhaPluginApi["emitAgentEvent"] = () => ({
  emitted: false,
  reason: "not wired",
});
const noopSetRunContext: SakhaPluginApi["setRunContext"] = () => false;
const noopGetRunContext: SakhaPluginApi["getRunContext"] = () => undefined;
const noopClearRunContext: SakhaPluginApi["clearRunContext"] = () => {};
const noopRegisterSessionSchedulerJob: SakhaPluginApi["registerSessionSchedulerJob"] = () =>
  undefined;
const noopRegisterSessionAction: SakhaPluginApi["registerSessionAction"] = () => {};
const noopSendSessionAttachment: SakhaPluginApi["sendSessionAttachment"] = async () => ({
  ok: false,
  error: "not wired",
});
const noopScheduleSessionTurn: SakhaPluginApi["scheduleSessionTurn"] = async () => undefined;
const noopUnscheduleSessionTurnsByTag: SakhaPluginApi["unscheduleSessionTurnsByTag"] =
  async () => ({ removed: 0, failed: 0 });
const noopRegisterDetachedTaskRuntime: SakhaPluginApi["registerDetachedTaskRuntime"] = () => {};
const noopRegisterMemoryCapability: SakhaPluginApi["registerMemoryCapability"] = () => {};
const noopRegisterMemoryPromptSection: SakhaPluginApi["registerMemoryPromptSection"] = () => {};
const noopRegisterMemoryPromptSupplement: SakhaPluginApi["registerMemoryPromptSupplement"] =
  () => {};
const noopRegisterMemoryCorpusSupplement: SakhaPluginApi["registerMemoryCorpusSupplement"] =
  () => {};
const noopRegisterMemoryFlushPlan: SakhaPluginApi["registerMemoryFlushPlan"] = () => {};
const noopRegisterMemoryRuntime: SakhaPluginApi["registerMemoryRuntime"] = () => {};
const noopRegisterMemoryEmbeddingProvider: SakhaPluginApi["registerMemoryEmbeddingProvider"] =
  () => {};
const noopOn: SakhaPluginApi["on"] = () => {};

export function buildPluginApi(params: BuildPluginApiParams): SakhaPluginApi {
  const handlers = params.handlers ?? {};
  const registerCli = handlers.registerCli ?? noopRegisterCli;
  const api: SakhaPluginApiWithoutFacades = {
    id: params.id,
    name: params.name,
    version: params.version,
    description: params.description,
    source: params.source,
    rootDir: params.rootDir,
    registrationMode: params.registrationMode,
    config: params.config,
    pluginConfig: params.pluginConfig,
    runtime: params.runtime,
    logger: params.logger,
    registerTool: handlers.registerTool ?? noopRegisterTool,
    registerHook: handlers.registerHook ?? noopRegisterHook,
    registerHttpRoute: handlers.registerHttpRoute ?? noopRegisterHttpRoute,
    registerHostedMediaResolver:
      handlers.registerHostedMediaResolver ?? noopRegisterHostedMediaResolver,
    registerChannel: handlers.registerChannel ?? noopRegisterChannel,
    registerGatewayMethod: handlers.registerGatewayMethod ?? noopRegisterGatewayMethod,
    registerCli,
    registerNodeCliFeature: (registrar, opts) =>
      registerCli(registrar, {
        ...opts,
        parentPath: ["nodes"],
      }),
    registerReload: handlers.registerReload ?? noopRegisterReload,
    registerNodeHostCommand: handlers.registerNodeHostCommand ?? noopRegisterNodeHostCommand,
    registerNodeInvokePolicy: handlers.registerNodeInvokePolicy ?? noopRegisterNodeInvokePolicy,
    registerSecurityAuditCollector:
      handlers.registerSecurityAuditCollector ?? noopRegisterSecurityAuditCollector,
    registerService: handlers.registerService ?? noopRegisterService,
    registerGatewayDiscoveryService:
      handlers.registerGatewayDiscoveryService ?? noopRegisterGatewayDiscoveryService,
    registerCliBackend: handlers.registerCliBackend ?? noopRegisterCliBackend,
    registerTextTransforms: handlers.registerTextTransforms ?? noopRegisterTextTransforms,
    registerConfigMigration: handlers.registerConfigMigration ?? noopRegisterConfigMigration,
    registerMigrationProvider: handlers.registerMigrationProvider ?? noopRegisterMigrationProvider,
    registerAutoEnableProbe: handlers.registerAutoEnableProbe ?? noopRegisterAutoEnableProbe,
    registerProvider: handlers.registerProvider ?? noopRegisterProvider,
    registerModelCatalogProvider:
      handlers.registerModelCatalogProvider ?? noopRegisterModelCatalogProvider,
    registerEmbeddingProvider: handlers.registerEmbeddingProvider ?? noopRegisterEmbeddingProvider,
    registerSpeechProvider: handlers.registerSpeechProvider ?? noopRegisterSpeechProvider,
    registerRealtimeTranscriptionProvider:
      handlers.registerRealtimeTranscriptionProvider ?? noopRegisterRealtimeTranscriptionProvider,
    registerRealtimeVoiceProvider:
      handlers.registerRealtimeVoiceProvider ?? noopRegisterRealtimeVoiceProvider,
    registerMediaUnderstandingProvider:
      handlers.registerMediaUnderstandingProvider ?? noopRegisterMediaUnderstandingProvider,
    registerTranscriptSourceProvider:
      handlers.registerTranscriptSourceProvider ?? noopRegisterTranscriptsSourceProvider,
    registerImageGenerationProvider:
      handlers.registerImageGenerationProvider ?? noopRegisterImageGenerationProvider,
    registerVideoGenerationProvider:
      handlers.registerVideoGenerationProvider ?? noopRegisterVideoGenerationProvider,
    registerMusicGenerationProvider:
      handlers.registerMusicGenerationProvider ?? noopRegisterMusicGenerationProvider,
    registerWebFetchProvider: handlers.registerWebFetchProvider ?? noopRegisterWebFetchProvider,
    registerWebSearchProvider: handlers.registerWebSearchProvider ?? noopRegisterWebSearchProvider,
    registerInteractiveHandler:
      handlers.registerInteractiveHandler ?? noopRegisterInteractiveHandler,
    onConversationBindingResolved:
      handlers.onConversationBindingResolved ?? noopOnConversationBindingResolved,
    registerCommand: handlers.registerCommand ?? noopRegisterCommand,
    registerContextEngine: handlers.registerContextEngine ?? noopRegisterContextEngine,
    registerCompactionProvider:
      handlers.registerCompactionProvider ?? noopRegisterCompactionProvider,
    registerAgentHarness: handlers.registerAgentHarness ?? noopRegisterAgentHarness,
    registerCodexAppServerExtensionFactory:
      handlers.registerCodexAppServerExtensionFactory ?? noopRegisterCodexAppServerExtensionFactory,
    registerAgentToolResultMiddleware:
      handlers.registerAgentToolResultMiddleware ?? noopRegisterAgentToolResultMiddleware,
    registerSessionExtension: handlers.registerSessionExtension ?? noopRegisterSessionExtension,
    enqueueNextTurnInjection: handlers.enqueueNextTurnInjection ?? noopEnqueueNextTurnInjection,
    registerTrustedToolPolicy: handlers.registerTrustedToolPolicy ?? noopRegisterTrustedToolPolicy,
    registerToolMetadata: handlers.registerToolMetadata ?? noopRegisterToolMetadata,
    registerControlUiDescriptor:
      handlers.registerControlUiDescriptor ?? noopRegisterControlUiDescriptor,
    registerRuntimeLifecycle: handlers.registerRuntimeLifecycle ?? noopRegisterRuntimeLifecycle,
    registerAgentEventSubscription:
      handlers.registerAgentEventSubscription ?? noopRegisterAgentEventSubscription,
    emitAgentEvent: handlers.emitAgentEvent ?? noopEmitAgentEvent,
    setRunContext: handlers.setRunContext ?? noopSetRunContext,
    getRunContext: handlers.getRunContext ?? noopGetRunContext,
    clearRunContext: handlers.clearRunContext ?? noopClearRunContext,
    registerSessionSchedulerJob:
      handlers.registerSessionSchedulerJob ?? noopRegisterSessionSchedulerJob,
    registerSessionAction: handlers.registerSessionAction ?? noopRegisterSessionAction,
    sendSessionAttachment: handlers.sendSessionAttachment ?? noopSendSessionAttachment,
    scheduleSessionTurn: handlers.scheduleSessionTurn ?? noopScheduleSessionTurn,
    unscheduleSessionTurnsByTag:
      handlers.unscheduleSessionTurnsByTag ?? noopUnscheduleSessionTurnsByTag,
    registerDetachedTaskRuntime:
      handlers.registerDetachedTaskRuntime ?? noopRegisterDetachedTaskRuntime,
    registerMemoryCapability: handlers.registerMemoryCapability ?? noopRegisterMemoryCapability,
    registerMemoryPromptSection:
      handlers.registerMemoryPromptSection ?? noopRegisterMemoryPromptSection,
    registerMemoryPromptSupplement:
      handlers.registerMemoryPromptSupplement ?? noopRegisterMemoryPromptSupplement,
    registerMemoryCorpusSupplement:
      handlers.registerMemoryCorpusSupplement ?? noopRegisterMemoryCorpusSupplement,
    registerMemoryFlushPlan: handlers.registerMemoryFlushPlan ?? noopRegisterMemoryFlushPlan,
    registerMemoryRuntime: handlers.registerMemoryRuntime ?? noopRegisterMemoryRuntime,
    registerMemoryEmbeddingProvider:
      handlers.registerMemoryEmbeddingProvider ?? noopRegisterMemoryEmbeddingProvider,
    resolvePath: params.resolvePath,
    on: handlers.on ?? noopOn,
  };
  return attachPluginApiFacades(api);
}
