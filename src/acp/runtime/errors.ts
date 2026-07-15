/** ACP runtime error exports wired to Sakha secret redaction. */
import { configureAcpErrorRedactor } from "@sakha/acp-core";
import { redactSensitiveText } from "../../logging/redact.js";

// Ensure ACP-core runtime errors use Sakha's secret redaction before re-export.
configureAcpErrorRedactor(redactSensitiveText);

export * from "@sakha/acp-core/runtime/errors";
