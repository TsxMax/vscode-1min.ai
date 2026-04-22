// Liste des modeles supportes par l'API "Chat with AI" de 1min.ai.

export interface ModelInfo {
  id: string;
  label: string;
  provider: string;
  creditsPer1kIn?: number;
  creditsPer1kOut?: number;
  contextWindow?: number;
}

export const MODELS: ModelInfo[] = [
  // OpenAI
  { id: 'gpt-5',                   label: 'GPT-5',                provider: 'OpenAI',     creditsPer1kIn: 10,  creditsPer1kOut: 30,  contextWindow: 256000 },
  { id: 'gpt-5-mini',              label: 'GPT-5 Mini',           provider: 'OpenAI',     creditsPer1kIn: 1,   creditsPer1kOut: 3,   contextWindow: 256000 },
  { id: 'gpt-5-nano',              label: 'GPT-5 Nano',           provider: 'OpenAI',     creditsPer1kIn: 0.2, creditsPer1kOut: 0.6, contextWindow: 128000 },
  { id: 'gpt-5-chat-latest',       label: 'GPT-5 Chat',           provider: 'OpenAI',     creditsPer1kIn: 5,   creditsPer1kOut: 15,  contextWindow: 256000 },
  { id: 'gpt-5.1',                 label: 'GPT-5.1',              provider: 'OpenAI',     creditsPer1kIn: 10,  creditsPer1kOut: 30,  contextWindow: 256000 },
  { id: 'gpt-5.1-codex',           label: 'GPT-5.1 Codex',        provider: 'OpenAI',     creditsPer1kIn: 10,  creditsPer1kOut: 30,  contextWindow: 256000 },
  { id: 'gpt-5.1-codex-mini',      label: 'GPT-5.1 Codex Mini',   provider: 'OpenAI',     creditsPer1kIn: 1,   creditsPer1kOut: 3,   contextWindow: 256000 },
  { id: 'gpt-5.2',                 label: 'GPT-5.2',              provider: 'OpenAI',     creditsPer1kIn: 12,  creditsPer1kOut: 36,  contextWindow: 256000 },
  { id: 'gpt-5.2-pro',             label: 'GPT-5.2 Pro',          provider: 'OpenAI',     creditsPer1kIn: 20,  creditsPer1kOut: 60,  contextWindow: 256000 },
  { id: 'gpt-5.4',                 label: 'GPT-5.4',              provider: 'OpenAI',     creditsPer1kIn: 12,  creditsPer1kOut: 36,  contextWindow: 256000 },
  { id: 'gpt-5.4-mini',            label: 'GPT-5.4 Mini',         provider: 'OpenAI',     creditsPer1kIn: 1,   creditsPer1kOut: 3,   contextWindow: 256000 },
  { id: 'gpt-5.4-nano',            label: 'GPT-5.4 Nano',         provider: 'OpenAI',     creditsPer1kIn: 0.3, creditsPer1kOut: 0.9, contextWindow: 128000 },
  { id: 'gpt-5.4-pro',             label: 'GPT-5.4 Pro',          provider: 'OpenAI',     creditsPer1kIn: 25,  creditsPer1kOut: 75,  contextWindow: 256000 },
  { id: 'gpt-4o',                  label: 'GPT-4o',               provider: 'OpenAI',     creditsPer1kIn: 5,   creditsPer1kOut: 15,  contextWindow: 128000 },
  { id: 'gpt-4o-mini',             label: 'GPT-4o Mini',          provider: 'OpenAI',     creditsPer1kIn: 0.15, creditsPer1kOut: 0.6, contextWindow: 128000 },
  { id: 'gpt-4.1',                 label: 'GPT-4.1',              provider: 'OpenAI',     creditsPer1kIn: 5,   creditsPer1kOut: 15,  contextWindow: 200000 },
  { id: 'gpt-4.1-mini',            label: 'GPT-4.1 Mini',         provider: 'OpenAI',     creditsPer1kIn: 0.5, creditsPer1kOut: 1.5, contextWindow: 200000 },
  { id: 'gpt-4.1-nano',            label: 'GPT-4.1 Nano',         provider: 'OpenAI',     creditsPer1kIn: 0.2, creditsPer1kOut: 0.6, contextWindow: 200000 },
  { id: 'gpt-4-turbo',             label: 'GPT-4 Turbo',          provider: 'OpenAI',     creditsPer1kIn: 10,  creditsPer1kOut: 30,  contextWindow: 128000 },
  { id: 'gpt-3.5-turbo',           label: 'GPT-3.5 Turbo',        provider: 'OpenAI',     creditsPer1kIn: 0.5, creditsPer1kOut: 1.5, contextWindow: 16385 },
  { id: 'o3',                      label: 'o3',                   provider: 'OpenAI',     creditsPer1kIn: 15,  creditsPer1kOut: 60 },
  { id: 'o3-pro',                  label: 'o3 Pro',               provider: 'OpenAI',     creditsPer1kIn: 30,  creditsPer1kOut: 120 },
  { id: 'o3-mini',                 label: 'o3 Mini',              provider: 'OpenAI',     creditsPer1kIn: 3,   creditsPer1kOut: 12 },
  { id: 'o4-mini',                 label: 'o4 Mini',              provider: 'OpenAI',     creditsPer1kIn: 3,   creditsPer1kOut: 12 },

  // Anthropic
  { id: 'claude-opus-4-6',             label: 'Claude 4.6 Opus',     provider: 'Anthropic', creditsPer1kIn: 18, creditsPer1kOut: 90, contextWindow: 200000 },
  { id: 'claude-opus-4-5-20251101',    label: 'Claude 4.5 Opus',     provider: 'Anthropic', creditsPer1kIn: 18, creditsPer1kOut: 90, contextWindow: 200000 },
  { id: 'claude-opus-4-1-20250805',    label: 'Claude 4.1 Opus',     provider: 'Anthropic', creditsPer1kIn: 15, creditsPer1kOut: 75, contextWindow: 200000 },
  { id: 'claude-opus-4-20250514',      label: 'Claude 4 Opus',       provider: 'Anthropic', creditsPer1kIn: 15, creditsPer1kOut: 75, contextWindow: 200000 },
  { id: 'claude-sonnet-4-6',           label: 'Claude 4.6 Sonnet',   provider: 'Anthropic', creditsPer1kIn: 3,  creditsPer1kOut: 15, contextWindow: 200000 },
  { id: 'claude-sonnet-4-5-20250929',  label: 'Claude 4.5 Sonnet',   provider: 'Anthropic', creditsPer1kIn: 3,  creditsPer1kOut: 15, contextWindow: 200000 },
  { id: 'claude-sonnet-4-20250514',    label: 'Claude 4 Sonnet',     provider: 'Anthropic', creditsPer1kIn: 3,  creditsPer1kOut: 15, contextWindow: 200000 },
  { id: 'claude-haiku-4-5-20251001',   label: 'Claude 4.5 Haiku',    provider: 'Anthropic', creditsPer1kIn: 0.5, creditsPer1kOut: 2.5, contextWindow: 200000 },

  // Google
  { id: 'gemini-3.1-pro-preview',        label: 'Gemini 3.1 Pro',         provider: 'Google', creditsPer1kIn: 4,   creditsPer1kOut: 12,   contextWindow: 1000000 },
  { id: 'gemini-3-flash-preview',        label: 'Gemini 3 Flash',         provider: 'Google', creditsPer1kIn: 0.4, creditsPer1kOut: 1.2,  contextWindow: 1000000 },
  { id: 'gemini-3.1-flash-lite-preview', label: 'Gemini 3.1 Flash Lite',  provider: 'Google', creditsPer1kIn: 0.2, creditsPer1kOut: 0.6,  contextWindow: 1000000 },
  { id: 'gemini-2.5-pro',                label: 'Gemini 2.5 Pro',         provider: 'Google', creditsPer1kIn: 3.5, creditsPer1kOut: 10.5, contextWindow: 1000000 },
  { id: 'gemini-2.5-flash',              label: 'Gemini 2.5 Flash',       provider: 'Google', creditsPer1kIn: 0.35, creditsPer1kOut: 1.05, contextWindow: 1000000 },

  // xAI
  { id: 'grok-4-0709',              label: 'Grok 4',                  provider: 'xAI', creditsPer1kIn: 5,   creditsPer1kOut: 15 },
  { id: 'grok-4-fast-reasoning',    label: 'Grok 4 Fast (reasoning)', provider: 'xAI', creditsPer1kIn: 1,   creditsPer1kOut: 3 },
  { id: 'grok-4-fast-non-reasoning',label: 'Grok 4 Fast',             provider: 'xAI', creditsPer1kIn: 0.5, creditsPer1kOut: 1.5 },
  { id: 'grok-3',                   label: 'Grok 3',                  provider: 'xAI', creditsPer1kIn: 3,   creditsPer1kOut: 9 },
  { id: 'grok-3-mini',              label: 'Grok 3 Mini',             provider: 'xAI', creditsPer1kIn: 0.3, creditsPer1kOut: 0.9 },

  // Mistral
  { id: 'mistral-large-latest',  label: 'Mistral Large 2',  provider: 'Mistral', creditsPer1kIn: 4,    creditsPer1kOut: 12,  contextWindow: 128000 },
  { id: 'mistral-medium-latest', label: 'Mistral Medium 3', provider: 'Mistral', creditsPer1kIn: 2.7,  creditsPer1kOut: 8.1, contextWindow: 128000 },
  { id: 'mistral-small-latest',  label: 'Mistral Small',    provider: 'Mistral', creditsPer1kIn: 1,    creditsPer1kOut: 3,   contextWindow: 32000 },
  { id: 'open-mistral-nemo',     label: 'Mistral Nemo',     provider: 'Mistral', creditsPer1kIn: 0.3,  creditsPer1kOut: 0.3, contextWindow: 128000 },
  { id: 'magistral-medium-latest', label: 'Magistral Medium 1.2', provider: 'Mistral', creditsPer1kIn: 3, creditsPer1kOut: 9 },
  { id: 'magistral-small-latest',  label: 'Magistral Small 1.2',  provider: 'Mistral', creditsPer1kIn: 1, creditsPer1kOut: 3 },
  { id: 'ministral-14b-latest',    label: 'Ministral 14B',        provider: 'Mistral', creditsPer1kIn: 0.4, creditsPer1kOut: 0.4 },

  // DeepSeek
  { id: 'deepseek-chat',     label: 'DeepSeek V3.2 Chat',     provider: 'DeepSeek', creditsPer1kIn: 0.27, creditsPer1kOut: 1.1 },
  { id: 'deepseek-reasoner', label: 'DeepSeek V3.2 Reasoner', provider: 'DeepSeek', creditsPer1kIn: 0.55, creditsPer1kOut: 2.2 },

  // Alibaba (Qwen)
  { id: 'qwen3-max',        label: 'Qwen3 Max',        provider: 'Alibaba', creditsPer1kIn: 5,   creditsPer1kOut: 15 },
  { id: 'qwen3-vl-plus',    label: 'Qwen3 VL Plus',    provider: 'Alibaba', creditsPer1kIn: 1,   creditsPer1kOut: 3 },
  { id: 'qwen3-vl-flash',   label: 'Qwen3 VL Flash',   provider: 'Alibaba', creditsPer1kIn: 0.3, creditsPer1kOut: 0.9 },
  { id: 'qwen-max',         label: 'Qwen Max',         provider: 'Alibaba', creditsPer1kIn: 4,   creditsPer1kOut: 12 },
  { id: 'qwen-plus',        label: 'Qwen Plus',        provider: 'Alibaba', creditsPer1kIn: 1.2, creditsPer1kOut: 3.6 },
  { id: 'qwen-flash',       label: 'Qwen Flash',       provider: 'Alibaba', creditsPer1kIn: 0.3, creditsPer1kOut: 0.9 },

  // Meta (Llama)
  { id: 'meta/meta-llama-3.1-405b-instruct', label: 'Llama 3.1 405B', provider: 'Meta', creditsPer1kIn: 5,   creditsPer1kOut: 15 },
  { id: 'meta/meta-llama-3-70b-instruct',    label: 'Llama 3 70B',    provider: 'Meta', creditsPer1kIn: 0.9, creditsPer1kOut: 0.9 },
  { id: 'meta/llama-4-scout-instruct',       label: 'Llama 4 Scout',  provider: 'Meta', creditsPer1kIn: 1,   creditsPer1kOut: 3 },
  { id: 'meta/llama-4-maverick-instruct',    label: 'Llama 4 Maverick', provider: 'Meta', creditsPer1kIn: 2, creditsPer1kOut: 6 },
  { id: 'openai/gpt-oss-120b',               label: 'GPT OSS 120B',   provider: 'OpenAI (open)', creditsPer1kIn: 1, creditsPer1kOut: 3 },
  { id: 'openai/gpt-oss-20b',                label: 'GPT OSS 20B',    provider: 'OpenAI (open)', creditsPer1kIn: 0.3, creditsPer1kOut: 0.9 },

  // Perplexity
  { id: 'sonar',                 label: 'Perplexity Sonar',           provider: 'Perplexity', creditsPer1kIn: 1, creditsPer1kOut: 1 },
  { id: 'sonar-pro',             label: 'Perplexity Sonar Pro',       provider: 'Perplexity', creditsPer1kIn: 3, creditsPer1kOut: 15 },
  { id: 'sonar-reasoning-pro',   label: 'Perplexity Sonar Reasoning', provider: 'Perplexity', creditsPer1kIn: 3, creditsPer1kOut: 15 },

  // Cohere
  { id: 'command-r-08-2024', label: 'Cohere Command R', provider: 'Cohere', creditsPer1kIn: 0.5, creditsPer1kOut: 1.5 }
];

export function findModel(id: string): ModelInfo | undefined {
  return MODELS.find((m) => m.id === id);
}

export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

export function estimateCost(model: ModelInfo | undefined, inputTokens: number, outputTokens: number): number {
  if (!model || (model.creditsPer1kIn === undefined && model.creditsPer1kOut === undefined)) return 0;
  const inCost = ((model.creditsPer1kIn ?? 0) * inputTokens) / 1000;
  const outCost = ((model.creditsPer1kOut ?? 0) * outputTokens) / 1000;
  return inCost + outCost;
}
