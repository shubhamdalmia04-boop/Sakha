// Matrix plugin module implements exec approval resolver behavior.
import { resolveApprovalOverGateway } from "sakha/plugin-sdk/approval-gateway-runtime";
import type { ExecApprovalReplyDecision } from "sakha/plugin-sdk/approval-runtime";
import type { SakhaConfig } from "sakha/plugin-sdk/config-contracts";
import { isApprovalNotFoundError } from "sakha/plugin-sdk/error-runtime";

export { isApprovalNotFoundError };

export async function resolveMatrixApproval(params: {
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
    clientDisplayName: `Matrix approval (${params.senderId?.trim() || "unknown"})`,
  });
}
