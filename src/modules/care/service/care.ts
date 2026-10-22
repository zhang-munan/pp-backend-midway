import {
  Provide,
  Inject,
  Config,
  InjectClient,
  Logger,
} from '@midwayjs/core';
import { CachingFactory, MidwayCache } from '@midwayjs/cache-manager';
import { ILogger } from '@midwayjs/logger';
import * as axios from 'axios';
import { PetHealthService } from '../../pet/service/health';
import { PlantCareService } from '../../plant/service/care';

/**
 * 今日待办与AI助手服务
 */
@Provide()
export class CareService {
  @Config('module.care.ai')
  aiConfig;

  @Config('module.care.ai.freeDailyLimit')
  freeDailyLimit: number;

  @InjectClient(CachingFactory, 'default')
  midwayCache: MidwayCache;

  @Inject()
  petHealthService: PetHealthService;

  @Inject()
  plantCareService: PlantCareService;

  @Logger()
  logger: ILogger;

  /**
   * 今日待办聚合：植物浇水 + 宠物健康提醒
   */
  async today(userId: number) {
    const [plants, pets] = await Promise.all([
      this.plantCareService.waterReminders(userId),
      this.petHealthService.reminders(userId, 7),
    ]);
    return {
      date: new Date().toISOString().slice(0, 10),
      water: plants, // 待浇水
      health: pets, // 疫苗/驱虫提醒
      total: plants.length + pets.length,
    };
  }

  /**
   * AI 问答（每日免费次数限制）
   */
  async ask(userId: number, question: string, imageBase64?: string) {
    // 次数检查
    const used = await this.getUsedCount(userId);
    if (used >= this.freeDailyLimit) {
      return {
        limited: true,
        used,
        limit: this.freeDailyLimit,
        message: `今日 ${this.freeDailyLimit} 次免费额度已用完，开通会员可无限使用`,
      };
    }
    // 计数
    await this.midwayCache.set(
      `care:ai:${userId}:${new Date().toISOString().slice(0, 10)}`,
      used + 1,
      86400
    );

    // 调用大模型（OpenAI 兼容接口，key 从环境变量注入）
    const apiKey = process.env.OPENAI_API_KEY;
    const baseUrl = process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1';
    const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';

    const content: any = [{ type: 'text', text: question }];
    if (imageBase64) {
      content.push({
        type: 'image_url',
        image_url: { url: imageBase64 },
      });
    }

    try {
      const resp = await (axios as any).default.post(
        `${baseUrl}/chat/completions`,
        {
          model,
          messages: [
            { role: 'system', content: this.aiConfig.systemPrompt },
            { role: 'user', content },
          ],
          max_tokens: 600,
        },
        {
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          timeout: 60000,
        }
      );
      const answer =
        resp.data?.choices?.[0]?.message?.content || '抱歉，暂时没有回答';
      return { limited: false, used: used + 1, limit: this.freeDailyLimit, answer };
    } catch (e) {
      this.logger.error('[care:ai] 调用失败:', e.message);
      // 失败不扣次数
      await this.midwayCache.set(
        `care:ai:${userId}:${new Date().toISOString().slice(0, 10)}`,
        used,
        86400
      );
      throw new Error('AI 服务暂时不可用，请稍后再试');
    }
  }

  /**
   * 查询今日已用次数
   */
  async getUsedCount(userId: number) {
    const key = `care:ai:${userId}:${new Date().toISOString().slice(0, 10)}`;
    const used = (await this.midwayCache.get(key)) as number;
    return used || 0;
  }
}
