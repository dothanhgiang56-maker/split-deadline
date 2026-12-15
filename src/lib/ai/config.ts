export type AIProviderType = "gemini" | "openai-compatible";

export function getDefaultAIProvider(): AIProviderType {
  return process.env.AI_PROVIDER === "openai-compatible"
    ? "openai-compatible"
    : "gemini";
}

export function getDefaultAIModel(provider: AIProviderType): string {
  return provider === "gemini"
    ? process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite"
    : process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";
}

export function getEnvironmentAPIKey(provider: AIProviderType): string {
  return (provider === "gemini"
    ? process.env.GEMINI_API_KEY
    : process.env.OPENAI_API_KEY)?.trim() || "";
}
