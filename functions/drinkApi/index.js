const cloudbase = require('@cloudbase/node-sdk');

const app = cloudbase.init({
  env: process.env.TCB_ENV || 'drink-pet-d3goitf59add86616'
});

const db = app.database();
const _ = db.command;
const COLLECTION = 'drink_record';

// ========== 工具函数 ==========

function success(data = null) {
  return { code: 200, msg: 'success', data };
}

function fail(msg) {
  return { code: 400, msg, data: null };
}

function formatDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

async function ensureCollection() {
  try {
    await db.createCollection(COLLECTION);
  } catch (e) {
    // 集合已存在会报错，忽略即可
  }
}

// 生成数据库查询条件：按 userId 和 时间范围筛选
function buildUserTimeQuery(userId, startTime, endTime) {
  const conditions = [{ userId }];
  if (startTime) conditions.push(_.gte('drinkTime', startTime));
  if (endTime) conditions.push(_.lte('drinkTime', endTime));
  return _.and(conditions);
}

// ========== 接口实现 ==========

async function addRecord(req) {
  try {
    await ensureCollection();

    const { duration, remark, userId } = req.body;

    // 参数校验
    if (typeof duration !== 'number' || duration <= 0) {
      return fail('duration必须是大于0的数字');
    }
    if (!userId || typeof userId !== 'string') {
      return fail('userId不能为空');
    }

    const record = {
      userId: userId.trim(),
      duration: Number(duration),
      drinkTime: new Date(),
      remark: typeof remark === 'string' ? remark.trim() : '',
      isFinish: true
    };

    const result = await db.collection(COLLECTION).add(record);
    return success({ _id: result.id, ...record });
  } catch (error) {
    console.error('addRecord error:', error);
    return fail('添加记录失败：' + error.message);
  }
}

async function getAllRecord(req) {
  try {
    const { userId } = req.query;

    if (!userId) {
      return fail('userId不能为空');
    }

    // 只查询该用户的记录，按时间倒序，限制100条
    const result = await db.collection(COLLECTION)
      .where({ userId })
      .orderBy('drinkTime', 'desc')
      .limit(100)
      .get();

    return success(result.data);
  } catch (error) {
    console.error('getAllRecord error:', error);
    return fail('查询记录失败：' + error.message);
  }
}

async function getTodayData(req) {
  try {
    const { userId } = req.query;

    if (!userId) {
      return fail('userId不能为空');
    }

    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const todayEnd = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000 - 1);

    // 使用复合查询：userId + 时间范围
    const result = await db.collection(COLLECTION)
      .where(buildUserTimeQuery(userId, todayStart, todayEnd))
      .get();

    const todayRecords = result.data;
    const totalDuration = todayRecords.reduce((sum, r) => sum + (r.duration || 0), 0);
    const count = todayRecords.length;

    return success({
      totalDuration,
      count,
      records: todayRecords
    });
  } catch (error) {
    console.error('getTodayData error:', error);
    return fail('获取今日数据失败：' + error.message);
  }
}

async function getWeekData(req) {
  try {
    const { userId } = req.query;

    if (!userId) {
      return fail('userId不能为空');
    }

    const now = new Date();
    const weekData = [];

    // 查询近7天（包含今天）
    for (let i = 6; i >= 0; i--) {
      const date = new Date(now);
      date.setDate(date.getDate() - i);

      const dayStart = new Date(date.getFullYear(), date.getMonth(), date.getDate());
      const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000 - 1);

      // 查询当天数据
      const result = await db.collection(COLLECTION)
        .where(buildUserTimeQuery(userId, dayStart, dayEnd))
        .field({ duration: true })
        .get();

      const totalDuration = result.data.reduce((sum, r) => sum + (r.duration || 0), 0);

      weekData.push({
        date: formatDate(dayStart),
        duration: totalDuration
      });
    }

    return success(weekData);
  } catch (error) {
    console.error('getWeekData error:', error);
    return fail('获取周数据失败：' + error.message);
  }
}

async function delRecord(req) {
  try {
    const { _id, userId } = req.query;

    if (!_id || typeof _id !== 'string') {
      return fail('_id参数不能为空');
    }
    if (!userId) {
      return fail('userId不能为空');
    }

    // 删除时也要校验 userId，确保只能删除自己的记录
    const result = await db.collection(COLLECTION)
      .where({ _id, userId })
      .remove();

    if (result.deleted === 0) {
      return fail('未找到该记录或无权删除');
    }

    return success({ deleted: result.deleted });
  } catch (error) {
    console.error('delRecord error:', error);
    return fail('删除记录失败：' + error.message);
  }
}

// ========== 路由入口 ==========

exports.main = async (event, context) => {
  const action = event.action;

  // HTTP 触发方式
  if (!action) {
    const httpPath = event.path || event.httpPath || '';
    const httpMethod = event.httpMethod || event.method || 'POST';
    const body = event.body || event.data || {};
    const queryString = event.queryString || event.query || {};

    const req = {
      body: typeof body === 'string' ? JSON.parse(body) : body || {},
      query: queryString || {}
    };

    switch (true) {
      case httpPath.includes('addRecord') && httpMethod === 'POST':
        return await addRecord(req);
      case httpPath.includes('getAllRecord') && httpMethod === 'GET':
        return await getAllRecord(req);
      case httpPath.includes('getTodayData') && httpMethod === 'GET':
        return await getTodayData(req);
      case httpPath.includes('getWeekData') && httpMethod === 'GET':
        return await getWeekData(req);
      case httpPath.includes('delRecord') && httpMethod === 'DELETE':
        return await delRecord(req);
      default:
        return fail('无效的路由或方法');
    }
  }

  // Web SDK 调用方式
  const req = {
    body: event,
    query: event
  };

  switch (action) {
    case 'addRecord':
      return await addRecord(req);
    case 'getAllRecord':
      return await getAllRecord(req);
    case 'getTodayData':
      return await getTodayData(req);
    case 'getWeekData':
      return await getWeekData(req);
    case 'delRecord':
      return await delRecord(req);
    default:
      return fail('无效的 action');
  }
};