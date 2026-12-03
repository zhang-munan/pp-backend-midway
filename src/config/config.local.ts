import { CoolConfig } from '@cool-midway/core';
import { MidwayConfig } from '@midwayjs/core';
import { TenantSubscriber } from '../modules/base/db/tenant';

/**
 * 本地开发 npm run dev 读取的配置文件
 */
export default {
  typeorm: {
    dataSource: {
      default: {
        type: 'mysql',
        host: process.env.MYSQL_HOST || process.env.DB_HOST || '127.0.0.1',
        port: Number(process.env.MYSQL_PORT || process.env.DB_PORT || 3306),
        username: process.env.MYSQL_USER || process.env.DB_USERNAME || 'maoyu',
        password: process.env.MYSQL_PASSWORD || process.env.DB_PASSWORD || 'maoyu_dev',
        database: process.env.MYSQL_DATABASE || process.env.DB_DATABASE || 'maoyu',
        timezone: '+08:00',
        // 自动建表：脚手架阶段开启，方便实体变更直接同步；线上部署务必关闭
        synchronize: true,
        logging: false,
        charset: 'utf8mb4',
        cache: true,
        entities: ['**/modules/*/entity'],
        subscribers: [TenantSubscriber],
        extra: {
          connectionLimit: 20,
          waitForConnections: true,
          connectTimeout: 10000,
          enableKeepAlive: true,
          keepAliveInitialDelay: 0,
        },
      },
    },
  },
  cool: {
    // 实体与路径，跟生成代码、前端请求、swagger文档相关 注意：线上不建议开启，以免暴露敏感信息
    eps: true,
    // 是否自动导入模块数据库
    initDB: true,
    // 判断是否初始化的方式
    initJudge: 'db',
    // 是否自动导入模块菜单
    initMenu: true,
  } as CoolConfig,
} as MidwayConfig;
