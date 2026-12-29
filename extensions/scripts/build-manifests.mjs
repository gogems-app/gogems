import fs from 'node:fs';
import { manifestVersion } from './manifest-version.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const version = manifestVersion(JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')));
const target = process.argv[2] === 'firefox' ? 'firefox' : 'chrome';
const role = process.argv[3] === 'newtab' ? 'newtab' : 'main';
const outDir = path.join(root, 'dist', role === 'newtab' ? `${target}-newtab` : target);

fs.mkdirSync(outDir, { recursive: true });

// 拷贝品牌图标（16 / 32 / 48 / 128）至构建输出目录
const iconsSrcDir = path.join(root, 'icons');
const iconsOutDir = path.join(outDir, 'icons');
const iconMap = {
  16: 'icons/icon-16.png',
  32: 'icons/icon-32.png',
  48: 'icons/icon-48.png',
  128: 'icons/icon-128.png',
};
if (fs.existsSync(iconsSrcDir)) {
  fs.mkdirSync(iconsOutDir, { recursive: true });
  for (const sz of [16, 32, 48, 128]) {
    const src = path.join(iconsSrcDir, `icon-${sz}.png`);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(iconsOutDir, `icon-${sz}.png`));
    }
  }
}

// v0.6 WebExtensions 9 国语言商店清单与扩展名称/简介（含 pt_BR / pt_PT 双葡语目录）
const MAIN_LOCALES = {
  en: {
    extName: 'Gogems Bookmark Sync',
    extDescription: 'Real-time local two-way bookmark sync across browsers on your Mac. Your data stays on your device.',
  },
  zh_CN: {
    extName: 'Gogems 收藏同步',
    extDescription: '在本地实时双向同步本机多个浏览器的收藏夹，数据只留在本机。',
  },
  zh_TW: {
    extName: 'Gogems 書籤同步',
    extDescription: '在本機即時雙向同步多個瀏覽器的書籤，資料全程留在本機。',
  },
  ja: {
    extName: 'Gogems ブックマーク同期',
    extDescription: 'Mac 上の複数ブラウザ間でブックマークをローカル・リアルタイム双方向同期。データは端末外へ送信されません。',
  },
  ko: {
    extName: 'Gogems 북마크 동기화',
    extDescription: 'Mac의 여러 브라우저 간 북마크를 로컬에서 실시간 양방향 동기화합니다. 데이터는 내 기기에만 보관됩니다.',
  },
  de: {
    extName: 'Gogems Lesezeichen-Sync',
    extDescription: 'Lokale Echtzeit-Zwei-Wege-Synchronisation von Lesezeichen über mehrere Browser hinweg. Alle Daten bleiben lokal.',
  },
  fr: {
    extName: 'Gogems Sync Favoris',
    extDescription: 'Synchronisation locale bidirectionnelle en temps réel de vos favoris entre navigateurs. Vos données restent sur votre Mac.',
  },
  es: {
    extName: 'Gogems Sincronización de Marcadores',
    extDescription: 'Sincronización local bidireccional en tiempo real entre navegadores en tu Mac. Tus datos nunca salen de tu equipo.',
  },
  pt_BR: {
    extName: 'Gogems Sincronização de Favoritos',
    extDescription: 'Sincronização local bidirecional em tempo real entre navegadores no seu Mac. Seus dados permanecem no dispositivo.',
  },
  pt_PT: {
    extName: 'Gogems Sincronização de Favoritos',
    extDescription: 'Sincronização local bidirecional em tempo real entre navegadores no seu Mac. Os seus dados permanecem no dispositivo.',
  },
};

const NEWTAB_LOCALES = {
  en: {
    extName: 'Gogems New Tab',
    extDescription: 'Show the same top sites on every browser new tab page and instantly search your local bookmark library.',
  },
  zh_CN: {
    extName: 'Gogems 新标签页',
    extDescription: '在各浏览器新标签页显示同一组常用网站，并快速搜索全部本地收藏。',
  },
  zh_TW: {
    extName: 'Gogems 新分頁',
    extDescription: '在各瀏覽器新分頁顯示同一組常用網站，並快速搜尋全部本機書籤。',
  },
  ja: {
    extName: 'Gogems 新しいタブ',
    extDescription: 'どのブラウザでも同じよく使うサイトを新しいタブに表示し、ローカルのブックマークを素早く検索します。',
  },
  ko: {
    extName: 'Gogems 새 탭',
    extDescription: '모든 브라우저의 새 탭에서 동일한 자주 가는 사이트를 표시하고 로컬 북마크를 빠르게 검색합니다.',
  },
  de: {
    extName: 'Gogems Neuer Tab',
    extDescription: 'Zeigt dieselben Top-Sites auf jeder Neuer-Tab-Seite an und durchsucht sofort deine lokale Lesezeichen-Bibliothek.',
  },
  fr: {
    extName: 'Gogems Nouvel onglet',
    extDescription: 'Affichez les mêmes sites favoris sur chaque nouvel onglet et recherchez instantanément vos favoris locaux.',
  },
  es: {
    extName: 'Gogems Nueva pestaña',
    extDescription: 'Muestra los mismos sitios frecuentes en cada nueva pestaña y busca al instante en tus marcadores locales.',
  },
  pt_BR: {
    extName: 'Gogems Nova Aba',
    extDescription: 'Mostre os mesmos sites frequentes em cada nova aba e pesquise instantaneamente nos seus favoritos locais.',
  },
  pt_PT: {
    extName: 'Gogems Novo Separador',
    extDescription: 'Mostre os mesmos sites frequentes em cada novo separador e pesquise instantaneamente nos seus favoritos locais.',
  },
};

const localeMap = role === 'newtab' ? NEWTAB_LOCALES : MAIN_LOCALES;
const localesOutDir = path.join(outDir, '_locales');
fs.mkdirSync(localesOutDir, { recursive: true });
for (const [loc, msgs] of Object.entries(localeMap)) {
  const dir = path.join(localesOutDir, loc);
  fs.mkdirSync(dir, { recursive: true });
  const payload = {
    extName: { message: msgs.extName },
    extDescription: { message: msgs.extDescription },
  };
  fs.writeFileSync(path.join(dir, 'messages.json'), JSON.stringify(payload, null, 2), 'utf-8');
}

// v0.6.2：为离线解压安装的 Chromium 扩展写入固定 RSA-2048 公钥，使离线加载得到全机唯一固定扩展 ID
// （商店打包脚本 package-stores.mjs 会在生成 Chrome Web Store / Edge Add-ons 提审 .zip 时自动剥离 key 字段）
const OFFLINE_CHROMIUM_KEYS = {
  // 对应固定 ID: fdggeipfnhjjnalpmpfjfnejojjfjckn
  main: 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAnb6ojmDAk01dVmOsS9IqwiR4L6LDZQ9qdl5F3ItfX3PxyeRhtzDwms+yxMvw6HrQRsyqARg6Xi7zNEhz1WFWoCc74C16SdYuVDiN5XlpN1cL17o84/7bGWYHlT46ohwpwLo0ezfAT7QmwDOamWYwI0gIxRwwmZ0z0biWWk1jNCTUH+yjX/wLPQPkoiNkICgoDG9+nTFdPn922TmHsq2OcT0Str/hOhlFUS48gQbsxMIb6/LN7x7VH/MQcP4nVk02G5izm5jaVWNa5+cfbkGlO/zV3HQPxrJGEli4+jGBVhH2ru8e+WyzlVsSwlIjoxAErpHDLwEW7dSr9DScHN8e3QIDAQAB',
  // 对应固定 ID: lifnoadecklgbonpmmonmofdnemofjlj
  newtab: 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAvBEatVIrxdROJR/PMR+C0+lQ5IaFSW3G6zghWBFg1a5rbPQ8N3SsMJTIHxbd83tItFbfKDAK6SHpEBDZij3/Z+e3NJcIU8V2UTnXW8n1pcQe3Yz69hbsnZy8OtNLn+aSx2RIfQdWcIpFUtlXQrq4L5e+3riHnzqZu36FnENk78kfSyC8V/Li3uliShemCLr+6F2conRcg0cjjzhKcdAHy09iFk9Fd6hICyO74pcGyndOaeSpOMMjT4UsjytiUaGXzwt/nkhvnWhnXyxyKB7f5GONc/6bDLyfqu1rqGhsSdWldR8Q/KR/NQN5W+K/IN/Hrz14+qv2xiCyjA9CnC6OGwIDAQAB',
};

let manifest;

if (role === 'newtab') {
  // FR-28 / 8.2：独立「Gogems 新标签页」扩展，保持极简权限（绝不申请 tabs / bookmarks / topSites）
  const baseNewtab = {
    manifest_version: 3,
    default_locale: 'en',
    name: '__MSG_extName__',
    version,
    description: '__MSG_extDescription__',
    icons: iconMap,
    chrome_url_overrides: {
      newtab: 'newtab.html',
    },
    permissions: ['storage', 'search'],
  };

  manifest =
    target === 'firefox'
      ? {
          ...baseNewtab,
          permissions: [...baseNewtab.permissions, 'nativeMessaging'],
          background: {
            scripts: ['newtab-bg.js'],
            type: 'module',
          },
          browser_specific_settings: {
            gecko: {
              id: 'gogems-newtab@gogems.app',
              strict_min_version: '140.0',
              data_collection_permissions: {
                required: ['none'],
              },
            },
          },
        }
      : {
          ...baseNewtab,
          key: OFFLINE_CHROMIUM_KEYS.newtab,
          background: {
            service_worker: 'newtab-bg.js',
            type: 'module',
          },
        };
} else {
  const base = {
    manifest_version: 3,
    default_locale: 'en',
    name: '__MSG_extName__',
    version,
    description: '__MSG_extDescription__',
    icons: iconMap,
    action: {
      default_title: 'Gogems',
      default_popup: 'popup.html',
      default_icon: iconMap,
    },
    permissions: ['bookmarks', 'storage', 'activeTab', 'alarms', 'search'],
    optional_permissions: ['topSites', 'tabs'],
  };

  manifest =
    target === 'firefox'
      ? {
          ...base,
          permissions: [...base.permissions, 'nativeMessaging'],
          background: {
            scripts: ['background.js'],
            type: 'module',
          },
          browser_specific_settings: {
            gecko: {
              id: 'gogems-main@gogems.app',
              strict_min_version: '140.0',
              data_collection_permissions: {
                required: ['none'],
              },
            },
          },
        }
      : {
          ...base,
          key: OFFLINE_CHROMIUM_KEYS.main,
          background: {
            service_worker: 'background.js',
            type: 'module',
          },
        };
}

fs.writeFileSync(
  path.join(outDir, 'manifest.json'),
  JSON.stringify(manifest, null, 2),
  'utf-8'
);

console.log(
  `[gogems-extension] Wrote ${target} (${role}) manifest + ${Object.keys(localeMap).length} _locales -> ${path.join(outDir, 'manifest.json')}`
);
