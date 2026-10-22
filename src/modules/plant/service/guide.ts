import { Provide } from '@midwayjs/core';
import { InjectEntityModel } from '@midwayjs/typeorm';
import { CoolCommException } from '@cool-midway/core';
import { In, IsNull, Like, Repository } from 'typeorm';
import { PlantSpeciesEntity } from '../entity/species';
import { PlantGuideEntity } from '../entity/guide';
import { PlantDiseaseEntity } from '../entity/disease';
import { chatJson } from '../../../comm/llm';
import { parseSeasonAdjust } from './care';

export const GUIDE_SECTIONS = ['光照', '浇水', '施肥', '换盆', '繁殖', '病害'];
export const LIGHT_NAMES = ['耐阴', '半阴', '散射光', '喜阳'];
/** 草稿 / 待审核 / 已发布 */
export const GUIDE_STATUS = { DRAFT: 0, PENDING: 1, PUBLISHED: 2 };
/** 品种：待审核 / 已发布 / 已驳回 */
export const SPECIES_STATUS = { PENDING: 0, PUBLISHED: 1, REJECTED: 2 };
const SPECIES_BATCH = 20;

function int(value: any, min: number, max: number, fallback: number) {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

function text(value: any, max: number) {
  return String(value ?? '').trim().slice(0, max);
}

export function parseSteps(value: string): { title: string; content: string }[] {
  try {
    const list = JSON.parse(value || '[]');
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}

/**
 * 养护攻略、病害急救与品种库的 AI 草稿和审核
 */
@Provide()
export class PlantGuideService {
  @InjectEntityModel(PlantSpeciesEntity)
  plantSpeciesEntity: Repository<PlantSpeciesEntity>;

  @InjectEntityModel(PlantGuideEntity)
  plantGuideEntity: Repository<PlantGuideEntity>;

  @InjectEntityModel(PlantDiseaseEntity)
  plantDiseaseEntity: Repository<PlantDiseaseEntity>;

  /**
   * 品种攻略：已发布的品种分区优先，缺的分区用通用攻略补齐，再没有就按品种参数生成基础要点
   */
  async speciesGuide(id?: number, name?: string) {
    let species: PlantSpeciesEntity | null = null;
    if (id) species = await this.plantSpeciesEntity.findOneBy({ id: Number(id), status: SPECIES_STATUS.PUBLISHED });
    if (!species && name) {
      species =
        (await this.plantSpeciesEntity.findOneBy({ name, status: SPECIES_STATUS.PUBLISHED })) ||
        (await this.plantSpeciesEntity.findOne({
          where: { alias: Like(`%${name}%`), status: SPECIES_STATUS.PUBLISHED },
        }));
    }
    const own = species
      ? await this.plantGuideEntity.find({
          where: { speciesId: species.id, status: GUIDE_STATUS.PUBLISHED },
          order: { section: 'ASC', sort: 'ASC' },
        })
      : [];
    const general = await this.plantGuideEntity.find({
      where: { speciesId: IsNull(), status: GUIDE_STATUS.PUBLISHED },
      order: { section: 'ASC', sort: 'ASC' },
    });
    const sections = GUIDE_SECTIONS.map((sectionName, section) => {
      const hit = own.find(g => g.section === section);
      if (hit) return { section, sectionName, title: hit.title, content: hit.content, source: hit.source };
      const base = species ? this.fromSpecies(species, section) : null;
      if (base) return { section, sectionName, ...base, source: 0 };
      const fallback = general.find(g => g.section === section);
      return fallback
        ? { section, sectionName, title: fallback.title, content: fallback.content, source: fallback.source }
        : null;
    }).filter(Boolean);
    return {
      species: species
        ? {
            id: species.id,
            name: species.name,
            alias: species.alias,
            scientificName: species.scientificName,
            waterCycleDays: species.waterCycleDays,
            seasonAdjust: parseSeasonAdjust(species.seasonAdjust),
            fertilizeCycleDays: species.fertilizeCycleDays,
            light: species.light,
            lightName: LIGHT_NAMES[species.light],
            difficulty: species.difficulty,
            tips: species.tips,
          }
        : null,
      sections,
      aiReviewed: own.some(g => g.source === 1),
    };
  }

  /** 品种参数直接能说明的分区（光照、浇水、施肥） */
  fromSpecies(species: PlantSpeciesEntity, section: number) {
    if (section === 0) {
      const tips = ['可放在室内较暗处，避免强光直射', '明亮但无直射光的位置最合适', '喜欢明亮的散射光，避免正午暴晒', '需要充足阳光，每天最好有 4 小时以上直射光'];
      return { title: LIGHT_NAMES[species.light] || '散射光', content: tips[species.light] || tips[2] };
    }
    if (section === 1) {
      const adjust = parseSeasonAdjust(species.seasonAdjust);
      const season = adjust ? `，夏季约 ${adjust.summer || '—'} 天、冬季约 ${adjust.winter || '—'} 天` : '';
      return {
        title: `约 ${species.waterCycleDays} 天一次`,
        content: `春秋约 ${species.waterCycleDays} 天浇一次${season}。浇水前先摸土壤，干了再浇透，避免盆底积水。`,
      };
    }
    if (section === 2) {
      return species.fertilizeCycleDays > 0
        ? {
            title: `约 ${species.fertilizeCycleDays} 天一次`,
            content: `生长季约每 ${species.fertilizeCycleDays} 天施一次稀薄肥，冬季和高温期减少或暂停。`,
          }
        : { title: '少量即可', content: '对肥料需求不高，生长季偶尔补充稀薄液肥即可，切忌浓肥。' };
    }
    return null;
  }

  /** 已发布的病害急救 */
  async diseases() {
    const list = await this.plantDiseaseEntity.find({
      where: { status: GUIDE_STATUS.PUBLISHED },
      order: { sort: 'ASC', id: 'ASC' },
    });
    return list.map(d => ({ ...d, steps: parseSteps(d.steps) }));
  }

  /**
   * AI 生成品种攻略草稿（待审核），会替换该品种尚未发布的草稿
   */
  async aiDraftGuide(speciesId: number) {
    const species = await this.plantSpeciesEntity.findOneBy({ id: Number(speciesId) });
    if (!species) throw new CoolCommException('品种不存在');
    const { data } = await chatJson<{ sections: any[] }>(
      [
        { role: 'system', content: '你是经验丰富的园艺师，回答准确、口语化，只输出 JSON。' },
        {
          role: 'user',
          content:
            `为家庭养护的「${species.name}」${species.alias ? `（又名${species.alias}）` : ''}写养护攻略。` +
            '输出 {"sections":[{"section":序号,"title":"不超过10字的要点","content":"60-100字的具体做法"}]}，' +
            `section 序号 0-5 依次为：${GUIDE_SECTIONS.join('、')}，每个序号一条。`,
        },
      ],
      { maxTokens: 1200 }
    );
    const rows = (Array.isArray(data?.sections) ? data.sections : [])
      .map(s => ({
        section: int(s.section, 0, 5, -1),
        title: text(s.title, 50),
        content: text(s.content, 2000),
      }))
      .filter(s => s.section >= 0 && s.title && s.content);
    if (!rows.length) throw new CoolCommException('AI 未生成有效内容，请重试');
    await this.plantGuideEntity.delete({
      speciesId: species.id,
      status: In([GUIDE_STATUS.DRAFT, GUIDE_STATUS.PENDING]),
    });
    const saved = await this.plantGuideEntity.save(
      rows.map(r => ({
        ...r,
        speciesId: species.id,
        speciesName: species.name,
        status: GUIDE_STATUS.PENDING,
        source: 1,
      }))
    );
    return saved.length;
  }

  /**
   * AI 生成病害急救草稿（待审核）
   */
  async aiDraftDisease(name: string) {
    name = text(name, 30);
    if (!name) throw new CoolCommException('请填写症状名称');
    const { data } = await chatJson<any>(
      [
        { role: 'system', content: '你是植物医生，面向新手，步骤清楚可操作，只输出 JSON。' },
        {
          role: 'user',
          content:
            `室内植物出现「${name}」时的急救指南。输出 {"symptom":"一句话症状描述","causes":"可能原因，80字内",` +
            '"steps":[{"title":"不超过10字","content":"50字内的具体操作"}]}，steps 3-5 步，按排查顺序。',
        },
      ],
      { maxTokens: 900 }
    );
    const steps = (Array.isArray(data?.steps) ? data.steps : [])
      .map(s => ({ title: text(s.title, 30), content: text(s.content, 300) }))
      .filter(s => s.title && s.content)
      .slice(0, 6);
    if (!steps.length || !data?.symptom) throw new CoolCommException('AI 未生成有效内容，请重试');
    return this.plantDiseaseEntity.save({
      name,
      symptom: text(data.symptom, 500),
      causes: text(data.causes, 2000),
      steps: JSON.stringify(steps),
      status: GUIDE_STATUS.PENDING,
      source: 1,
    });
  }

  /**
   * AI 批量生成品种参数，写入待审核；已存在的名称跳过
   */
  async aiGenerateSpecies(names: string[]) {
    const wanted = [...new Set((names || []).map(n => text(n, 100)).filter(Boolean))];
    if (!wanted.length) throw new CoolCommException('请填写品种名称');
    if (wanted.length > SPECIES_BATCH) throw new CoolCommException(`每次最多 ${SPECIES_BATCH} 个品种`);
    const existing = new Set(
      (await this.plantSpeciesEntity.find({ where: { name: In(wanted) }, select: ['name'] })).map(s => s.name)
    );
    const todo = wanted.filter(n => !existing.has(n));
    if (!todo.length) return { created: 0, skipped: wanted.length };
    const { data } = await chatJson<{ items: any[] }>(
      [
        { role: 'system', content: '你是园艺专家，给出适合中国家庭室内/阳台养护的参数，只输出 JSON。' },
        {
          role: 'user',
          content:
            '为下列植物生成养护参数，输出 {"items":[{"name":"与输入一致","alias":"常见别名，逗号分隔","scientificName":"学名",' +
            '"waterCycleDays":春秋浇水间隔天数整数,"summer":夏季天数整数,"winter":冬季天数整数,' +
            '"fertilizeCycleDays":生长季施肥间隔天数整数(0表示基本不需要),"light":0耐阴1半阴2散射光3喜阳,' +
            '"difficulty":0新手友好1一般2进阶,"tips":"60字内的养护要点"}]}。' +
            `植物：${todo.join('、')}`,
        },
      ],
      { maxTokens: 300 + todo.length * 220 }
    );
    const rows = (Array.isArray(data?.items) ? data.items : [])
      .filter(i => todo.includes(text(i.name, 100)))
      .map(i => {
        const water = int(i.waterCycleDays, 1, 60, 7);
        return {
          name: text(i.name, 100),
          alias: text(i.alias, 200) || null,
          scientificName: text(i.scientificName, 100) || null,
          waterCycleDays: water,
          seasonAdjust: JSON.stringify({
            summer: int(i.summer, 1, 60, Math.max(1, Math.round(water * 0.75))),
            winter: int(i.winter, 1, 90, Math.round(water * 1.5)),
          }),
          fertilizeCycleDays: int(i.fertilizeCycleDays, 0, 180, 30),
          light: int(i.light, 0, 3, 2),
          difficulty: int(i.difficulty, 0, 2, 1),
          tips: text(i.tips, 500) || null,
          status: SPECIES_STATUS.PENDING,
          source: 2,
        };
      });
    if (rows.length) await this.plantSpeciesEntity.save(rows);
    return { created: rows.length, skipped: wanted.length - rows.length };
  }

  /** 审核：攻略/病害 status 取 0/1/2，品种取 0/1/2（待审核/发布/驳回） */
  async review(kind: 'guide' | 'disease' | 'species', ids: number[], status: number) {
    status = Number(status);
    if (![0, 1, 2].includes(status) || !ids?.length) throw new CoolCommException('参数无效');
    const repo: Repository<any> =
      kind === 'guide' ? this.plantGuideEntity : kind === 'disease' ? this.plantDiseaseEntity : this.plantSpeciesEntity;
    await repo.update({ id: In(ids) }, { status });
    return true;
  }
}
