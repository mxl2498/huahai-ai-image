import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.huahai.aigen',
  appName: '花海Ai生图',
  webDir: 'dist',
  plugins: {
    CapacitorHttp: {
      enabled: true,
    },
    StatusBar: {
      style: 'LIGHT',
      overlaysWebView: true,
    },
  },
  server: {
    androidScheme: 'https',
    allowNavigation: [
      'grsaiapi.com',
      'api.pangyu.asia',
    ],
  },
};

export default config;
