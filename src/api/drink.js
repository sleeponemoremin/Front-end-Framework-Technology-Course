import cloudbase from '@cloudbase/js-sdk';

const app = cloudbase.init({
  env: 'drink-pet-d3goitf59add86616'
});

const STORAGE_KEY = 'drink_user_id';

// 生成随机唯一 userId
function generateUserId() {
  return 'user_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 10);
}

// 获取或创建 userId
function getUserId() {
  let userId = localStorage.getItem(STORAGE_KEY);
  if (!userId) {
    userId = generateUserId();
    localStorage.setItem(STORAGE_KEY, userId);
  }
  return userId;
}

// 导出 userId 供其他模块使用
export const userId = getUserId();

// ========== API 封装 ==========

export async function addRecord(duration, remark = '') {
  try {
    const result = await app.callFunction({
      name: 'drinkApi',
      data: {
        action: 'addRecord',
        userId,
        duration: Number(duration),
        remark: String(remark)
      }
    });
    const { code, msg, data } = result.result;
    return code === 200 ? { success: true, data, msg } : { success: false, data: null, msg };
  } catch (error) {
    console.error('addRecord error:', error);
    return { success: false, data: null, msg: error.message || '请求失败' };
  }
}

export async function getAllRecord() {
  try {
    const result = await app.callFunction({
      name: 'drinkApi',
      data: {
        action: 'getAllRecord',
        userId
      }
    });
    const { code, msg, data } = result.result;
    return code === 200 ? { success: true, data, msg } : { success: false, data: null, msg };
  } catch (error) {
    console.error('getAllRecord error:', error);
    return { success: false, data: null, msg: error.message || '请求失败' };
  }
}

export async function getTodayData() {
  try {
    const result = await app.callFunction({
      name: 'drinkApi',
      data: {
        action: 'getTodayData',
        userId
      }
    });
    const { code, msg, data } = result.result;
    return code === 200 ? { success: true, data, msg } : { success: false, data: null, msg };
  } catch (error) {
    console.error('getTodayData error:', error);
    return { success: false, data: null, msg: error.message || '请求失败' };
  }
}

export async function getWeekData() {
  try {
    const result = await app.callFunction({
      name: 'drinkApi',
      data: {
        action: 'getWeekData',
        userId
      }
    });
    const { code, msg, data } = result.result;
    return code === 200 ? { success: true, data, msg } : { success: false, data: null, msg };
  } catch (error) {
    console.error('getWeekData error:', error);
    return { success: false, data: null, msg: error.message || '请求失败' };
  }
}

export async function delRecord(id) {
  try {
    const result = await app.callFunction({
      name: 'drinkApi',
      data: {
        action: 'delRecord',
        userId,
        _id: id
      }
    });
    const { code, msg, data } = result.result;
    return code === 200 ? { success: true, data, msg } : { success: false, data: null, msg };
  } catch (error) {
    console.error('delRecord error:', error);
    return { success: false, data: null, msg: error.message || '请求失败' };
  }
}