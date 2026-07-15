# Sakha Amazon Bedrock Provider

Official Sakha provider plugin for Amazon Bedrock. It adds Bedrock model discovery, text generation, embeddings, and guardrail-aware provider routing for agents that use AWS-hosted models.

Install from Sakha:

```bash
sakha plugin add @sakha/amazon-bedrock-provider
```

Configure AWS credentials and region through your normal Sakha credential/profile setup, then select Bedrock models with the `amazon-bedrock/...` provider prefix.
