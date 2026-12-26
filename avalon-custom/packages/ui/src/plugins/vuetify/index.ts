import 'vuetify/styles';
import { createVuetify } from 'vuetify';
import { zhHans } from 'vuetify/locale';
import { aliases, md } from 'vuetify/iconsets/md';
import { fa } from './icons';
import { hydratePage, ssrPage } from '@/helpers/prerender';
import { userSettingsInStorage } from '@/store/init';

import type { IUserSettings } from '@/store/interface';

function selectTheme(): 'lightTheme' | 'darkTheme' {
  if (!hydratePage && userSettingsInStorage) {
    const settings: IUserSettings = JSON.parse(userSettingsInStorage);

    return settings.colorTheme === 'dark' ? 'darkTheme' : 'lightTheme';
  }

  return 'lightTheme';
}

const lightTheme = {
  dark: false,
  colors: {
    'support-surface': '#eceae3',
    'support-text': '#38362f',
    'support-muted': '#625c4e',
    'support-accent': '#825411',
    'support-border': '#c3b99f',
    'support-button': '#ded7c4',

    primary: '#295F8F',
    'on-primary': '#FFFFFF',
    secondary: '#424242',
    accent: '#82B1FF',
    error: '#C8000F',
    info: '#2196F3',
    success: '#4CAF50',
    warning: '#fb8c00',
    'text-primary': '#25303D',
    background: '#F4F6F9',
    surface: '#FFFFFF',
    'on-surface': '#25303D',
    'bg-app': '#F4F6F9',
    'bg-header': '#FFFFFF',
    inset: '#FFFFFF',
    'inset-reverted': '#1C2532',
    'inset-hover': '#E9EEF4',
  },
  variables: {
    'icon-invert': 0,
    'holiday-background-opacity': 0.06,
  },
};

const darkTheme = {
  dark: true,
  colors: {
    'support-surface': '#292a28',
    'support-text': '#ede8dc',
    'support-muted': '#bdb7a9',
    'support-accent': '#f0c96d',
    'support-border': '#555044',
    'support-button': '#454034',

    primary: '#98C8ED',
    'on-primary': '#142B40',
    secondary: '#424242',
    accent: '#82B1FF',
    error: '#C8000F',
    info: '#2196F3',
    success: '#4CAF50',
    warning: '#fb8c00',
    'bg-app': '#131923',
    'bg-header': '#18202C',
    'text-primary': '#E7EDF5',
    background: '#131923',
    surface: '#1C2532',
    'on-surface': '#E7EDF5',
    inset: '#1C2532',
    'inset-reverted': '#FFFFFF',
    'inset-hover': '#273448',
  },
  variables: {
    'icon-invert': 1,
    'holiday-background-opacity': 0.1,
  },
};

export const vuetify = createVuetify({
  ssr: ssrPage,
  locale: {
    locale: 'zh-CN',
    fallback: 'zh-CN',
    messages: {
      'zh-CN': {
        ...zhHans,
        open: '打开',
        dismiss: '关闭',
        confirmEdit: { ok: '确认', cancel: '取消' },
        dateRangeInput: { divider: '至' },
        datePicker: {
          ...zhHans.datePicker,
          range: { title: '选择日期范围', header: '输入日期范围' },
          title: '选择日期',
          header: '输入日期',
          input: { placeholder: '输入日期' },
        },
        carousel: { ...zhHans.carousel, ariaLabel: { delimiter: '第 {0} 张，共 {1} 张' } },
        calendar: { ...zhHans.calendar, today: '今天' },
        input: { ...zhHans.input, clear: '清除{0}', otp: '请输入验证码的第 {0} 位' },
        fileUpload: { title: '将文件拖放到此处', divider: '或', browse: '浏览文件' },
        timePicker: { am: '上午', pm: '下午', title: '选择时间' },
        pagination: {
          ...zhHans.pagination,
          ariaLabel: { ...zhHans.pagination.ariaLabel, first: '首页', last: '末页' },
        },
        stepper: { next: '下一步', prev: '上一步' },
        rating: { ...zhHans.rating, ariaLabel: { item: '评分 {0}，满分 {1}' } },
        loading: '正在加载…',
        infiniteScroll: { loadMore: '加载更多', empty: '没有更多内容' },
      },
    },
  },
  theme: {
    defaultTheme: selectTheme(),
    themes: {
      lightTheme,
      darkTheme,
    },
  },
  defaults: {
    VBtn: {
      color: 'inset',
      rounded: 'lg',
    },
  },
  icons: {
    defaultSet: 'md',
    aliases,
    sets: {
      md,
      fa,
    },
  },
});
