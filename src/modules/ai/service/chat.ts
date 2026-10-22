import { Config, ILogger, Inject, Logger, Provide } from '@midwayjs/core';
import { InjectEntityModel } from '@midwayjs/typeorm';
import { CoolCommException } from '@cool-midway/core';
import { In, Like, Repository } from 'typeorm';
import { AiConversationEntity } from '../entity/conversation';
import { AiMessageEntity } from '../entity/message';
import { AiQuotaService, USAGE_KIND } from './quota';
import { AiSecurityService } from './security';
import { PetInfoEntity } from '../../pet/entity/info';
import { PetHealthEntity } from '../../pet/entity/health';
import { PlantInfoEntity } from '../../plant/entity/info';
import { PlantCareEntity } from '../../plant/entity/care';
import { PlantSpeciesEntity } from '../../plant/entity/species';
import { SPECIES_NAMES } from '../../pet/service/health';
import { chat, chatJson, LlmMessage, LlmResult } from '../../../comm/llm';
import { toModelImage } from '../../../comm/image';
import { diffDays, nowTime, today } from '../../../comm/date';

export const AI_MODE = { CHAT: 0, CONSULT: 1, DIAGNOSE: 2, IDENTIFY: 3 };
export const MODE_KEYS = ['chat', 'consult', 'diagnose', 'identify'];
export const TARGET_TYPE = { NONE: 0, PET: 1, PLANT: 2 };
const CAUSE_ICONS = ['water', 'sun', 'leaf', 'pill', 'medical', 'home'];
const HEALTH_TYPES = ['疫苗', '驱虫', '体重', '用药', '就医', '日常'];
const CARE_TYPES = ['浇水', '施肥', '换盆', '拍照', '其他', '晒太阳'];
const LOCATIONS = ['客厅', '阳台', '卧室', '书房', '办公桌', '厨房', '户外', '其他'];
const BLOCKED_ANSWER = '这个问题我暂时无法回答，换个问法试试吧。';
/** 识别置信度达到该值才视为确定 */
export const CONFIDENT = 0.7;

interface Target {
  type: number;
  id: number | null;
  name: string;
}

const text = (v: any, max: number) => String(v ?? '').trim().slice(0, max);

/**
 * 智慧助手：宠物问诊 / 植物诊断 / 品种识别 / 直接提问，支持多轮追问
 */
@Provide()
export class AiChatService {
  @Config('module.ai')
  config;

  @InjectEntityModel(AiConversationEntity)
  aiConversationEntity: Repository<AiConversationEntity>;

  @InjectEntityModel(AiMessageEntity)
  aiMessageEntity: Repository<AiMessageEntity>;

  @InjectEntityModel(PetInfoEntity)
  petInfoEntity: Repository<PetInfoEntity>;

  @InjectEntityModel(PetHealthEntity)
  petHealthEntity: Repository<PetHealthEntity>;

  @InjectEntityModel(PlantInfoEntity)
  plantInfoEntity: Repository<PlantInfoEntity>;

  @InjectEntityModel(PlantCareEntity)
  plantCareEntity: Repository<PlantCareEntity>;

  @InjectEntityModel(PlantSpeciesEntity)
  plantSpeciesEntity: Repository<PlantSpeciesEntity>;

  @Inject()
  aiQuotaService: AiQuotaService;

  @Inject()
  aiSecurityService: AiSecurityService;

  @Logger()
  logger: ILogger;

  parseMode(mode: any) {
    const index = typeof mode === 'string' && isNaN(Number(mode)) ? MODE_KEYS.indexOf(mode) : Number(mode);
    return [0, 1, 2, 3].includes(index) ? index : AI_MODE.CHAT;
  }

  /**
   * 提问：首轮问诊/诊断/识别返回结构化结果，后续追问为文本回答
   */
  async ask(userId: number, body: any) {
    const question = text(body?.question, 2000);
    const imageUrl = body?.image ? String(body.image) : '';
    if (!question && !imageUrl) throw new CoolCommException('请输入问题或上传照片');
    if (question.length > (this.config?.maxQuestion || 500)) {
      throw new CoolCommException(`问题不能超过 ${this.config?.maxQuestion || 500} 字`);
    }
    let conversation: AiConversationEntity | null = null;
    if (body?.conversationId) {
      conversation = await this.aiConversationEntity.findOneBy({ id: Number(body.conversationId), userId });
      if (!conversation) throw new CoolCommException('咨询记录不存在');
    }
    const mode = conversation ? conversation.mode : this.parseMode(body?.mode);
    if (mode === AI_MODE.IDENTIFY && !conversation && !imageUrl) {
      throw new CoolCommException('请上传要识别的照片');
    }
    const target = conversation
      ? { type: conversation.targetType, id: conversation.targetId, name: '' }
      : await this.resolveTarget(userId, body?.targetType, body?.targetId);
    const image = imageUrl ? toModelImage(imageUrl) : null;
    if (question && !(await this.aiSecurityService.check(userId, question))) {
      throw new CoolCommException('问题包含不适宜的内容，请修改后再试');
    }
    const structuredMode = !conversation && mode !== AI_MODE.CHAT;
    const usageKind = structuredMode && mode === AI_MODE.IDENTIFY ? USAGE_KIND.IDENTIFY : USAGE_KIND.ASK;
    const usage = await this.aiQuotaService.consume(userId, usageKind);

    let result: LlmResult;
    let structured: any = null;
    let answer = '';
    try {
      const messages = await this.buildMessages(userId, mode, conversation, target, question, image, structuredMode);
      if (structuredMode) {
        const json = await chatJson(messages, { maxTokens: 900 });
        result = json;
        structured =
          mode === AI_MODE.IDENTIFY ? await this.normalizeIdentify(json.data) : this.normalizeAnalysis(json.data);
        answer = this.answerText(mode, structured);
      } else {
        result = await chat(messages, { maxTokens: 700 });
        answer = result.content;
      }
      if (!answer) throw new CoolCommException('AI 暂时没有给出回答，请重试');
    } catch (e) {
      await this.aiQuotaService.refund(userId, usageKind, usage.date);
      this.logger.error('[ai] 调用失败: %s', e?.message);
      throw new CoolCommException(
        e instanceof CoolCommException ? e.message : 'AI 服务暂时不可用，问题已保留，请稍后重试'
      );
    }

    let secStatus = 0;
    if (!(await this.aiSecurityService.check(userId, answer))) {
      secStatus = 1;
      answer = BLOCKED_ANSWER;
      structured = null;
    }
    const time = nowTime();
    if (!conversation) {
      conversation = await this.aiConversationEntity.save({
        userId,
        mode,
        kind: this.kindOf(mode, target, structured),
        targetType: target.type,
        targetId: target.id,
        title: this.titleOf(mode, question, structured, target),
        cover: imageUrl || null,
        summary: '',
        messageCount: 0,
        lastTime: time,
      } as AiConversationEntity);
    }
    await this.aiMessageEntity.save({
      conversationId: conversation.id,
      userId,
      role: 0,
      content: question || (mode === AI_MODE.IDENTIFY ? '帮我识别这张照片' : '请帮我看看这张照片'),
      image: imageUrl || null,
    } as AiMessageEntity);
    const reply = await this.aiMessageEntity.save({
      conversationId: conversation.id,
      userId,
      role: 1,
      content: answer,
      structured: structured ? JSON.stringify(structured) : null,
      model: result.model,
      promptTokens: result.promptTokens,
      completionTokens: result.completionTokens,
      secStatus,
    } as AiMessageEntity);
    await this.aiConversationEntity.update(conversation.id, {
      summary: answer.replace(/\s+/g, ' ').slice(0, 120),
      lastTime: time,
      messageCount: () => 'messageCount + 2',
      cover: conversation.cover || imageUrl || null,
    });
    return {
      conversationId: conversation.id,
      mode,
      message: this.present(reply),
      disclaimer: this.disclaimerOf(mode),
      quota: await this.aiQuotaService.quota(userId),
    };
  }

  disclaimerOf(mode: number) {
    return this.config?.disclaimers?.[MODE_KEYS[mode]] || this.config?.disclaimers?.chat || '';
  }

  async resolveTarget(userId: number, type: any, id: any): Promise<Target> {
    const t = Number(type) || 0;
    if (!id || ![TARGET_TYPE.PET, TARGET_TYPE.PLANT].includes(t)) return { type: 0, id: null, name: '' };
    const repo: Repository<any> = t === TARGET_TYPE.PET ? this.petInfoEntity : this.plantInfoEntity;
    const row = await repo.findOneBy({ id: Number(id), userId });
    if (!row) throw new CoolCommException(t === TARGET_TYPE.PET ? '宠物档案不存在' : '植物档案不存在');
    return { type: t, id: row.id, name: row.name };
  }

  async buildMessages(
    userId: number,
    mode: number,
    conversation: AiConversationEntity | null,
    target: Target,
    question: string,
    image: string | null,
    structuredMode: boolean
  ) {
    const prompts = this.config?.prompts || {};
    const key = structuredMode ? MODE_KEYS[mode] : conversation ? 'followup' : 'chat';
    const system = [prompts[key] || prompts.chat];
    const profile = await this.profileOf(userId, target);
    if (profile) system.push(`档案信息：${profile}`);
    const messages: LlmMessage[] = [{ role: 'system', content: system.join('\n') }];
    if (conversation) {
      const history = await this.aiMessageEntity.find({
        where: { conversationId: conversation.id },
        order: { id: 'DESC' },
        take: Number(this.config?.historyLimit) || 10,
      });
      history.reverse().forEach(m => messages.push({ role: m.role === 1 ? 'assistant' : 'user', content: m.content }));
    }
    const prompt =
      question || (mode === AI_MODE.IDENTIFY ? '请识别照片中的品种' : '请根据照片分析可能的问题和护理建议');
    messages.push({
      role: 'user',
      content: image ? [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: image } }] : prompt,
    });
    return messages;
  }

  /** 把关联的宠物/植物档案整理成一段摘要注入提示词 */
  async profileOf(userId: number, target: Target) {
    if (!target?.id) return '';
    if (target.type === TARGET_TYPE.PET) {
      const pet = await this.petInfoEntity.findOneBy({ id: target.id, userId });
      if (!pet) return '';
      const records = await this.petHealthEntity.find({
        where: { petId: pet.id, userId },
        order: { occurDate: 'DESC', id: 'DESC' },
        take: 10,
      });
      const weight = records.find(r => r.type === 2);
      const months = pet.birthday ? Math.floor(diffDays(today(), pet.birthday) / 30.44) : null;
      const age =
        months === null ? '' : months < 12 ? `${Math.max(0, months)} 个月大` : `${Math.floor(months / 12)} 岁${months % 12 ? (months % 12) + ' 个月' : ''}`;
      const parts = [
        `宠物「${pet.name}」`,
        SPECIES_NAMES[pet.species] || '宠物',
        pet.breed,
        ['', '公', '母'][pet.gender],
        age,
        Number(pet.neutered) ? '已绝育' : '未绝育',
        weight ? `最近体重 ${weight.value}${weight.unit || 'kg'}（${weight.occurDate}）` : '',
      ];
      const recent = records
        .filter(r => r.type !== 2)
        .slice(0, 5)
        .map(r => `${r.occurDate} ${HEALTH_TYPES[r.type] || '记录'}：${r.itemName || ''}${r.diagnosis ? '（' + r.diagnosis + '）' : ''}`);
      return parts.filter(Boolean).join('，') + (recent.length ? `。近期记录：${recent.join('；')}` : '');
    }
    const plant = await this.plantInfoEntity.findOneBy({ id: target.id, userId });
    if (!plant) return '';
    const records = await this.plantCareEntity.find({
      where: { plantId: plant.id, userId },
      order: { occurDate: 'DESC', id: 'DESC' },
      take: 5,
    });
    const parts = [
      `植物「${plant.name}」`,
      plant.speciesName,
      `摆在${LOCATIONS[plant.location] || '室内'}`,
      plant.arriveDate ? `到家 ${Math.max(0, diffDays(today(), plant.arriveDate))} 天` : '',
      `每 ${plant.waterCycleDays} 天浇水`,
      plant.lastWaterDate ? `上次浇水 ${plant.lastWaterDate}` : '',
      plant.lastFertilizeDate ? `上次施肥 ${plant.lastFertilizeDate}` : '',
    ];
    const recent = records.map(r => `${r.occurDate} ${CARE_TYPES[r.type] || '养护'}${r.remark ? '：' + r.remark : ''}`);
    return parts.filter(Boolean).join('，') + (recent.length ? `。近期养护：${recent.join('；')}` : '');
  }

  normalizeAnalysis(data: any) {
    const list = (v: any, max: number, withIcon = false) =>
      (Array.isArray(v) ? v : [])
        .map(i => ({
          title: text(i?.title, 20),
          content: text(i?.content, 150),
          ...(withIcon ? { icon: CAUSE_ICONS.includes(i?.icon) ? i.icon : 'leaf' } : {}),
        }))
        .filter(i => i.title || i.content)
        .slice(0, max);
    const urgency = Number(data?.urgency);
    const result = {
      title: text(data?.title, 20),
      summary: text(data?.summary, 150),
      urgency: [0, 1, 2].includes(urgency) ? urgency : 0,
      causes: list(data?.causes, 4, true),
      observe: list(data?.observe, 3),
      steps: list(data?.steps, 4),
    };
    if (!result.summary && !result.causes.length) throw new CoolCommException('AI 返回内容不完整，请重试');
    return result;
  }

  async normalizeIdentify(data: any) {
    const kind = ['plant', 'pet'].includes(data?.kind) ? data.kind : 'unknown';
    const confidence = Math.max(0, Math.min(1, Number(data?.confidence) || 0));
    const name = text(data?.name, 30);
    const result: any = {
      kind,
      name,
      confidence: Math.round(confidence * 100) / 100,
      confident: kind !== 'unknown' && !!name && confidence >= CONFIDENT,
      description: text(data?.description, 120),
      tips: text(data?.tips, 200),
      candidates: (Array.isArray(data?.candidates) ? data.candidates : [])
        .map((c: any) => ({ name: text(c?.name, 30), reason: text(c?.reason, 80) }))
        .filter((c: any) => c.name && c.name !== name)
        .slice(0, 3),
      species: null,
      petSpecies: null,
    };
    if (kind === 'plant' && name) result.species = await this.matchSpecies(name);
    if (kind === 'pet') {
      const index = SPECIES_NAMES.indexOf(text(data?.species, 4));
      result.petSpecies = index >= 0 ? index : SPECIES_NAMES.length - 1;
    }
    return result;
  }

  /** 按名称或别名匹配已发布的品种，带出养护参数 */
  async matchSpecies(name: string) {
    const species =
      (await this.plantSpeciesEntity.findOneBy({ name, status: 1 })) ||
      (await this.plantSpeciesEntity.findOne({ where: { alias: Like(`%${name}%`), status: 1 } }));
    if (!species) return null;
    return {
      id: species.id,
      name: species.name,
      alias: species.alias,
      scientificName: species.scientificName,
      waterCycleDays: species.waterCycleDays,
      fertilizeCycleDays: species.fertilizeCycleDays,
      light: species.light,
      difficulty: species.difficulty,
      tips: species.tips,
    };
  }

  answerText(mode: number, s: any) {
    if (mode === AI_MODE.IDENTIFY) {
      if (s.confident) {
        return [`这是${s.name}${s.description ? '：' + s.description : ''}`, s.tips ? `养护要点：${s.tips}` : '']
          .filter(Boolean)
          .join('\n');
      }
      return `暂时不能确定品种${s.candidates.length ? '，可能是：' + s.candidates.map(c => c.name).join('、') : ''}${
        s.name ? `（最接近：${s.name}）` : ''
      }。`;
    }
    const block = (title: string, items: any[]) =>
      items.length ? `${title}：\n` + items.map((i, n) => `${n + 1}. ${i.title}：${i.content}`).join('\n') : '';
    return [s.summary, block('可能原因', s.causes), block('建议观察', s.observe), block('护理步骤', s.steps)]
      .filter(Boolean)
      .join('\n\n');
  }

  kindOf(mode: number, target: Target, structured: any) {
    if (mode === AI_MODE.CONSULT) return 1;
    if (mode === AI_MODE.DIAGNOSE) return 2;
    if (mode === AI_MODE.IDENTIFY) return structured?.kind === 'pet' ? 1 : structured?.kind === 'plant' ? 2 : 0;
    return target.type || 0;
  }

  titleOf(mode: number, question: string, structured: any, target: Target) {
    let title = '';
    if (mode === AI_MODE.IDENTIFY) title = structured?.confident ? `${structured.name}识别` : '品种识别';
    else title = structured?.title || question.replace(/\s+/g, ' ').slice(0, 20) || '照片咨询';
    if (target.name && !title.includes(target.name)) title = `${target.name} · ${title}`;
    return title.slice(0, 50);
  }

  present(m: AiMessageEntity) {
    let structured = null;
    try {
      structured = m.structured ? JSON.parse(m.structured) : null;
    } catch (e) {
      structured = null;
    }
    return {
      id: m.id,
      role: m.role,
      content: m.content,
      image: m.image,
      structured,
      createTime: m.createTime,
    };
  }

  async conversations(userId: number, query: { kind?: any; keyword?: any; page?: any; size?: any }) {
    const page = Math.max(1, Number(query.page) || 1);
    const size = Math.min(50, Math.max(1, Number(query.size) || 20));
    const qb = this.aiConversationEntity.createQueryBuilder('a').where('a.userId = :userId', { userId });
    const kind = Number(query.kind);
    if ([1, 2].includes(kind)) qb.andWhere('a.kind = :kind', { kind });
    const keyword = text(query.keyword, 50);
    if (keyword) qb.andWhere('(a.title LIKE :kw OR a.summary LIKE :kw)', { kw: `%${keyword}%` });
    const [list, total] = await qb
      .orderBy('a.lastTime', 'DESC')
      .addOrderBy('a.id', 'DESC')
      .skip((page - 1) * size)
      .take(size)
      .getManyAndCount();
    return { list, pagination: { page, size, total } };
  }

  async detail(userId: number, id: number) {
    const conversation = await this.aiConversationEntity.findOneBy({ id: Number(id), userId });
    if (!conversation) throw new CoolCommException('咨询记录不存在');
    const messages = await this.aiMessageEntity.find({
      where: { conversationId: conversation.id },
      order: { id: 'ASC' },
    });
    let target = null;
    if (conversation.targetId && conversation.targetType === TARGET_TYPE.PET) {
      const pet = await this.petInfoEntity.findOneBy({ id: conversation.targetId, userId });
      if (pet) target = { type: 1, id: pet.id, name: pet.name, avatar: pet.avatar, sub: pet.breed || SPECIES_NAMES[pet.species] };
    } else if (conversation.targetId && conversation.targetType === TARGET_TYPE.PLANT) {
      const plant = await this.plantInfoEntity.findOneBy({ id: conversation.targetId, userId });
      if (plant) {
        target = {
          type: 2,
          id: plant.id,
          name: plant.name,
          avatar: plant.avatar,
          sub: [plant.speciesName, LOCATIONS[plant.location]].filter(Boolean).join(' | '),
        };
      }
    }
    return {
      conversation,
      target,
      disclaimer: this.disclaimerOf(conversation.mode),
      messages: messages.map(m => this.present(m)),
    };
  }

  async remove(userId: number, ids: number[]) {
    const own = await this.aiConversationEntity.find({ where: { id: In(ids), userId } });
    if (!own.length) return 0;
    const owned = own.map(c => c.id);
    await this.aiMessageEntity.delete({ conversationId: In(owned), userId });
    await this.aiConversationEntity.delete({ id: In(owned), userId });
    return owned.length;
  }
}
