/* 智交付 · 动态微图标模块 (内联 SVG + CSS 动画)
   单一主色 #2450ff + 工业灰，动画轻快克制，循环 2~2.8 秒，支持 prefers-reduced-motion */
'use strict';

const ICONS = {
  // 1. 二维码打印 (ops.js 打印/标牌)
  qr(size = 40) {
    return `<span class="zjf-icon-wrap" style="width:${size}px;height:${size}px;display:inline-flex;align-items:center;justify-content:center;vertical-align:middle">
<svg class="icon-zjf" width="${size}" height="${size}" viewBox="0 0 64 64" fill="none">
  <rect x="14" y="28" width="36" height="26" rx="5" fill="#f8fafc" stroke="#64748b" stroke-width="2"/>
  <g class="ani-qr-paper">
    <rect x="20" y="29" width="24" height="24" rx="2" fill="#ffffff" stroke="#2450ff" stroke-width="1.8"/>
    <rect x="23" y="32" width="6" height="6" rx="1" fill="#2450ff"/>
    <rect x="35" y="32" width="6" height="6" rx="1" fill="#2450ff"/>
    <rect x="23" y="44" width="6" height="6" rx="1" fill="#2450ff"/>
    <rect x="33" y="42" width="3" height="3" fill="#2450ff"/>
    <rect x="38" y="44" width="3" height="4" fill="#2450ff"/>
    <rect x="31" y="36" width="2" height="3" fill="#2450ff"/>
  </g>
  <path d="M14 36H50V50C50 52.2 48.2 54 46 54H18C15.8 54 14 52.2 14 50V36Z" fill="#ffffff" stroke="#64748b" stroke-width="2"/>
  <line x1="20" y1="36" x2="44" y2="36" stroke="#2450ff" stroke-width="2.5" stroke-linecap="round"/>
  <circle class="ani-qr-led" cx="44" cy="46" r="2" fill="#2450ff"/>
</svg></span>`;
  },

  // 2. 导入清单 (ops.js 清单导入)
  import(size = 40) {
    return `<span class="zjf-icon-wrap" style="width:${size}px;height:${size}px;display:inline-flex;align-items:center;justify-content:center;vertical-align:middle">
<svg class="icon-zjf" width="${size}" height="${size}" viewBox="0 0 64 64" fill="none">
  <rect x="12" y="38" width="40" height="18" rx="4" fill="#f8fafc" stroke="#64748b" stroke-width="2"/>
  <g class="ani-card-sheet">
    <rect x="19" y="14" width="26" height="30" rx="3" fill="#ffffff" stroke="#2450ff" stroke-width="1.8"/>
    <line x1="23" y1="20" x2="41" y2="20" stroke="#2450ff" stroke-width="2" stroke-linecap="round"/>
    <line x1="23" y1="26" x2="41" y2="26" stroke="#cbd5e1" stroke-width="1.5"/>
    <line x1="23" y1="31" x2="41" y2="31" stroke="#cbd5e1" stroke-width="1.5"/>
    <line x1="23" y1="36" x2="35" y2="36" stroke="#cbd5e1" stroke-width="1.5"/>
    <line x1="31" y1="23" x2="31" y2="38" stroke="#cbd5e1" stroke-width="1.2"/>
  </g>
  <path d="M12 44H52V52C52 54.2 50.2 56 48 56H16C13.8 56 12 54.2 12 52V44Z" fill="#ffffff" stroke="#64748b" stroke-width="2"/>
  <path class="ani-slot-lip" d="M18 44H46" stroke="#2450ff" stroke-width="3" stroke-linecap="round"/>
</svg></span>`;
  },

  // 3. 现场扫码 (顶部导航 / 扫码弹窗 / 工作台扫码)
  scan(size = 40) {
    return `<span class="zjf-icon-wrap" style="width:${size}px;height:${size}px;display:inline-flex;align-items:center;justify-content:center;vertical-align:middle">
<svg class="icon-zjf" width="${size}" height="${size}" viewBox="0 0 64 64" fill="none">
  <rect x="18" y="10" width="28" height="46" rx="6" fill="#ffffff" stroke="#64748b" stroke-width="2"/>
  <line x1="28" y1="14" x2="36" y2="14" stroke="#94a3b8" stroke-width="1.5" stroke-linecap="round"/>
  <path d="M23 24V21H26" stroke="#94a3b8" stroke-width="1.5" stroke-linecap="round"/>
  <path d="M41 24V21H38" stroke="#94a3b8" stroke-width="1.5" stroke-linecap="round"/>
  <path d="M23 40V43H26" stroke="#94a3b8" stroke-width="1.5" stroke-linecap="round"/>
  <path d="M41 40V43H38" stroke="#94a3b8" stroke-width="1.5" stroke-linecap="round"/>
  <g class="ani-scan-beam">
    <line x1="22" y1="21" x2="42" y2="21" stroke="#2450ff" stroke-width="2" stroke-linecap="round"/>
  </g>
  <g class="ani-scan-check">
    <circle cx="32" cy="32" r="9" fill="#2450ff"/>
    <path d="M28 32.5L30.8 35.2L36 30" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  </g>
</svg></span>`;
  },

  // 4. 发货与到货 (ops.js 发运 / 现场签收)
  truck(size = 40) {
    return `<span class="zjf-icon-wrap" style="width:${size}px;height:${size}px;display:inline-flex;align-items:center;justify-content:center;vertical-align:middle">
<svg class="icon-zjf" width="${size}" height="${size}" viewBox="0 0 64 64" fill="none">
  <line x1="8" y1="48" x2="56" y2="48" stroke="#cbd5e1" stroke-width="2" stroke-linecap="round"/>
  <g class="ani-truck-body">
    <rect x="12" y="22" width="25" height="20" rx="2" fill="#ffffff" stroke="#64748b" stroke-width="2"/>
    <path d="M37 28H45L49 35V42H37V28Z" fill="#eef2ff" stroke="#2450ff" stroke-width="2" stroke-linejoin="round"/>
    <path d="M39 31H44L46.5 35H39V31Z" fill="#ffffff" stroke="#2450ff" stroke-width="1.2"/>
    <circle cx="20" cy="44" r="4" fill="#ffffff" stroke="#64748b" stroke-width="2"/>
    <circle cx="20" cy="44" r="1.5" fill="#64748b"/>
    <circle cx="43" cy="44" r="4" fill="#ffffff" stroke="#2450ff" stroke-width="2"/>
    <circle cx="43" cy="44" r="1.5" fill="#2450ff"/>
    <g class="ani-truck-check">
      <circle cx="24.5" cy="32" r="6" fill="#2450ff"/>
      <path d="M22 32L23.8 33.8L27.5 30" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
    </g>
  </g>
</svg></span>`;
  },

  // 5. 质量文件 (project.js 质量证明)
  quality(size = 40) {
    return `<span class="zjf-icon-wrap" style="width:${size}px;height:${size}px;display:inline-flex;align-items:center;justify-content:center;vertical-align:middle">
<svg class="icon-zjf" width="${size}" height="${size}" viewBox="0 0 64 64" fill="none">
  <rect x="14" y="12" width="36" height="42" rx="3" fill="#ffffff" stroke="#64748b" stroke-width="2"/>
  <rect x="20" y="18" width="16" height="3" rx="1" fill="#2450ff"/>
  <line x1="20" y1="26" x2="44" y2="26" stroke="#cbd5e1" stroke-width="1.6"/>
  <line x1="20" y1="31" x2="38" y2="31" stroke="#cbd5e1" stroke-width="1.6"/>
  <line x1="20" y1="36" x2="32" y2="36" stroke="#cbd5e1" stroke-width="1.6"/>
  <g class="ani-stamp-mark">
    <circle cx="39" cy="41" r="7.5" fill="none" stroke="#2450ff" stroke-width="1.8" stroke-dasharray="2 1"/>
    <text x="39" y="43.5" font-size="6" font-weight="bold" fill="#2450ff" text-anchor="middle" font-family="sans-serif">PASS</text>
  </g>
  <g class="ani-stamp-hand">
    <path d="M37 20H45L43 31H39L37 20Z" fill="#f8fafc" stroke="#2450ff" stroke-width="1.8"/>
    <ellipse cx="41" cy="33" rx="8" ry="4" fill="#2450ff"/>
  </g>
</svg></span>`;
  },

  // 6. 测试与验收 (project.js 现场通电/竣工验收)
  gate(size = 40) {
    return `<span class="zjf-icon-wrap" style="width:${size}px;height:${size}px;display:inline-flex;align-items:center;justify-content:center;vertical-align:middle">
<svg class="icon-zjf" width="${size}" height="${size}" viewBox="0 0 64 64" fill="none">
  <rect x="14" y="32" width="10" height="20" rx="2" fill="#ffffff" stroke="#64748b" stroke-width="2"/>
  <line x1="10" y1="52" x2="28" y2="52" stroke="#64748b" stroke-width="2" stroke-linecap="round"/>
  <circle class="ani-gate-led" cx="19" cy="44" r="2.2" fill="#94a3b8"/>
  <g class="ani-gate-arm">
    <circle cx="19" cy="36" r="3.5" fill="#ffffff" stroke="#2450ff" stroke-width="2"/>
    <line x1="19" y1="36" x2="52" y2="36" stroke="#2450ff" stroke-width="3" stroke-linecap="round"/>
    <line x1="28" y1="34" x2="31" y2="38" stroke="#ffffff" stroke-width="1.6"/>
    <line x1="36" y1="34" x2="39" y2="38" stroke="#ffffff" stroke-width="1.6"/>
    <line x1="44" y1="34" x2="47" y2="38" stroke="#ffffff" stroke-width="1.6"/>
  </g>
</svg></span>`;
  },

  // 7. 异常单 (portal.js 待办预警 / 异常单)
  bell(size = 40) {
    return `<span class="zjf-icon-wrap" style="width:${size}px;height:${size}px;display:inline-flex;align-items:center;justify-content:center;vertical-align:middle">
<svg class="icon-zjf" width="${size}" height="${size}" viewBox="0 0 64 64" fill="none">
  <path class="ani-bell-wave" d="M16 28C14 32 14 36 16 40M48 28C50 32 50 36 48 40" stroke="#2450ff" stroke-width="1.8" stroke-linecap="round"/>
  <g class="ani-bell-body">
    <circle cx="32" cy="14" r="3" stroke="#64748b" stroke-width="1.8" fill="none"/>
    <path d="M22 38C22 28 26 20 32 20C38 20 42 28 42 38C44 39 46 41 46 43H18C18 41 20 39 22 38Z" fill="#ffffff" stroke="#2450ff" stroke-width="2" stroke-linejoin="round"/>
    <circle cx="32" cy="46" r="2.8" fill="#2450ff"/>
  </g>
</svg></span>`;
  },

  // 8. 资料生成 (ops.js 竣工资料包)
  doc(size = 40) {
    return `<span class="zjf-icon-wrap" style="width:${size}px;height:${size}px;display:inline-flex;align-items:center;justify-content:center;vertical-align:middle">
<svg class="icon-zjf" width="${size}" height="${size}" viewBox="0 0 64 64" fill="none">
  <rect x="14" y="16" width="36" height="16" rx="4" fill="#f8fafc" stroke="#64748b" stroke-width="2"/>
  <line class="ani-slot-glow" x1="20" y1="28" x2="44" y2="28" stroke="#2450ff" stroke-width="2.5" stroke-linecap="round"/>
  <g class="ani-doc-sheet">
    <rect x="20" y="27" width="24" height="28" rx="2" fill="#ffffff" stroke="#2450ff" stroke-width="1.8"/>
    <path d="M38 27V33H44" fill="#eef2ff" stroke="#2450ff" stroke-width="1.4"/>
    <line x1="24" y1="36" x2="35" y2="36" stroke="#2450ff" stroke-width="1.8" stroke-linecap="round"/>
    <line x1="24" y1="41" x2="40" y2="41" stroke="#cbd5e1" stroke-width="1.5"/>
    <line x1="24" y1="46" x2="36" y2="46" stroke="#cbd5e1" stroke-width="1.5"/>
    <line x1="24" y1="51" x2="30" y2="51" stroke="#cbd5e1" stroke-width="1.5"/>
  </g>
  <path d="M14 26H50V30C50 31.1 49.1 32 48 32H16C14.9 32 14 31.1 14 30V26Z" fill="#ffffff" stroke="#64748b" stroke-width="1.8"/>
</svg></span>`;
  }
};

window.ICONS = ICONS;
