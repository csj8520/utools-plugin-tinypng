import { createApp } from 'vue';
import { ElNotification } from 'element-plus';

import '@unocss/reset/tailwind.css';
import 'virtual:uno.css';
import 'element-plus/es/components/message/style/css';
import 'element-plus/es/components/message-box/style/css';
import 'element-plus/es/components/notification/style/css';
import 'element-plus/theme-chalk/dark/css-vars.css';

import './style.css';
import App from './App.vue';

function handleError(error: any) {
  console.error('error: ', error);
  ElNotification({
    title: 'Error',
    // Vue 之外的运行时错误是 ErrorEvent，String() 只能得到 [object ErrorEvent]
    message: error?.message ?? String(error),
    type: 'error'
  });
}

const app = createApp(App);

app.config.errorHandler = handleError;
window.addEventListener('error', handleError);

app.mount('#app');
