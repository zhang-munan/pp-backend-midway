import * as axios from 'axios';
import { CoolCommException } from '@cool-midway/core';

export interface LlmMessage {
  role: 'system' | 'user' | 'assistant';
  content: any;
}

export interface LlmOptions {
  maxTokens?: number;
  temperature?: number;
  timeout?: number;
  model?: string;
}

export interface LlmResult {
  content: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
}

export function llmConfigured() {
  return !!process.env.OPENAI_API_KEY;
}

/**
 * OpenAI 兼容的 chat/completions 调用，key/地址/模型从环境变量读取
 */
export async function chat(messages: LlmMessage[], options: LlmOptions = {}): Promise<LlmResult> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new CoolCommException('AI 服务未配置');
  const baseUrl = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const model = options.model || process.env.OPENAI_MODEL || 'gpt-4o-mini';
  const resp = await (axios as any).default.post(
    `${baseUrl}/chat/completions`,
    {
      model,
      messages,
      max_tokens: options.maxTokens ?? 800,
      temperature: options.temperature ?? 0.7,
    },
    {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      timeout: options.timeout ?? 60000,
    }
  );
  const data = resp.data || {};
  return {
    content: String(data.choices?.[0]?.message?.content || '').trim(),
    model: data.model || model,
    promptTokens: Number(data.usage?.prompt_tokens) || 0,
    completionTokens: Number(data.usage?.completion_tokens) || 0,
  };
}

/** 从模型输出里取出 JSON（兼容 ```json 代码块和前后多余文字） */
export function parseJson<T = any>(text: string): T {
  const body = String(text || '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/, '')
    .trim();
  try {
    return JSON.parse(body);
  } catch (e) {
    const start = body.search(/[[{]/);
    const end = Math.max(body.lastIndexOf('}'), body.lastIndexOf(']'));
    if (start >= 0 && end > start) return JSON.parse(body.slice(start, end + 1));
    throw new CoolCommException('AI 返回格式无法解析，请重试');
  }
}

export async function chatJson<T = any>(messages: LlmMessage[], options: LlmOptions = {}) {
  const result = await chat(messages, { temperature: 0.4, ...options });
  return { ...result, data: parseJson<T>(result.content) };
}
