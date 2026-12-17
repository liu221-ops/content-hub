/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // 语义色全部走 CSS 变量，深色模式下 text-ink/85、border-line/60 这些透明度变体也能跟着换色
        ink: 'rgb(var(--ink) / <alpha-value>)',
        muted: 'rgb(var(--muted) / <alpha-value>)',
        line: 'rgb(var(--line) / <alpha-value>)',
        brand: 'rgb(var(--brand) / <alpha-value>)',
        'brand-soft': 'rgb(var(--brand-soft) / <alpha-value>)',
        // 强调色（抖音红），只用于热点、徽标、警示，主操作仍走蓝色
        hot: 'rgb(var(--hot) / <alpha-value>)',
        card: 'rgb(var(--card) / <alpha-value>)',
        // 页面底色，比卡片深一档，卡片才能浮起来
        canvas: 'rgb(var(--canvas) / <alpha-value>)',
      },
      fontFamily: {
        sans: ['-apple-system', 'BlinkMacSystemFont', '"PingFang SC"', '"Microsoft YaHei"', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
