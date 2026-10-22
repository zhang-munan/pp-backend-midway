/**
 * 兼容 {id} / {ids: []} / {ids: '1,2'} 三种删除参数
 */
export function toIds(id?: any, ids?: any): number[] {
  const list = Array.isArray(ids)
    ? ids
    : typeof ids === 'string'
    ? ids.split(',')
    : id !== undefined && id !== null
    ? [id]
    : [];
  return list.map(Number).filter(n => Number.isInteger(n) && n > 0);
}
