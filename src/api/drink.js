import axios from 'axios';

const API_BASE_URL = 'https://drink-pet-d3goitf59add86616-1452009844.ap-shanghai.app.tcloudbase.com/api';

const STORAGE_KEY_USERID = 'drink_user_id';

const instance = axios.create({
  baseURL: API_BASE_URL,
  timeout: 10000
});

instance.interceptors.request.use(config => {
  const userId = localStorage.getItem(STORAGE_KEY_USERID);
  if (userId) {
    config.headers['X-User-Id'] = userId;
  }
  return config;
}, error => {
  return Promise.reject(error);
});

export function getUserId() {
  return localStorage.getItem(STORAGE_KEY_USERID);
}

export function setUserId(userId) {
  localStorage.setItem(STORAGE_KEY_USERID, userId);
}

export function clearUserId() {
  localStorage.removeItem(STORAGE_KEY_USERID);
}

export function isLoggedIn() {
  return !!localStorage.getItem(STORAGE_KEY_USERID);
}

export async function register(username, password) {
  try {
    const response = await instance.post('/register', {
      username,
      password
    });
    const { code, msg, data } = response.data;
    if (code === 200) {
      return { success: true, data, msg };
    } else {
      return { success: false, data: null, msg };
    }
  } catch (error) {
    console.error('register error:', error);
    return { success: false, data: null, msg: error.response?.data?.msg || error.message || '注册失败' };
  }
}

export async function login(username, password) {
  try {
    const response = await instance.post('/login', {
      username,
      password
    });
    const { code, msg, data } = response.data;
    if (code === 200) {
      if (data?.userId) {
        setUserId(data.userId);
      }
      return { success: true, data, msg };
    } else {
      return { success: false, data: null, msg };
    }
  } catch (error) {
    console.error('login error:', error);
    return { success: false, data: null, msg: error.response?.data?.msg || error.message || '登录失败' };
  }
}

export async function addRecord(duration, remark = '') {
  try {
    const userId = getUserId();
    if (!userId) {
      return { success: false, data: null, msg: '请先登录' };
    }
    const response = await instance.post('/addRecord', {
      userId,
      duration: Number(duration),
      remark: String(remark)
    });
    const { code, msg, data } = response.data;
    return code === 200 ? { success: true, data, msg } : { success: false, data: null, msg };
  } catch (error) {
    console.error('addRecord error:', error);
    return { success: false, data: null, msg: error.response?.data?.msg || error.message || '添加记录失败' };
  }
}

export async function getAllRecord() {
  try {
    const userId = getUserId();
    if (!userId) {
      return { success: false, data: null, msg: '请先登录' };
    }
    const response = await instance.get('/getAllRecord', {
      params: { userId }
    });
    const { code, msg, data } = response.data;
    return code === 200 ? { success: true, data, msg } : { success: false, data: null, msg };
  } catch (error) {
    console.error('getAllRecord error:', error);
    return { success: false, data: null, msg: error.response?.data?.msg || error.message || '查询记录失败' };
  }
}

export async function getTodayData() {
  try {
    const userId = getUserId();
    if (!userId) {
      return { success: false, data: null, msg: '请先登录' };
    }
    const response = await instance.get('/getTodayData', {
      params: { userId }
    });
    const { code, msg, data } = response.data;
    return code === 200 ? { success: true, data, msg } : { success: false, data: null, msg };
  } catch (error) {
    console.error('getTodayData error:', error);
    return { success: false, data: null, msg: error.response?.data?.msg || error.message || '获取今日数据失败' };
  }
}

export async function delRecord(id) {
  try {
    const userId = getUserId();
    if (!userId) {
      return { success: false, data: null, msg: '请先登录' };
    }
    const response = await instance.delete('/delRecord', {
      params: { _id: id, userId }
    });
    const { code, msg, data } = response.data;
    return code === 200 ? { success: true, data, msg } : { success: false, data: null, msg };
  } catch (error) {
    console.error('delRecord error:', error);
    return { success: false, data: null, msg: error.response?.data?.msg || error.message || '删除记录失败' };
  }
}

export async function getUserInfo() {
  try {
    const userId = getUserId();
    if (!userId) {
      return { success: false, data: null, msg: '请先登录' };
    }
    const response = await instance.get('/getUserInfo', {
      params: { userId }
    });
    const { code, msg, data } = response.data;
    return code === 200 ? { success: true, data, msg } : { success: false, data: null, msg };
  } catch (error) {
    console.error('getUserInfo error:', error);
    return { success: false, data: null, msg: error.response?.data?.msg || error.message || '获取用户信息失败' };
  }
}