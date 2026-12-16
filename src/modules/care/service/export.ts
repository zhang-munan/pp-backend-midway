import { Inject, Provide } from '@midwayjs/core';
import { InjectEntityModel } from '@midwayjs/typeorm';
import { CoolCommException } from '@cool-midway/core';
import { MoreThanOrEqual, Repository } from 'typeorm';
import * as ExcelJS from 'exceljs';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { randomBytes } from 'crypto';
import { PetInfoEntity } from '../../pet/entity/info';
import { PetHealthEntity } from '../../pet/entity/health';
import { PlantInfoEntity } from '../../plant/entity/info';
import { PlantCareEntity } from '../../plant/entity/care';
import { PluginService } from '../../plugin/service/info';
import { addDays, today } from '../../../comm/date';
import { photoList } from './care';

const SPECIES = ['猫', '狗', '兔', '仓鼠', '鸟', '鱼', '爬宠', '其他'];
const GENDER = ['未知', '公', '母'];
const PET_STATUS = ['在养', '已离世', '已送养'];
const HEALTH_TYPES = ['疫苗', '驱虫', '体重', '用药', '就医', '日常'];
const LOCATIONS = ['客厅', '阳台', '卧室', '书房', '办公桌', '厨房', '户外', '其他'];
const PLANT_STATUS = ['正常', '已枯萎', '已送人'];
const CARE_TYPES = ['浇水', '施肥', '换盆', '拍照', '其他', '晒太阳'];
const RANGES: Record<string, number> = { month: 30, half: 183, year: 365 };
export const EXPORT_CONTENTS = ['profile', 'health', 'growth', 'photo'];

type Column = { header: string; key: string; width?: number };

/**
 * 数据导出：多 sheet 的 xlsx，经上传插件存储后返回下载地址
 */
@Provide()
export class CareExportService {
  @InjectEntityModel(PetInfoEntity)
  petInfoEntity: Repository<PetInfoEntity>;

  @InjectEntityModel(PetHealthEntity)
  petHealthEntity: Repository<PetHealthEntity>;

  @InjectEntityModel(PlantInfoEntity)
  plantInfoEntity: Repository<PlantInfoEntity>;

  @InjectEntityModel(PlantCareEntity)
  plantCareEntity: Repository<PlantCareEntity>;

  @Inject()
  pluginService: PluginService;

  /** 组装工作簿，返回各 sheet 行数；供测试与导出共用 */
  async build(userId: number, body: { scope?: string; range?: string; contents?: string[]; targetId?: number } = {}) {
    const scope = ['all', 'pet', 'plant'].includes(body.scope) ? body.scope : 'all';
    const targetId = body.targetId == null ? undefined : Number(body.targetId);
    if (targetId !== undefined && (scope === 'all' || !Number.isSafeInteger(targetId) || targetId <= 0)) {
      throw new CoolCommException('无效的导出档案');
    }
    const profileWhere = targetId ? { userId, id: targetId } : { userId };
    const contents = (Array.isArray(body.contents) ? body.contents : EXPORT_CONTENTS).filter(c => EXPORT_CONTENTS.includes(c));
    if (!contents.length) throw new CoolCommException('请至少选择一项导出内容');
    const since = RANGES[body.range] ? addDays(today(), -RANGES[body.range]) : null;
    const dateWhere = since ? { occurDate: MoreThanOrEqual(since) } : {};
    const withPets = scope !== 'plant';
    const withPlants = scope !== 'pet';
    const [pets, plants]: [PetInfoEntity[], PlantInfoEntity[]] = await Promise.all([
      withPets ? this.petInfoEntity.find({ where: profileWhere, order: { id: 'ASC' } }) : [],
      withPlants ? this.plantInfoEntity.find({ where: profileWhere, order: { id: 'ASC' } }) : [],
    ]);
    if (targetId && !pets.length && !plants.length) throw new CoolCommException('档案不存在');
    const needRecords = contents.some(c => c !== 'profile');
    const [health, care]: [PetHealthEntity[], PlantCareEntity[]] = await Promise.all([
      withPets && needRecords ? this.petHealthEntity.find({ where: { userId, ...dateWhere, ...(targetId ? { petId: targetId } : {}) }, order: { occurDate: 'ASC', id: 'ASC' } }) : [],
      withPlants && needRecords ? this.plantCareEntity.find({ where: { userId, ...dateWhere, ...(targetId ? { plantId: targetId } : {}) }, order: { occurDate: 'ASC', id: 'ASC' } }) : [],
    ]);
    const petName = new Map<number, string>(pets.map(p => [p.id, p.name]));
    const plantName = new Map<number, string>(plants.map(p => [p.id, p.name]));

    const workbook = new ExcelJS.Workbook();
    workbook.creator = '毛与叶';
    workbook.created = new Date();
    const counts: Record<string, number> = {};
    const sheet = (name: string, columns: Column[], rows: any[]) => {
      const ws = workbook.addWorksheet(name);
      ws.columns = columns.map(c => ({ ...c, width: c.width || 14 }));
      ws.getRow(1).font = { bold: true };
      ws.views = [{ state: 'frozen', ySplit: 1 }];
      rows.forEach(r => ws.addRow(r));
      counts[name] = rows.length;
      return ws;
    };

    if (contents.includes('profile')) {
      if (withPets) {
        sheet(
          '宠物档案',
          [
            { header: '昵称', key: 'name' },
            { header: '物种', key: 'species', width: 8 },
            { header: '品种', key: 'breed' },
            { header: '性别', key: 'gender', width: 8 },
            { header: '生日', key: 'birthday', width: 12 },
            { header: '到家日', key: 'arriveDate', width: 12 },
            { header: '绝育', key: 'neutered', width: 8 },
            { header: '状态', key: 'status', width: 8 },
            { header: '简介', key: 'description', width: 30 },
          ],
          pets.map(p => ({
            name: p.name,
            species: SPECIES[p.species] || '其他',
            breed: p.breed || '',
            gender: GENDER[p.gender] || '未知',
            birthday: p.birthday || '',
            arriveDate: p.arriveDate || '',
            neutered: p.neutered ? '已绝育' : '未绝育',
            status: PET_STATUS[p.status] || '',
            description: p.description || '',
          }))
        );
      }
      if (withPlants) {
        sheet(
          '植物档案',
          [
            { header: '昵称', key: 'name' },
            { header: '品种', key: 'speciesName' },
            { header: '位置', key: 'location', width: 8 },
            { header: '到家日', key: 'arriveDate', width: 12 },
            { header: '浇水周期(天)', key: 'waterCycleDays', width: 12 },
            { header: '下次浇水', key: 'nextWaterDate', width: 12 },
            { header: '施肥周期(天)', key: 'fertilizeCycleDays', width: 12 },
            { header: '下次施肥', key: 'nextFertilizeDate', width: 12 },
            { header: '状态', key: 'status', width: 8 },
            { header: '备注', key: 'description', width: 30 },
          ],
          plants.map(p => ({
            name: p.name,
            speciesName: p.speciesName || '',
            location: LOCATIONS[p.location] || '',
            arriveDate: p.arriveDate || '',
            waterCycleDays: p.waterCycleDays,
            nextWaterDate: p.nextWaterDate || '',
            fertilizeCycleDays: p.fertilizeCycleDays || '',
            nextFertilizeDate: p.nextFertilizeDate || '',
            status: PLANT_STATUS[p.status] || '',
            description: p.description || '',
          }))
        );
      }
    }
    if (contents.includes('health') && withPets) {
      sheet(
        '健康记录',
        [
          { header: '宠物', key: 'pet' },
          { header: '类型', key: 'type', width: 8 },
          { header: '项目', key: 'itemName', width: 18 },
          { header: '日期', key: 'occurDate', width: 12 },
          { header: '时间', key: 'occurTime', width: 8 },
          { header: '数值', key: 'value', width: 8 },
          { header: '单位', key: 'unit', width: 6 },
          { header: '下次日期', key: 'nextDate', width: 12 },
          { header: '疗程结束', key: 'endDate', width: 12 },
          { header: '剂量', key: 'dosage' },
          { header: '医院', key: 'hospital', width: 18 },
          { header: '诊断', key: 'diagnosis', width: 24 },
          { header: '费用', key: 'cost', width: 8 },
          { header: '备注', key: 'remark', width: 30 },
        ],
        health.map(r => ({
          pet: petName.get(r.petId) || '',
          type: HEALTH_TYPES[r.type] || '',
          itemName: r.itemName || '',
          occurDate: r.occurDate,
          occurTime: r.occurTime || '',
          value: r.value === null || r.value === undefined ? '' : Number(r.value),
          unit: r.unit || '',
          nextDate: r.nextDate || '',
          endDate: r.endDate || '',
          dosage: r.dosage || '',
          hospital: r.hospital || '',
          diagnosis: r.diagnosis || '',
          cost: r.cost === null || r.cost === undefined ? '' : Number(r.cost),
          remark: r.remark || '',
        }))
      );
    }
    if (contents.includes('growth') && withPlants) {
      sheet(
        '养护与生长',
        [
          { header: '植物', key: 'plant' },
          { header: '类型', key: 'type', width: 8 },
          { header: '日期', key: 'occurDate', width: 12 },
          { header: '高度(cm)', key: 'height', width: 10 },
          { header: '里程碑', key: 'milestone', width: 10 },
          { header: '备注', key: 'remark', width: 30 },
        ],
        care.map(r => ({
          plant: plantName.get(r.plantId) || '',
          type: CARE_TYPES[r.type] || '',
          occurDate: r.occurDate,
          height: r.height === null || r.height === undefined ? '' : Number(r.height),
          milestone: r.milestone || '',
          remark: r.remark || '',
        }))
      );
    }
    if (contents.includes('photo')) {
      const photos = [
        ...pets
          .filter(p => p.avatar)
          .map(p => ({ source: '宠物头像', name: p.name, date: p.arriveDate || '', url: p.avatar })),
        ...plants
          .filter(p => p.avatar)
          .map(p => ({ source: '植物照片', name: p.name, date: p.arriveDate || '', url: p.avatar })),
        ...health.flatMap(r =>
          photoList(r.attachments).map(url => ({
            source: HEALTH_TYPES[r.type] || '记录',
            name: petName.get(r.petId) || '',
            date: r.occurDate,
            url,
          }))
        ),
        ...care.flatMap(r =>
          photoList(r.attachments || r.photo).map(url => ({
            source: CARE_TYPES[r.type] || '养护',
            name: plantName.get(r.plantId) || '',
            date: r.occurDate,
            url,
          }))
        ),
      ];
      const ws = sheet(
        '照片',
        [
          { header: '来源', key: 'source', width: 10 },
          { header: '名称', key: 'name' },
          { header: '日期', key: 'date', width: 12 },
          { header: '照片链接', key: 'url', width: 60 },
        ],
        photos.map(p => ({
          ...p,
          url: /^https?:/.test(p.url)
            ? { text: p.url, hyperlink: p.url }
            : p.url.startsWith('album://')
            ? '私有' + (p.url.endsWith('.mp4') ? '视频' : '照片') + '，请在原记录中查看和下载'
            : p.url,
        }))
      );
      ws.getColumn('url').font = { color: { argb: 'FF2F8F5B' }, underline: true };
    }
    if (!workbook.worksheets.length) throw new CoolCommException('所选范围内没有可导出的内容');
    return { workbook, counts };
  }

  async exportXlsx(userId: number, body: { scope?: string; range?: string; contents?: string[]; targetId?: number } = {}) {
    const { workbook, counts } = await this.build(userId, body);
    const file = path.join(os.tmpdir(), `maoyu-export-${userId}-${Date.now()}.xlsx`);
    try {
      await workbook.xlsx.writeFile(file);
      const upload: any = await this.pluginService.getInstance('upload');
      const url = await upload.uploadWithKey(file, `maoyu/export/${randomBytes(16).toString('hex')}.xlsx`);
      return {
        url,
        fileName: `毛与叶记录_${today().replace(/-/g, '')}.xlsx`,
        counts,
      };
    } catch (e) {
      if (e instanceof CoolCommException) throw e;
      throw new CoolCommException('导出失败，请稍后重试');
    } finally {
      fs.promises.unlink(file).catch(() => {});
    }
  }
}
