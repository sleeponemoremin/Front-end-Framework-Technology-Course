/** @type {import('tailwindcss').Config} */
export default {
  // 扫描 HTML 与 JS 中的 Tailwind 类名
  content: ['./*.html', './src/**/*.js'],
  theme: {
    extend: {
      // 低饱和浅蓝薄荷色调
      colors: {
        aqua: {
          50: '#f0f9ff',
          100: '#e0f7fa',
          200: '#b2ebf2',
          300: '#80deea',
          400: '#4dd0e1',
          500: '#26c6da',
        },
        mint: {
          50: '#f0fdf4',
          100: '#dcfce7',
          200: '#bbf7d0',
        },
      },
      // 中文字体：标题使用有气质的 ZCOOL XiaoWei，正文使用 Noto Sans SC
      fontFamily: {
        display: ['"ZCOOL XiaoWei"', '"Noto Sans SC"', 'serif'],
        body: ['"Noto Sans SC"', 'system-ui', '-apple-system', 'sans-serif'],
      },
      // 柔和缓动的动画（统一使用柔和的 cubic-bezier，营造水漾氛围）
      animation: {
        breathe: 'breathe 3s cubic-bezier(0.45, 0.05, 0.55, 0.95) infinite',
        blink: 'blink 4.5s cubic-bezier(0.4, 0, 0.2, 1) infinite',
        float: 'float 6s cubic-bezier(0.45, 0.05, 0.55, 0.95) infinite',
      },
      keyframes: {
        breathe: {
          '0%, 100%': { transform: 'translateY(0) scale(1)' },
          '50%': { transform: 'translateY(-6px) scale(1.04)' },
        },
        blink: {
          '0%, 92%, 100%': { transform: 'scaleY(1)' },
          '96%': { transform: 'scaleY(0.1)' },
        },
        float: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-10px)' },
        },
      },
    },
  },
  plugins: [],
};
