// Whatsapp plugin module implements approval resolver behavior.
import { resolveApprovalOverGateway } from "sakha/plugin-sdk/approval-gateway-runtime";
import type { ExecApprovalReplyDecision } from "sakha/plugin-sdk/approval-reply-runtime";
import type { SakhaConfig } from "sakha/plugin-sdk/config-contracts";
import { isApprovalNotFoundError } from "sakha/plugin-sdk/error-runtime";

export { isApprovalNotFoundError };

export async function resolveWhatsAppApproval(params: {
  cfg: SakhaConfig;
  approvalId: string;
  decision: ExecApprovalReplyDecision;
  senderId?: string | null;
  gatewayUrl?: string;
}): Promise<void> {
  await resolveApprovalOverGateway({
    cfg: params.cfg,
    approvalId: params.approvalId,
    decision: params.decision,
    senderId: params.senderId,
    gatewayUrl: params.gatewayUrl,
    clientDisplayName: `WhatsApp approval (${params.senderId?.trim() || "unknown"})`,
  });
}
