const cloudbase = require('@cloudbase/node-sdk');
const bcrypt = require('bcryptjs');

const app = cloudbase.init({
  env: process.env.TCB_ENV || 'drink-pet-d3goitf59add86616'
});

const db = app.database();
const _ = db.command;

const USERS_COLLECTION = 'users';
const RECORD_COLLECTION = 'drink_record';
const MAX_DAILY_FAVOR = 15;
const FAVOR_PER_RECORD = 2;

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

async function ensureCollection(name) {
  try {
    await db.createCollection(name);
  } catch (e) {
    // 集合已存在会报错，忽略即可
  }
}

async function register(req) {
  try {
    await ensureCollection(USERS_COLLECTION);

    const { username, password } = req.body;

    if (!username || typeof username !== 'string' || username.trim().length === 0) {
      return fail('用户名不能为空');
    }
    if (!password || typeof password !== 'string' || password.length < 6) {
      return fail('密码长度不能少于6位');
    }

    const existing = await db.collection(USERS_COLLECTION)
      .where({ username: username.trim() })
      .get();

    if (existing.data.length > 0) {
      return fail('该用户名已被注册');
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const today = formatDate(new Date());

    const user = {
      username: username.trim(),
      password: hashedPassword,
      favorPoint: 0,
      lastGainDay: today
    };

    const result = await db.collection(USERS_COLLECTION).add(user);

    return success({ userId: result.id });
  } catch (error) {
    console.error('register error:', error);
    return fail('注册失败：' + error.message);
  }
}

async function login(req) {
  try {
    const { username, password } = req.body;

    if (!username || typeof username !== 'string' || username.trim().length === 0) {
      return fail('用户名不能为空');
    }
    if (!password || typeof password !== 'string') {
      return fail('密码不能为空');
    }

    const result = await db.collection(USERS_COLLECTION)
      .where({ username: username.trim() })
      .get();

    if (result.data.length === 0) {
      return fail('用户名或密码错误');
    }

    const user = result.data[0];
    const match = await bcrypt.compare(password, user.password);

    if (!match) {
      return fail('用户名或密码错误');
    }

    return success({ userId: user._id, favorPoint: user.favorPoint });
  } catch (error) {
    console.error('login error:', error);
    return fail('登录失败：' + error.message);
  }
}

async function addRecord(req) {
  try {
    await ensureCollection(RECORD_COLLECTION);
    await ensureCollection(USERS_COLLECTION);

    const { duration, remark, userId } = req.body;

    if (typeof duration !== 'number' || duration <= 0) {
      return fail('duration必须是大于0的数字');
    }
    if (!userId || typeof userId !== 'string') {
      return fail('userId不能为空');
    }

    const userResult = await db.collection(USERS_COLLECTION).doc(userId).get();
    if (userResult.data.length === 0) {
      return fail('用户不存在');
    }

    const user = userResult.data[0];
    const today = formatDate(new Date());

    let todayFavorGain = 0;

    if (user.lastGainDay === today) {
      const todayRecords = await db.collection(RECORD_COLLECTION)
        .where({ userId, drinkTime: _.gte(new Date(today)) })
        .get();
      const count = todayRecords.data.length;
      for (let i = 0; i < count && todayFavorGain < MAX_DAILY_FAVOR; i++) {
        const nextGain = todayFavorGain + FAVOR_PER_RECORD;
        if (nextGain > MAX_DAILY_FAVOR) {
          todayFavorGain += 1;
        } else {
          todayFavorGain += FAVOR_PER_RECORD;
        }
      }
    }

    const record = {
      userId,
      duration: Number(duration),
      drinkTime: new Date(),
      remark: typeof remark === 'string' ? remark.trim() : '',
      isFinish: true
    };

    await db.collection(RECORD_COLLECTION).add(record);

    let gainedFavor = 0;
    let newFavorPoint = user.favorPoint;
    if (todayFavorGain < MAX_DAILY_FAVOR) {
      if (todayFavorGain + FAVOR_PER_RECORD > MAX_DAILY_FAVOR) {
        gainedFavor = 1;
      } else {
        gainedFavor = FAVOR_PER_RECORD;
      }

      await db.collection(USERS_COLLECTION).doc(userId).update({
        favorPoint: _.inc(gainedFavor),
        lastGainDay: today
      });
      newFavorPoint = user.favorPoint + gainedFavor;
    }

    const newFavorGain = todayFavorGain + gainedFavor;

    return success({
      record,
      favorPoint: newFavorPoint,
      todayFavorGain: newFavorGain,
      remainFavor: Math.max(0, MAX_DAILY_FAVOR - newFavorGain),
      gainedFavor
    });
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

    const userResult = await db.collection(USERS_COLLECTION).doc(userId).get();
    if (userResult.data.length === 0) {
      return fail('用户不存在');
    }

    const result = await db.collection(RECORD_COLLECTION)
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

    const userResult = await db.collection(USERS_COLLECTION).doc(userId).get();
    if (userResult.data.length === 0) {
      return fail('用户不存在');
    }

    const user = userResult.data[0];
    const today = formatDate(new Date());
    const todayStart = new Date(today);

    const todayRecords = await db.collection(RECORD_COLLECTION)
      .where({ userId, drinkTime: _.gte(todayStart) })
      .get();

    const count = todayRecords.data.length;
    
    let todayFavorGain = 0;
    for (let i = 0; i < count && todayFavorGain < MAX_DAILY_FAVOR; i++) {
      const nextGain = todayFavorGain + FAVOR_PER_RECORD;
      if (nextGain > MAX_DAILY_FAVOR) {
        todayFavorGain += 1;
      } else {
        todayFavorGain += FAVOR_PER_RECORD;
      }
    }
    const remainFavor = Math.max(0, MAX_DAILY_FAVOR - todayFavorGain);

    return success({
      count,
      todayFavorGain,
      remainFavor,
      favorPoint: user.favorPoint,
      records: todayRecords.data
    });
  } catch (error) {
    console.error('getTodayData error:', error);
    return fail('获取今日数据失败：' + error.message);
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

    const userResult = await db.collection(USERS_COLLECTION).doc(userId).get();
    if (userResult.data.length === 0) {
      return fail('用户不存在');
    }

    const recordResult = await db.collection(RECORD_COLLECTION).doc(_id).get();
    if (recordResult.data.length === 0) {
      return fail('记录不存在');
    }

    const record = recordResult.data[0];
    if (record.userId !== userId) {
      return fail('无权删除他人记录');
    }

    const result = await db.collection(RECORD_COLLECTION).doc(_id).remove();

    if (result.deleted === 0) {
      return fail('删除失败');
    }

    const today = formatDate(new Date());
    const todayStart = new Date(today);

    const todayRecords = await db.collection(RECORD_COLLECTION)
      .where({ userId, drinkTime: _.gte(todayStart) })
      .get();

    const newCount = todayRecords.data.length;
    let newTodayFavor = 0;
    for (let i = 0; i < newCount && newTodayFavor < MAX_DAILY_FAVOR; i++) {
      const nextGain = newTodayFavor + FAVOR_PER_RECORD;
      if (nextGain > MAX_DAILY_FAVOR) {
        newTodayFavor += 1;
      } else {
        newTodayFavor += FAVOR_PER_RECORD;
      }
    }

    return success({
      deleted: result.deleted,
      todayFavorGain: newTodayFavor,
      remainFavor: Math.max(0, MAX_DAILY_FAVOR - newTodayFavor)
    });
  } catch (error) {
    console.error('delRecord error:', error);
    return fail('删除记录失败：' + error.message);
  }
}

async function getUserInfo(req) {
  try {
    const { userId } = req.query;

    if (!userId) {
      return fail('userId不能为空');
    }

    const result = await db.collection(USERS_COLLECTION).doc(userId).get();

    if (result.data.length === 0) {
      return fail('用户不存在');
    }

    const user = result.data[0];

    return success({
      favorPoint: user.favorPoint,
      username: user.username
    });
  } catch (error) {
    console.error('getUserInfo error:', error);
    return fail('获取用户信息失败：' + error.message);
  }
}

exports.main = async (event, context) => {
  const httpPath = event.path || event.httpPath || '';
  const httpMethod = event.httpMethod || event.method || 'POST';
  const body = event.body || event.data || {};
  const queryString = event.queryStringParameters || event.queryString || event.query || {};

  const req = {
    body: typeof body === 'string' ? JSON.parse(body) : body || {},
    query: queryString || {}
  };

  switch (true) {
    case httpPath.includes('/register') && httpMethod === 'POST':
      return await register(req);
    case httpPath.includes('/login') && httpMethod === 'POST':
      return await login(req);
    case httpPath.includes('/addRecord') && httpMethod === 'POST':
      return await addRecord(req);
    case httpPath.includes('/getAllRecord') && httpMethod === 'GET':
      return await getAllRecord(req);
    case httpPath.includes('/getTodayData') && httpMethod === 'GET':
      return await getTodayData(req);
    case httpPath.includes('/delRecord') && httpMethod === 'DELETE':
      return await delRecord(req);
    case httpPath.includes('/getUserInfo') && httpMethod === 'GET':
      return await getUserInfo(req);
    default:
      return fail('无效的路由或方法');
  }
};