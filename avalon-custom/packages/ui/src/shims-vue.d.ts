// Ambient wildcard declarations must stay in a script, separate from module augmentations.
declare module '*.vue' {
  import type { DefineComponent } from 'vue';
  const component: DefineComponent;
  export default component;
}
