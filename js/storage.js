const KEY = 'homework-board';

export const store = {
  read() {
    try {
      const raw = localStorage.getItem(KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      console.warn('读取本地数据失败', e);
      return null;
    }
  },
  write(obj) {
    try {
      localStorage.setItem(KEY, JSON.stringify(obj));
      return true;
    } catch (e) {
      console.warn('写入本地数据失败', e);
      return false;
    }
  },
  clear() {
    localStorage.removeItem(KEY);
  },
};
