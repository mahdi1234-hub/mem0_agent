import OpenAI from "openai";

export const cerebrasClient = new OpenAI({
  apiKey: process.env.CEREBRAS_API_KEY,
  baseURL: process.env.CEREBRAS_BASE_URL || "https://api.cerebras.ai/v1",
});

export const CEREBRAS_MODEL = process.env.CEREBRAS_MODEL || "llama3.1-8b";
